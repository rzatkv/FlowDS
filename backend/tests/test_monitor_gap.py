"""Monitor gap-prevention: NfSen health gate, degraded retry, recovery.

The 2026-12-23 NfSen disk-full outage left consumption uncounted for
days. A collect round must check /health first, never silently count
zero, warn the admin once per transition, and retry every minute
while degraded (healthy monitors keep the exact anchored interval).
"""
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from core import tasks
from core.crypto import encrypt
from core.models import Customer, Device, LogEntry, Monitor, Service

User = get_user_model()
HEALTHY = (200, {"ok": True, "gap": False, "disk_used_percent": 40.0,
                 "disk_critical": False, "newest_file_age_seconds": 30,
                 "nfcapd_running": True})
GAP = (200, {"ok": False, "gap": True, "disk_used_percent": 100.0,
             "disk_critical": True, "newest_file_age_seconds": 86400,
             "nfcapd_running": False})
DISK_CRITICAL = (200, {"ok": True, "gap": False, "disk_used_percent": 97.5,
                       "disk_critical": True, "newest_file_age_seconds": 30,
                       "nfcapd_running": True})


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class MonitorGapTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("admin", "a@example.com", "password123")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.device = Device.objects.create(name="core1", ip="10.0.0.1", username="u",
                                            password_enc=encrypt("secret"))
        self.last_success = timezone.now() - timedelta(minutes=30)
        self.monitor = Monitor.objects.create(
            device_name="Cisco7606", nfsen_ip="10.0.0.2",
            api_key_enc=encrypt("k"), collect_interval_minutes=15,
            last_collected_at=self.last_success)
        self.customer = Customer.objects.create(customer_code="C1", full_name="Ali")
        self.service = Service.objects.create(
            service_code="S1", server_name="srv-1", interface_type="Port-channel",
            interface_name="2.1351", bandwidth_mbps=100,
            monthly_traffic_bytes=10 ** 12, used_bytes=5000,
            baseline_bytes=1000, last_cumulative_bytes=6000,
            reset_mode="billing", period_start=timezone.localdate(),
            device=self.device, monitor=self.monitor, customer=self.customer)
        self.item = {"interface": "Port-channel2.1351", "upload_bytes": 2000,
                     "download_bytes": 5000, "total_bytes": 7000}

    def degraded_logs(self):
        return LogEntry.objects.filter(action__contains="اختلال در جمع‌آوری")

    def test_health_gap_blocks_collect_and_keeps_last_good(self):
        with patch("core.nfsen.health", return_value=GAP), \
                patch("core.tasks.nfsen.collect_batch") as batch:
            out = tasks.collect_monitor(self.monitor)
        batch.assert_not_called()
        self.assertFalse(out["ok"])
        self.assertTrue(out["degraded"])
        self.monitor.refresh_from_db()
        self.service.refresh_from_db()
        self.assertTrue(self.monitor.collect_degraded)
        self.assertIsNotNone(self.monitor.degraded_since)
        self.assertEqual(self.monitor.last_gap_started_at, self.monitor.degraded_since)
        self.assertIsNone(self.monitor.last_gap_ended_at)
        self.assertEqual(self.monitor.disk_used_percent, 100.0)
        self.assertTrue(self.monitor.disk_critical)
        # baseline / last good reading / success anchor never advance
        self.assertEqual(self.monitor.last_collected_at, self.last_success)
        self.assertEqual(self.service.used_bytes, 5000)
        self.assertEqual(self.service.baseline_bytes, 1000)
        self.assertEqual(self.service.last_cumulative_bytes, 6000)
        self.assertEqual(self.degraded_logs().count(), 1)

    def test_notification_dedupe_and_recovery_window(self):
        with patch("core.nfsen.health", return_value=GAP):
            tasks.collect_monitor(self.monitor)
            tasks.collect_monitor(self.monitor)
            tasks.collect_monitor(self.monitor)
        self.assertEqual(self.degraded_logs().count(), 1)
        gap_start = Monitor.objects.get(pk=self.monitor.pk).degraded_since
        with patch("core.nfsen.health", return_value=HEALTHY), \
                patch("core.tasks.nfsen.collect_batch", return_value=[self.item]):
            out = tasks.collect_monitor(self.monitor)
        self.assertTrue(out["ok"])
        self.assertFalse(out["degraded"])
        self.monitor.refresh_from_db()
        self.service.refresh_from_db()
        self.assertFalse(self.monitor.collect_degraded)
        self.assertIsNone(self.monitor.degraded_since)
        self.assertEqual(self.monitor.last_gap_started_at, gap_start)
        self.assertIsNotNone(self.monitor.last_gap_ended_at)
        self.assertGreater(self.monitor.last_collected_at, self.last_success)
        self.assertEqual(self.service.used_bytes, 6000)
        self.assertEqual(
            LogEntry.objects.filter(action__contains="رفع اختلال").count(), 1)
        # a second healthy round does not re-notify recovery
        with patch("core.nfsen.health", return_value=HEALTHY), \
                patch("core.tasks.nfsen.collect_batch", return_value=[self.item]):
            tasks.collect_monitor(self.monitor)
        self.assertEqual(
            LogEntry.objects.filter(action__contains="رفع اختلال").count(), 1)

    def test_degraded_retries_next_minute_healthy_keeps_interval(self):
        now = timezone.now()
        self.monitor.collect_degraded = True
        self.monitor.degraded_since = now - timedelta(hours=2)
        self.monitor.last_collect_attempt_at = now - timedelta(seconds=30)
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            self.assertEqual(tasks.collect_due_monitors()["due"], [])
        delay.assert_not_called()
        self.monitor.last_collect_attempt_at = now - timedelta(minutes=1)
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            self.assertEqual(tasks.collect_due_monitors()["due"], [self.monitor.id])
        delay.assert_called_once()
        # healthy: not due one second before the exact anchored interval
        self.monitor.collect_degraded = False
        self.monitor.last_collect_attempt_at = None
        self.monitor.last_collected_at = timezone.now() - timedelta(minutes=14, seconds=59)
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            self.assertEqual(tasks.collect_due_monitors()["due"], [])
        delay.assert_not_called()

    def test_collect_error_marks_degraded_without_advancing(self):
        with patch("core.nfsen.health", return_value=HEALTHY), \
                patch("core.tasks.nfsen.collect_batch",
                      side_effect=RuntimeError("boom (HTTP 500)")):
            out = tasks.collect_monitor(self.monitor)
        self.assertFalse(out["ok"])
        self.monitor.refresh_from_db()
        self.service.refresh_from_db()
        self.assertTrue(self.monitor.collect_degraded)
        self.assertIn("ناموفق", self.monitor.degraded_reason)
        self.assertEqual(self.monitor.last_collected_at, self.last_success)
        self.assertEqual(self.service.used_bytes, 5000)
        self.assertEqual(self.degraded_logs().count(), 1)

    def test_zero_and_regressed_rows_keep_last_good(self):
        zero = dict(self.item, upload_bytes=0, download_bytes=0, total_bytes=0)
        with patch("core.nfsen.health", return_value=HEALTHY), \
                patch("core.tasks.nfsen.collect_batch", return_value=[zero]):
            out = tasks.collect_monitor(self.monitor)
        self.assertFalse(out["ok"])
        self.service.refresh_from_db()
        self.monitor.refresh_from_db()
        self.assertEqual(self.service.used_bytes, 5000)
        self.assertEqual(self.service.last_cumulative_bytes, 6000)
        self.assertEqual(self.monitor.last_collected_at, self.last_success)
        self.assertTrue(self.monitor.collect_degraded)
        # missing row entirely: same protection
        with patch("core.nfsen.health", return_value=HEALTHY), \
                patch("core.tasks.nfsen.collect_batch", return_value=[]):
            out = tasks.collect_monitor(self.monitor)
        self.assertFalse(out["ok"])
        self.service.refresh_from_db()
        self.assertEqual(self.service.used_bytes, 5000)

    def test_disk_critical_still_collects_but_warns(self):
        with patch("core.nfsen.health", return_value=DISK_CRITICAL), \
                patch("core.tasks.nfsen.collect_batch", return_value=[self.item]):
            out = tasks.collect_monitor(self.monitor)
        self.assertTrue(out["ok"])
        self.assertTrue(out["degraded"])
        self.monitor.refresh_from_db()
        self.service.refresh_from_db()
        self.assertTrue(self.monitor.collect_degraded)
        self.assertEqual(self.monitor.disk_used_percent, 97.5)
        self.assertEqual(self.service.used_bytes, 6000)
        self.assertGreater(self.monitor.last_collected_at, self.last_success)
        self.assertEqual(self.degraded_logs().count(), 1)

    def test_old_health_without_extended_fields_is_healthy(self):
        with patch("core.nfsen.health", return_value=(200, {"status": "ok"})), \
                patch("core.tasks.nfsen.collect_batch", return_value=[self.item]):
            out = tasks.collect_monitor(self.monitor)
        self.assertTrue(out["ok"])
        self.assertFalse(out["degraded"])

    def test_force_collect_endpoint_reports_degraded_and_serializer(self):
        with patch("core.nfsen.health", return_value=GAP):
            r = self.client.post(f"/api/v1/monitors/{self.monitor.id}/collect/",
                                 {}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("گپ", r.data["diagnostic"])
        r = self.client.get("/api/v1/monitors/", format="json")
        row = r.data["results"][0]
        self.assertTrue(row["collect_degraded"])
        self.assertEqual(row["disk_used_percent"], 100.0)
        self.assertTrue(row["disk_critical"])
        self.assertIsNotNone(row["last_gap_started_at"])
        self.assertIsNone(row["last_gap_ended_at"])
