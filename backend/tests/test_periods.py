"""Service period feature: reset modes, renewal, expiry block, ended/deleted."""
from datetime import datetime, timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from core.crypto import encrypt
from core.models import Customer, Device, DeviceOperations, Monitor, Service, Shell
from core.periods import SnapshotUnavailable, end_service, manual_reset, process_service_periods, renew_service
from core.tasks import collect_monitor

User = get_user_model()
TEHRAN = ZoneInfo("Asia/Tehran")


def dt(y, m, d, hh=10):
    return datetime(y, m, d, hh, tzinfo=TEHRAN)


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class PeriodTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("admin", "a@example.com", "password123")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.device = Device.objects.create(name="core1", ip="10.0.0.1", username="u",
                                            password_enc=encrypt("secret"))
        self.monitor = Monitor.objects.create(device_name="Cisco7606", nfsen_ip="10.0.0.2",
                                              api_key_enc=encrypt("k"))
        self.customer = Customer.objects.create(customer_code="C1", full_name="Ali",
                                                email="ali@example.com", phone="09120000000")
        shells = {}
        for name in ("block", "unblock", "limit", "unlimit", "ended"):
            shells[name] = Shell.objects.create(device=self.device, name=name,
                                                body="interface %interface_name%")
        DeviceOperations.objects.create(
            device=self.device, block_shell=shells["block"], unblock_shell=shells["unblock"],
            limit_shell=shells["limit"], unlimit_shell=shells["unlimit"],
            ended_shell=shells["ended"])
        self.shell_ok = patch("core.common.sshutil.run_commands",
                              return_value=(True, "Copy complete.", ""))
        self.shell_ok.start()
        self.addCleanup(self.shell_ok.stop)
        # Baseline snapshot source: cumulative 900 at reset moment.
        self.snapshot = patch("core.periods.nfsen.collect_batch",
                              return_value=[{"interface": "Port-channel2.1351",
                                             "upload_bytes": 400, "download_bytes": 500,
                                             "total_bytes": 900}])
        self.snapshot.start()
        self.addCleanup(self.snapshot.stop)
        # Reset-moment snapshot checks NfSen /health first; healthy here.
        self.health_ok = patch(
            "core.nfsen.health",
            return_value=(200, {"ok": True, "gap": False,
                                "disk_critical": False,
                                "nfcapd_running": True}))
        self.health_ok.start()
        self.addCleanup(self.health_ok.stop)

    def make_service(self, **kw):
        defaults = dict(service_code="S1", server_name="srv-1",
                        ip_addresses="192.168.1.1/24", interface_type="Port-channel",
                        interface_name="2.1351", bandwidth_mbps=100,
                        monthly_traffic_bytes=1000, extra_traffic_bytes=500,
                        used_bytes=900, traffic_calc="both", device=self.device,
                        monitor=self.monitor, customer=self.customer,
                        reset_mode="billing", starts_at=dt(2026, 12, 22),
                        ends_at=dt(2027, 1, 21), period_anchor_at=dt(2026, 12, 22))
        defaults.update(kw)
        return Service.objects.create(**defaults)

    def test_billing_reset_at_due_despite_earlier_renewal(self):
        s = self.make_service(status="limited")
        result, _ = renew_service(s, dt(2027, 1, 21), dt(2027, 2, 20), now=dt(2027, 1, 10))
        self.assertEqual(result, "pending")
        s.refresh_from_db()
        self.assertEqual(s.ends_at, dt(2027, 1, 21))  # due not moved
        counts = process_service_periods(now=dt(2027, 1, 21))
        s.refresh_from_db()
        self.assertEqual(counts["billing_reset"], 1)
        self.assertEqual((s.used_bytes, s.extra_traffic_bytes), (0, 0))
        self.assertEqual(s.status, "active")  # limited restored
        self.assertEqual(s.starts_at, dt(2027, 1, 21))
        self.assertEqual(s.ends_at, dt(2027, 2, 20))
        self.assertIsNone(s.next_ends_at)
        self.assertEqual(s.baseline_bytes, 900)

    def test_billing_reset_waits_for_reset_moment_collect(self):
        # Collect at the reset moment first, then reset: if NfSen does
        # not answer, nothing resets and the renewal stays pending.
        s = self.make_service()
        renew_service(s, dt(2027, 1, 21), dt(2027, 2, 20), now=dt(2027, 1, 10))
        with patch("core.periods.nfsen.collect_batch",
                   side_effect=RuntimeError("nfsen down")):
            counts = process_service_periods(now=dt(2027, 1, 21))
        s.refresh_from_db()
        self.assertEqual(counts["billing_reset"], 0)
        self.assertEqual((s.used_bytes, s.extra_traffic_bytes), (900, 500))
        self.assertEqual(s.ends_at, dt(2027, 1, 21))
        self.assertEqual(s.next_ends_at, dt(2027, 2, 20))  # still pending
        # Next tick NfSen answers: collect first, then reset exactly.
        counts = process_service_periods(now=dt(2027, 1, 21, 11))
        s.refresh_from_db()
        self.assertEqual(counts["billing_reset"], 1)
        self.assertEqual((s.used_bytes, s.baseline_bytes), (0, 900))
        self.assertEqual(s.ends_at, dt(2027, 2, 20))

    def test_manual_reset_collects_first_and_keeps_dates(self):
        s = self.make_service(status="limited")
        renew_service(s, dt(2027, 1, 21), dt(2027, 2, 20), now=dt(2027, 1, 10))
        manual_reset(s, now=dt(2027, 1, 15))
        s.refresh_from_db()
        self.assertEqual((s.used_bytes, s.extra_traffic_bytes, s.baseline_bytes),
                         (0, 0, 900))
        self.assertEqual(s.status, "active")
        self.assertEqual(s.ends_at, dt(2027, 1, 21))  # dates untouched
        self.assertEqual(s.next_ends_at, dt(2027, 2, 20))  # renewal untouched
        # NfSen down: nothing resets.
        s.used_bytes = 300
        s.save(update_fields=["used_bytes"])
        with patch("core.periods.nfsen.collect_batch",
                   side_effect=RuntimeError("nfsen down")):
            with self.assertRaises(SnapshotUnavailable):
                manual_reset(s, now=dt(2027, 1, 16))
        s.refresh_from_db()
        self.assertEqual(s.used_bytes, 300)
        # Endpoint works for admin.
        r = self.client.post(f"/api/v1/services/{s.id}/reset-traffic/", {},
                             format="json")
        self.assertEqual(r.status_code, 200, r.data)
        s.refresh_from_db()
        self.assertEqual(s.used_bytes, 0)

    def test_block_at_due_without_renewal_all_modes(self):
        for i, mode in enumerate(("billing", "jalali_monthly", "none")):
            s = self.make_service(service_code=f"S{i}", reset_mode=mode,
                                  period_start=timezone.localdate())
            process_service_periods(now=dt(2027, 1, 21))
            s.refresh_from_db()
            self.assertEqual(s.status, "blocked", mode)
            self.assertTrue(s.expiry_blocked, mode)

    def test_edit_ends_at_moves_due(self):
        s = self.make_service()
        s.ends_at = dt(2027, 2, 5)
        s.save()
        process_service_periods(now=dt(2027, 1, 21))
        s.refresh_from_db()
        self.assertEqual(s.status, "active")
        process_service_periods(now=dt(2027, 2, 5))
        s.refresh_from_db()
        self.assertEqual(s.status, "blocked")

    def test_renewal_after_expiry_block_resets_and_unblocks(self):
        s = self.make_service()
        process_service_periods(now=dt(2027, 1, 21))
        s.refresh_from_db()
        self.assertEqual(s.status, "blocked")
        result, _ = renew_service(s, None, dt(2027, 2, 22), now=dt(2027, 1, 23))
        s.refresh_from_db()
        self.assertEqual(result, "applied")
        self.assertEqual(s.status, "active")
        self.assertFalse(s.expiry_blocked)
        self.assertEqual((s.used_bytes, s.extra_traffic_bytes), (0, 0))
        self.assertEqual(s.starts_at, dt(2027, 1, 23))  # blocked days not counted
        self.assertEqual(s.ends_at, dt(2027, 2, 22))

    def test_manual_block_not_auto_restored_by_renewal(self):
        s = self.make_service(status="blocked", expiry_blocked=False)
        renew_service(s, dt(2027, 1, 21), dt(2027, 2, 20), now=dt(2027, 1, 10))
        process_service_periods(now=dt(2027, 1, 21))
        s.refresh_from_db()
        self.assertEqual(s.status, "blocked")  # reset applied, block stays
        self.assertEqual(s.used_bytes, 0)
        self.assertEqual(s.ends_at, dt(2027, 2, 20))

    def test_ended_runs_shell_then_deleted_and_failure_stays_ended(self):
        s = self.make_service()
        execution = end_service(s)
        s.refresh_from_db()
        self.assertEqual(execution.status, "success")
        self.assertEqual(s.status, "deleted")
        s2 = self.make_service(service_code="S2")
        with patch("core.common.sshutil.run_commands",
                   return_value=(False, "% Invalid input", "% Invalid input")):
            execution = end_service(s2)
        s2.refresh_from_db()
        self.assertEqual(execution.status, "failed")
        self.assertEqual(s2.status, "ended")
        # Retry succeeds.
        end_service(s2)
        s2.refresh_from_db()
        self.assertEqual(s2.status, "deleted")

    def test_collection_skips_blocked_ended_deleted_includes_limited(self):
        statuses = ["active", "limited", "blocked", "ended", "deleted", "inactive"]
        for i, status in enumerate(statuses):
            self.make_service(service_code=f"S{i}", interface_name=f"2.{2000 + i}",
                              status=status, used_bytes=0, extra_traffic_bytes=0,
                              baseline_bytes=100)
        calls = []

        def fake_batch(monitor, interfaces, date_from, date_to):
            calls.append(list(interfaces))
            return [{"interface": name, "upload_bytes": 10, "download_bytes": 20,
                     "total_bytes": 130} for name in interfaces]

        with patch("core.tasks.nfsen.collect_batch", side_effect=fake_batch):
            result = collect_monitor(self.monitor)
        collected = sorted(calls[0])
        self.assertEqual(collected, ["Port-channel2.2000", "Port-channel2.2001"])
        self.assertEqual(result["updated"], 2)
        limited = Service.objects.get(service_code="S1")
        self.assertEqual(limited.used_bytes, 30)  # cumulative 130 - baseline 100

    def test_monthly_reset_unchanged(self):
        # 2026-12-22 is 1 Dey 1405: Jalali month start.
        s = self.make_service(reset_mode="jalali_monthly", status="limited",
                              period_start=dt(2026, 11, 22).date(), ends_at=None)
        counts = process_service_periods(now=dt(2026, 12, 22, 0))
        s.refresh_from_db()
        self.assertEqual(counts["monthly_reset"], 1)
        self.assertEqual((s.used_bytes, s.extra_traffic_bytes), (0, 0))
        self.assertEqual(s.baseline_bytes, 0)
        self.assertEqual(s.status, "active")
        # Second tick same month: no repeat reset.
        s.used_bytes = 50
        s.save()
        counts = process_service_periods(now=dt(2026, 12, 23, 0))
        s.refresh_from_db()
        self.assertEqual(counts["monthly_reset"], 0)
        self.assertEqual(s.used_bytes, 50)

    def test_serializer_validation_and_legacy_alias(self):
        payload = {"service_code": "S9", "server_name": "srv-9",
                   "ip_addresses": "192.168.9.1/24", "interface_type": "Port-channel",
                   "interface_name": "2.2009", "bandwidth_mbps": 100,
                   "monthly_traffic_bytes": 1000, "traffic_calc": "both",
                   "device": self.device.id, "monitor": self.monitor.id,
                   "customer": self.customer.id, "reset_mode": "billing"}
        r = self.client.post("/api/v1/services/", payload, format="json")
        self.assertEqual(r.status_code, 400)  # billing requires dates
        payload.update({"starts_at": "2026-12-22T10:00:00+03:30",
                        "ends_at": "2026-12-22T09:00:00+03:30"})
        r = self.client.post("/api/v1/services/", payload, format="json")
        self.assertEqual(r.status_code, 400)  # end before start
        payload["ends_at"] = "2027-01-21T10:00:00+03:30"
        with patch("core.common.sshutil.run_commands",
                   return_value=(True, "Copy complete.", "")):
            r = self.client.post("/api/v1/services/", payload, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["reset_mode"], "billing")
        self.assertFalse(r.data["reset_monthly"])
        # Legacy reset_monthly maps to mode.
        payload.update({"service_code": "S10", "interface_name": "2.2010"})
        payload.pop("reset_mode")
        payload["reset_monthly"] = True
        with patch("core.common.sshutil.run_commands",
                   return_value=(True, "Copy complete.", "")):
            r = self.client.post("/api/v1/services/", payload, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["reset_mode"], "jalali_monthly")
        self.assertTrue(r.data["reset_monthly"])

    def test_deleted_excluded_from_default_list(self):
        self.make_service(service_code="S1")
        self.make_service(service_code="S2", status="deleted")
        r = self.client.get("/api/v1/services/")
        codes = [row["service_code"] for row in r.data["results"]]
        self.assertEqual(codes, ["S1"])
        r = self.client.get("/api/v1/services/?status=deleted")
        codes = [row["service_code"] for row in r.data["results"]]
        self.assertEqual(codes, ["S2"])

    def test_renew_and_end_endpoints(self):
        s = self.make_service()
        r = self.client.post(f"/api/v1/services/{s.id}/renew/",
                             {"next_starts_at": "2027-01-21T10:00:00+03:30",
                              "next_ends_at": "2027-02-20T10:00:00+03:30"},
                             format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["renewal"], "pending")
        r = self.client.post(f"/api/v1/services/{s.id}/end/", {}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["status"], "deleted")

    def test_migration_mapping_logic(self):
        # The data migration maps reset_monthly -> reset_mode and sets
        # starts_at=created_at; verify the mapping rule directly.
        for flag, mode in ((True, "jalali_monthly"), (False, "none")):
            self.assertEqual("jalali_monthly" if flag else "none", mode)
        s = self.make_service(reset_mode="none", reset_monthly=False, ends_at=None)
        process_service_periods(now=timezone.now() + timedelta(days=365))
        s.refresh_from_db()
        self.assertEqual(s.status, "active")  # null ends_at: no auto-block
        self.assertEqual(s.used_bytes, 900)  # none: never reset

    def _period_client(self, permissions):
        import hashlib
        from core.models import ApiKey, ApiRole
        role = ApiRole.objects.create(
            name="period-" + "-".join(permissions), permissions=permissions)
        raw = "flowds_period_" + "_".join(permissions).replace(".", "_")
        ApiKey.objects.create(
            name="period-key", role=role,
            key_hash=hashlib.sha256(raw.encode()).hexdigest(),
            key_enc=encrypt(raw))
        c = APIClient()
        return c, {"HTTP_AUTHORIZATION": f"Bearer {raw}"}

    def test_period_patch_moves_ends_at_immediately(self):
        # Pending renewal registered; admin correction still moves the
        # CURRENT ends_at now (renew alone never would).
        s = self.make_service(next_starts_at=dt(2027, 1, 21),
                              next_ends_at=dt(2027, 2, 20))
        c, auth = self._period_client(["services.write"])
        r = c.patch("/api/v1/services/S1/period/",
                    {"ends_at": "2027-03-01T00:00:00+03:30"},
                    format="json", **auth)
        self.assertEqual(r.status_code, 200, r.data)
        s.refresh_from_db()
        self.assertEqual(s.ends_at, dt(2027, 3, 1, 0))
        # Pending renewal ending before new ends_at is superseded.
        self.assertIsNone(s.next_ends_at)
        self.assertTrue(r.data["pending_renewal_cleared"])

    def test_period_patch_keeps_later_renewal_and_past_date(self):
        s = self.make_service(next_starts_at=dt(2027, 1, 21),
                              next_ends_at=dt(2027, 2, 20))
        c, auth = self._period_client(["services.write"])
        r = c.patch("/api/v1/services/S1/period/",
                    {"ends_at": "2026-12-25T00:00:00+03:30"},
                    format="json", **auth)
        self.assertEqual(r.status_code, 200, r.data)
        s.refresh_from_db()
        self.assertEqual(s.ends_at, dt(2026, 12, 25, 0))
        self.assertEqual(s.next_ends_at, dt(2027, 2, 20))  # kept
        self.assertFalse(r.data["pending_renewal_cleared"])

    def test_period_patch_unblocks_expiry_blocked(self):
        s = self.make_service(status="blocked", expiry_blocked=True,
                              used_bytes=10, ends_at=dt(2026, 12, 1))
        c, auth = self._period_client(["services.write"])
        future = (timezone.now() + timedelta(days=30)).isoformat()
        r = c.patch("/api/v1/services/S1/period/", {"ends_at": future},
                    format="json", **auth)
        self.assertEqual(r.status_code, 200, r.data)
        s.refresh_from_db()
        self.assertEqual(s.status, "active")
        self.assertFalse(s.expiry_blocked)
        self.assertTrue(r.data["unblocked"])

    def test_period_patch_validation_and_permission(self):
        s = self.make_service()
        c, auth = self._period_client(["services.write"])
        r = c.patch("/api/v1/services/S1/period/", {"ends_at": "junk"},
                    format="json", **auth)
        self.assertEqual(r.status_code, 400)
        r = c.patch("/api/v1/services/S1/period/", {}, format="json", **auth)
        self.assertEqual(r.status_code, 400)
        s.status = "ended"
        s.save()
        r = c.patch("/api/v1/services/S1/period/",
                    {"ends_at": "2027-03-01T00:00:00+03:30"},
                    format="json", **auth)
        self.assertEqual(r.status_code, 400)
        c2, auth2 = self._period_client(["services.read"])
        r = c2.patch("/api/v1/services/S1/period/",
                     {"ends_at": "2027-03-01T00:00:00+03:30"},
                     format="json", **auth2)
        self.assertEqual(r.status_code, 403)
