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
        # Raw NfSen files deleted: cumulative falls to zero. The DB
        # counter must NOT decrease; the round is flagged degraded.
        zero = dict(self.item, upload_bytes=0, download_bytes=0, total_bytes=0)
        with patch("core.nfsen.health", return_value=HEALTHY), \
                patch("core.tasks.nfsen.collect_batch", return_value=[zero]):
            out = tasks.collect_monitor(self.monitor)
        self.assertTrue(out["ok"])
        self.assertTrue(out["degraded"])
        self.service.refresh_from_db()
        self.monitor.refresh_from_db()
        self.assertEqual(self.service.used_bytes, 5000)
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


class PeriodArchiveTests(TestCase):
    """Reset archives the closing period; history is never destroyed."""

    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("admin", "a@example.com", "password123")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.device = Device.objects.create(name="core1", ip="10.0.0.1", username="u",
                                            password_enc=encrypt("secret"))
        self.monitor = Monitor.objects.create(device_name="Cisco7606",
                                              nfsen_ip="10.0.0.2",
                                              api_key_enc=encrypt("k"))
        self.customer = Customer.objects.create(customer_code="C1", full_name="Ali")
        self.service = Service.objects.create(
            service_code="1480", server_name="dpco.cloud",
            interface_type="Port-channel", interface_name="2.2047",
            bandwidth_mbps=20, monthly_traffic_bytes=41 * 1024 ** 3,
            extra_traffic_bytes=10 * 1024 ** 3, used_bytes=123456789,
            baseline_bytes=1000, last_cumulative_bytes=123457789,
            reset_mode="jalali_monthly",
            period_anchor_at=timezone.now() - timedelta(days=30),
            period_start=timezone.localdate() - timedelta(days=30),
            device=self.device, monitor=self.monitor, customer=self.customer)

    def test_monthly_reset_archives_previous_period(self):
        from core.periods import process_service_periods
        counts = process_service_periods()
        self.assertEqual(counts["monthly_reset"], 1)
        self.service.refresh_from_db()
        self.assertEqual(self.service.used_bytes, 0)
        archive = self.service.period_archives.get()
        self.assertEqual(archive.used_bytes, 123456789)
        self.assertEqual(archive.extra_traffic_bytes, 10 * 1024 ** 3)
        self.assertEqual(archive.reason, "jalali_monthly")
        self.assertFalse(archive.has_gap)
        r = self.client.get(f"/api/v1/services/{self.service.id}/period-archives/",
                            format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["results"][0]["used_bytes"], 123456789)
        self.assertEqual(r.data["results"][0]["total_bytes"],
                         51 * 1024 ** 3)

    def test_manual_reset_archives_with_gap_flag(self):
        from core.periods import manual_reset
        gap_start = timezone.now() - timedelta(days=3)
        self.monitor.collect_degraded = True
        self.monitor.degraded_since = gap_start
        self.monitor.last_gap_started_at = gap_start
        self.monitor.save()
        item = {"interface": "Port-channel2.2047", "upload_bytes": 10,
                "download_bytes": 20, "total_bytes": 30}
        with patch("core.nfsen.health", return_value=HEALTHY), \
                patch("core.periods.nfsen.collect_batch", return_value=[item]):
            manual_reset(self.service)
        archive = self.service.period_archives.get()
        self.assertEqual(archive.used_bytes, 123456789)
        self.assertEqual(archive.reason, "manual")
        self.assertTrue(archive.has_gap)
        self.assertEqual(archive.gap_started_at, gap_start)


class AccumulationTests(TestCase):
    """Core defect regression: raw-file deletion never resets usage."""

    def setUp(self):
        cache.clear()
        self.device = Device.objects.create(name="core1", ip="10.0.0.1", username="u",
                                            password_enc=encrypt("secret"))
        self.monitor = Monitor.objects.create(device_name="Cisco7606",
                                              nfsen_ip="10.0.0.2",
                                              api_key_enc=encrypt("k"))
        self.customer = Customer.objects.create(customer_code="C1", full_name="Ali")
        self.service = Service.objects.create(
            service_code="1480", server_name="dpco.cloud",
            interface_type="Port-channel", interface_name="2.2047",
            bandwidth_mbps=20, monthly_traffic_bytes=41 * 1024 ** 3,
            reset_mode="billing", period_start=timezone.localdate(),
            device=self.device, monitor=self.monitor, customer=self.customer)

    def collect(self, total):
        item = {"interface": "Port-channel2.2047", "upload_bytes": 0,
                "download_bytes": total, "total_bytes": total}
        with patch("core.nfsen.health", return_value=HEALTHY), \
                patch("core.tasks.nfsen.collect_batch", return_value=[item]):
            return tasks.collect_monitor(self.monitor)

    def test_counter_never_decreases_when_raw_files_deleted(self):
        self.collect(10_000_000)
        self.service.refresh_from_db()
        self.assertEqual(self.service.used_bytes, 10_000_000)
        # NfSen raw files deleted / gap: cumulative collapses.
        out = self.collect(21_410_000 // 1000)
        self.service.refresh_from_db()
        self.assertEqual(self.service.used_bytes, 10_000_000)
        self.assertTrue(out["degraded"])
        # New traffic after deletion counts from the new raw base only.
        self.collect(21_410 + 500_000)
        self.service.refresh_from_db()
        self.assertEqual(self.service.used_bytes, 10_500_000)
        # Normal growth keeps accumulating exactly.
        self.collect(21_410 + 900_000)
        self.service.refresh_from_db()
        self.assertEqual(self.service.used_bytes, 10_900_000)

    def test_detail_breakdown_reads_db_accumulation_not_raw(self):
        # ریز مصرف (daily detail via chart_data, aggregated by the WHMCS
        # module into daily/weekly/monthly/yearly) reads DB samples of
        # accumulated usage; raw deletion must not distort it.
        from core.stats import chart_data
        self.collect(10_000_000)
        self.collect(21_410)          # raw files deleted
        self.collect(21_410 + 500_000)
        data = chart_data(kind="daily", range_key="7d", service=self.service.id)
        self.assertEqual(data["series"][0]["data"][-1], 10_500_000)
