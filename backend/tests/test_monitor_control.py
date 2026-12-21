"""Monitor control: NfSen interface list/create/update/delete proxy.

The NfSen server calls are mocked at core.views_main.nfsen.*; every
mutation (and its failure) must land in the admin history.
"""
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from core.crypto import encrypt
from core.models import LogEntry, Monitor

User = get_user_model()

ROW = {"router": "Cisco7606", "router_name": "Cisco7606", "ifindex": 60,
       "interface": "Port-channel2.1351",
       "interface_name": "Port-channel2.1351",
       "ifname": "Port-channel2.1351", "description": "RESPINA-IXP",
       "label": "Port-channel2.1351 (RESPINA-IXP)"}


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class MonitorControlTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser("admin", "a@example.com", "password123")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.monitor = Monitor.objects.create(
            device_name="Cisco7606", nfsen_ip="10.0.0.2",
            api_key_enc=encrypt("secret-key"))
        self.url = f"/api/v1/monitors/{self.monitor.id}/interfaces/"

    def test_list_interfaces(self):
        with patch("core.views_main.nfsen.list_interfaces",
                   return_value=(200, {"interfaces": [ROW], "source": "mysql"})) as mock:
            r = self.client.get(self.url)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["interfaces"][0]["interface_name"],
                         "Port-channel2.1351")
        self.assertEqual(r.data["source"], "mysql")
        self.assertEqual(r.data["monitor"]["device_name"], "Cisco7606")
        mock.assert_called_once()
        self.assertNotIn("secret-key", str(r.data))

    def test_list_error_keeps_server_detail(self):
        with patch("core.views_main.nfsen.list_interfaces",
                   return_value=(401, {"error": "unauthorized"})):
            r = self.client.get(self.url)
        self.assertEqual(r.status_code, 401)
        self.assertIn("unauthorized", r.data["detail"])
        self.assertIn("HTTP 401", r.data["detail"])

    def test_create_interface_and_log(self):
        payload = {"ifindex": 84, "interface_name": "Port-channel2.2026",
                   "description": "Customer-A", "api_key": "must-not-pass"}
        with patch("core.views_main.nfsen.create_interface",
                   return_value=(201, {"ok": True, "interface": ROW})) as mock:
            r = self.client.post(self.url, payload, format="json")
        self.assertEqual(r.status_code, 201)
        sent = mock.call_args[0][1]
        self.assertEqual(sent, {"ifindex": 84,
                                "interface_name": "Port-channel2.2026",
                                "description": "Customer-A"})
        entry = LogEntry.objects.get(kind="admin")
        self.assertEqual(entry.actor, "admin")
        self.assertIn("monitor interface create Cisco7606", entry.action)
        self.assertIn("Port-channel2.2026", entry.action)
        self.assertIn("ifindex=84", entry.action)

    def test_create_duplicate_409_and_failure_log(self):
        with patch("core.views_main.nfsen.create_interface",
                   return_value=(409, {"error": "ifindex 60 already exists"})):
            r = self.client.post(self.url, {"ifindex": 60,
                                            "interface_name": "Port-channel9.1"},
                                 format="json")
        self.assertEqual(r.status_code, 409)
        self.assertIn("already exists", r.data["detail"])
        entry = LogEntry.objects.get(kind="admin")
        self.assertIn("failed", entry.action)
        self.assertIn("HTTP 409", entry.detail)

    def test_update_interface_and_log(self):
        with patch("core.views_main.nfsen.update_interface",
                   return_value=(200, {"ok": True, "interface": ROW})) as mock:
            r = self.client.put(self.url + "60/",
                                {"interface_name": "Port-channel2.1352",
                                 "description": "New-Desc"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(mock.call_args[0][1], 60)
        self.assertEqual(mock.call_args[0][2],
                         {"interface_name": "Port-channel2.1352",
                          "description": "New-Desc"})
        entry = LogEntry.objects.get(kind="admin")
        self.assertIn("monitor interface update Cisco7606 ifindex=60",
                      entry.action)
        self.assertIn("Port-channel2.1352", entry.action)

    def test_delete_interface_and_log(self):
        with patch("core.views_main.nfsen.delete_interface",
                   return_value=(200, {"ok": True, "deleted": ROW})) as mock:
            r = self.client.delete(
                self.url + "60/",
                {"router_name": "Cisco7606",
                 "interface_name": "Port-channel2.1351"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(mock.call_args[0][1:], (60, "Cisco7606"))
        entry = LogEntry.objects.get(kind="admin")
        self.assertIn("monitor interface delete Cisco7606", entry.action)
        self.assertIn("Port-channel2.1351", entry.action)

    def test_delete_missing_404(self):
        with patch("core.views_main.nfsen.delete_interface",
                   return_value=(404, {"error": "interface not found"})):
            r = self.client.delete(self.url + "999/", {}, format="json")
        self.assertEqual(r.status_code, 404)
        self.assertIn("not found", r.data["detail"])

    def test_unauthenticated_rejected(self):
        with patch("core.views_main.nfsen.list_interfaces") as mock:
            r = APIClient().get(self.url)
        self.assertIn(r.status_code, (401, 403))
        mock.assert_not_called()
