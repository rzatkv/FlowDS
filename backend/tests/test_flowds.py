import hashlib
from unittest.mock import patch

import pyotp
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from core.crypto import encrypt
from core.models import (ApiKey, ApiRole, Customer, Device, DeviceOperations, Monitor, Service,
                         Shell, StaffProfile, StaffRole, TrafficPurchase)
from core import sshutil
from core.shellrules import render_shell, validate_shell
from core.sshutil import parse_show_version

User = get_user_model()
SHOW_VERSION = """Cisco IOS Software, C7600 Software (c7600s72033-advipservicesk9-mz), Version 15.2(4)S7, RELEASE SOFTWARE
Router1 uptime is 10 weeks
cisco CISCO7606 (RSP720) processor
Model number: CISCO7606
"""


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class FlowDSTests(TestCase):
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

    def make_service(self, **kw):
        defaults = dict(service_code="S1", server_name="srv-1", ip_addresses="192.168.1.1/24, 192.168.2.1/24",
                        interface_type="Port-channel", interface_name="2.1351", bandwidth_mbps=100,
                        monthly_traffic_bytes=1000, traffic_calc="both", device=self.device,
                        monitor=self.monitor, customer=self.customer)
        defaults.update(kw)
        return Service.objects.create(**defaults)

    # auth
    def test_login_and_me(self):
        c = APIClient()
        r = c.post("/api/v1/auth/login/", {"username": "admin", "password": "password123"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertIn("access", r.data)
        r = self.client.get("/api/v1/auth/me/")
        self.assertEqual(r.data["username"], "admin")

    def test_avatar_upload_and_read(self):
        import tempfile
        from django.core.files.uploadedfile import SimpleUploadedFile
        png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082")
        with tempfile.TemporaryDirectory() as media:
            with override_settings(MEDIA_ROOT=media):
                r = self.client.patch("/api/v1/auth/me/",
                                      {"avatar": SimpleUploadedFile("a.png", png, "image/png")},
                                      format="multipart")
                self.assertEqual(r.status_code, 200, r.data)
                self.assertTrue(r.data["avatar_url"].startswith("/uploads/avatars/"))
                import os
                saved = os.path.join(media, r.data["avatar_url"].removeprefix("/uploads/"))
                with open(saved, "rb") as fh:
                    self.assertEqual(fh.read(), png)

    def test_login_2fa_flow(self):
        profile, _ = StaffProfile.objects.get_or_create(user=self.admin)
        secret = pyotp.random_base32()
        profile.totp_secret_enc = encrypt(secret)
        profile.totp_enabled = True
        profile.save()
        c = APIClient()
        r = c.post("/api/v1/auth/login/", {"username": "admin", "password": "password123"}, format="json")
        self.assertTrue(r.data["requires_2fa"])
        code = pyotp.TOTP(secret).now()
        r = c.post("/api/v1/auth/login/2fa/", {"challenge": r.data["challenge"], "code": code}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertIn("access", r.data)

    def test_phone_otp_login(self):
        profile, _ = StaffProfile.objects.get_or_create(user=self.admin)
        profile.phone = "09121111111"
        profile.save()
        with patch("core.views_auth.send_sms") as sms:
            r = APIClient().post("/api/v1/auth/login/phone/request/", {"phone": "09121111111"}, format="json")
            self.assertEqual(r.status_code, 200)
            code = sms.call_args[0][1].split(": ")[-1]
        r = APIClient().post("/api/v1/auth/login/phone/verify/",
                             {"phone": "09121111111", "code": code}, format="json")
        self.assertEqual(r.status_code, 200)

    def test_staff_permission_denied(self):
        role = StaffRole.objects.create(name="viewer", permissions=["dashboard.view"])
        user = User.objects.create_user("staff1", password="password123")
        profile, _ = StaffProfile.objects.get_or_create(user=user)
        profile.roles.add(role)
        c = APIClient()
        c.force_authenticate(user)
        self.assertEqual(c.get("/api/v1/devices/").status_code, 403)
        self.assertEqual(c.get("/api/v1/dashboard/").status_code, 200)

    # shell rules
    def test_shell_validation(self):
        self.assertTrue(validate_shell("interface %interface_name%\ndescription %description%\nno shutdown")["ok"])
        self.assertTrue(validate_shell("interface Port-channel2.1351\ndescription srv-1\nbandwidth 100000")["ok"])
        # Port shut/no-shut and other genuine interface-submode commands.
        for good in ["interface %interface_name%\nshut", "interface %interface_name%\nshutdown",
                     "interface %interface_name%\nno shut",
                     "interface GigabitEthernet0/1\nchannel-group 2 mode active\nspanning-tree portfast",
                     "interface GigabitEthernet0/1\ncdp enable\nlldp transmit\nstorm-control broadcast level 10",
                     "interface GigabitEthernet0/1\ndescription key service for customer\nkeepalive 10",
                     "interface GigabitEthernet0/1\nlogging event link-status\nsnmp trap link-status"]:
            self.assertTrue(validate_shell(good)["ok"], good)
        for bad in ["reload\nexit", "ip route 0.0.0.0 0.0.0.0 10.0.0.1\nexit",
                    "interface x", "توضیحات\nexit", "configure terminal\nexit",
                    "logging host 10.0.0.1\nexit", "snmp-server community public\nexit",
                    "router ospf 1\nexit", "username admin password x\nexit"]:
            self.assertFalse(validate_shell(bad)["ok"], bad)

    def test_render_secondary(self):
        service = self.make_service()
        lines = render_shell("interface %interface_name%\nip address %ipaddress%\ndescription %description%",
                             service=service)
        self.assertEqual(lines[0], "interface Port-channel2.1351")
        # AutoDS-style pair and no-underscore aliases resolve to the same full name.
        self.assertEqual(render_shell("interface %interface_mode% %interface_name%\nexit",
                                      service=service)[0], "interface Port-channel2.1351")
        self.assertEqual(render_shell("interface %interfacename%\nexit",
                                      service=service)[0], "interface Port-channel2.1351")
        self.assertEqual(render_shell("interface %interfacemode% %interfacename%\nexit",
                                      service=service)[0], "interface Port-channel2.1351")
        self.assertEqual(lines[1], "ip address 192.168.1.1/24")
        self.assertEqual(lines[2], "ip address 192.168.2.1/24 secondary")
        self.assertEqual(lines[3], "description srv-1")

    def test_all_variables_render(self):
        from core.sms import render_template
        service = self.make_service()
        lines = render_shell(
            "interface %interface_name%\ndescription %description%\n"
            "service-policy output %shape%\nencapsulation dot1Q %vlanid%\n"
            "ip address %ipaddress%",
            service=service)
        self.assertEqual(lines, ["interface Port-channel2.1351", "description srv-1",
                                 "service-policy output 100m", "encapsulation dot1Q 1351",
                                 "ip address 192.168.1.1/24",
                                 "ip address 192.168.2.1/24 secondary"])
        text = render_template("سلام %clientname%، سرور %servername% به %percentage% درصد رسید",
                               {"servername": "srv-1", "percentage": 80.0,
                                "clientname": "رضا کریمی"})
        self.assertEqual(text, "سلام رضا کریمی، سرور srv-1 به 80 درصد رسید")
        self.assertNotIn("%", text)
        # Bare %ipaddress% still gets the ip address command on every IP.
        bare = render_shell("interface %interface_name%\n%ipaddress%", service=service)
        self.assertEqual(bare[1:], ["ip address 192.168.1.1/24",
                                    "ip address 192.168.2.1/24 secondary"])

    def test_show_version_parse(self):
        parsed = parse_show_version(SHOW_VERSION)
        self.assertEqual(parsed["hostname"], "Router1")
        self.assertEqual(parsed["model"], "CISCO7606")
        self.assertEqual(parsed["os_version"], "15.2(4)S7")

    def test_nexus_hostname_from_show_hostname_slow_stream(self):
        # NX-OS: "Kernel uptime is" is not the hostname, show version
        # streams slowly (Device name near the end), and the hostname
        # itself comes from running "show hostname" on the device.
        nxos = ("Cisco NX-OS Software\r\nNXOS: version 10.3(2)\r\n"
                "  cisco Nexus9000 C9300v Chassis\r\n"
                "Device name: switch\r\nKernel uptime is 3 day(s)\r\nswitch#")
        parsed = parse_show_version(nxos)
        self.assertEqual(parsed["hostname"], "switch")
        self.assertEqual(parsed["model"], "Nexus9000 C9300v")
        self.assertEqual(parsed["os_version"], "NX-OS 10.3(2)")
        self.assertEqual(sshutil.parse_show_hostname(
            "switch# show hostname\r\nswitch\r\nswitch#"), "switch")
        self.assertEqual(sshutil.parse_show_hostname(
            "% Invalid input detected at '^' marker.\r\nRouter1#"), "")

        sent, chunks = [], [["switch#"], ["switch# terminal length 0\r\nswitch#"],
                            ["switch# show version\r\nCisco NX-OS Software\r\n"],
                            ["NXOS: version 10.3(2)\r\n  cisco Nexus9000 C9300v Chassis\r\n"],
                            ["Device name: switch\r\nKernel uptime is 3 day(s)\r\nswitch#"],
                            ["switch# show hostname\r\nswitch\r\nswitch#"]]

        class Channel:
            def send(self, data):
                sent.append(data.strip())

            def recv_ready(self):
                return bool(chunks and chunks[0])

            def recv(self, _size):
                return chunks.pop(0).pop(0).encode() if chunks[0] else b""

        class Client:
            def invoke_shell(self):
                return Channel()

            def close(self):
                pass

        with patch("core.sshutil._connect", return_value=Client()):
            result = sshutil.test_and_show_version(self.device)
        self.assertTrue(result["ok"], result)
        self.assertEqual(result["hostname"], "switch")
        self.assertEqual(result["model"], "Nexus9000 C9300v")
        self.assertIn("show hostname", sent)

    def test_shell_execution_enters_config_mode(self):
        # Fake Cisco: interface commands are invalid outside config mode.
        # Login sends the NX-OS copyright banner first: it must not land
        # in the execution log, and show version/hostname (connection
        # test only) must never be sent by a shell run.
        banner = ("Cisco NX-OS Software\r\n"
                  "Copyright (c) 2002-2024, Cisco Systems, Inc. "
                  "All rights reserved.\r\nRouter1#")
        sent, state = [], {"mode": "exec", "pending": banner}

        class Channel:
            def send(self, data):
                cmd = data.strip()
                sent.append(cmd)
                if cmd == "configure terminal" and state["mode"] == "exec":
                    state["mode"] = "config"
                    state["pending"] = "Enter configuration commands, one per line.\r\nRouter1(config)#"
                elif cmd.startswith("interface ") and state["mode"] == "config":
                    state["mode"] = "config-if"
                    state["pending"] = "Router1(config-if)#"
                elif cmd == "end":
                    state["mode"] = "exec"
                    state["pending"] = "Router1#"
                elif cmd == "copy running-config startup-config" and state["mode"] == "exec":
                    state["pending"] = "Destination filename [startup-config]? "
                elif cmd == "" and state["mode"] == "exec":
                    state["pending"] = "Building configuration...\r\n[OK]\r\nRouter1#"
                elif cmd == "exit":
                    state["pending"] = ""
                elif state["mode"] in ("config", "config-if"):
                    state["pending"] = f"Router1({state['mode']})#"
                else:
                    state["pending"] = "% Invalid input detected at '^' marker.\r\nRouter1#"

            def recv_ready(self):
                return bool(state["pending"])

            def recv(self, _size):
                data, state["pending"] = state["pending"], ""
                return data.encode()

        class Client:
            def invoke_shell(self):
                return Channel()

            def close(self):
                pass

        with patch("core.sshutil._connect", return_value=Client()), \
                patch("core.sshutil.time.sleep"):
            ok, log, error = sshutil.run_commands(
                self.device,
                ["interface Port-channel2.1351", "description srv-1"],
                config_mode=True)
        self.assertTrue(ok, log)
        self.assertEqual(error, "")
        self.assertEqual(sent, ["configure terminal", "interface Port-channel2.1351",
                                "description srv-1", "end",
                                "copy running-config startup-config", "", "exit"])
        self.assertNotIn("show version", sent)
        self.assertNotIn("show hostname", sent)
        self.assertNotIn("Copyright", log)
        self.assertNotIn("Cisco NX-OS Software", log)

    def test_shell_stops_on_cannot_error_and_never_saves(self):
        # NX-OS QoS failure has no "%" and no "Error:": execution must stop
        # there, later commands must not run, and copy/wr must never run.
        sent, state = [], {"pending": "Router1#", "mode": "exec"}

        class Channel:
            def send(self, data):
                cmd = data.strip()
                sent.append(cmd)
                if cmd == "configure terminal":
                    state["mode"] = "config"
                    state["pending"] = "Router1(config)#"
                elif cmd.startswith("interface "):
                    state["mode"] = "config-if"
                    state["pending"] = "Router1(config-if)#"
                elif cmd.startswith("service-policy"):
                    state["pending"] = ("Cannot apply output qos policy to "
                                        "sub-interface po2.2026\r\nRouter1(config-if)#")
                elif cmd == "end":
                    state["mode"] = "exec"
                    state["pending"] = "Router1#"
                elif cmd == "exit":
                    state["pending"] = ""
                else:
                    state["pending"] = f"Router1({state['mode']})#"

            def recv_ready(self):
                return bool(state["pending"])

            def recv(self, _size):
                data, state["pending"] = state["pending"], ""
                return data.encode()

        class Client:
            def invoke_shell(self):
                return Channel()

            def close(self):
                pass

        with patch("core.sshutil._connect", return_value=Client()), \
                patch("core.sshutil.time.sleep"):
            ok, log, error = sshutil.run_commands(
                self.device,
                ["interface Port-channel2.2026", "service-policy output 60m",
                 "description must-not-run", "no shutdown"],
                config_mode=True)
        self.assertFalse(ok)
        self.assertIn("Cannot apply output qos policy", error)
        self.assertNotIn("description must-not-run", sent)
        self.assertNotIn("no shutdown", sent)
        self.assertNotIn("copy running-config startup-config", sent)
        self.assertNotIn("wr", sent)

    def test_detect_error_ignores_echo_and_info_syslog(self):
        self.assertEqual(sshutil.detect_error(
            "Router1(config-if)# description error-cannot-link\r\nRouter1(config-if)#",
            "description error-cannot-link"), "")
        self.assertEqual(sshutil.detect_error(
            "%SYS-5-CONFIG_I: Configured from console\r\nRouter1#"), "")
        self.assertIn("Cannot", sshutil.detect_error(
            "Cannot apply output qos policy to sub-interface po2.2026\r\nRouter1(config-if)#",
            "service-policy output 60m"))

    def test_save_config_wr_fallback(self):
        sent, pending = [], {"data": ""}

        class Channel:
            def send(self, data):
                cmd = data.strip()
                sent.append(cmd)
                pending["data"] = ("% Invalid input detected at '^' marker.\r\nRouter1#"
                                   if cmd.startswith("copy")
                                   else "Building configuration...\r\n[OK]\r\nRouter1#")

            def recv_ready(self):
                return bool(pending["data"])

            def recv(self, _size):
                data, pending["data"] = pending["data"], ""
                return data.encode()

        with patch("core.sshutil.time.sleep"):
            ok, error = sshutil._save_config(Channel(), [])
        self.assertTrue(ok, error)
        self.assertEqual(sent, ["copy running-config startup-config", "wr"])

    def test_save_config_nxos_copy_success_never_sends_wr(self):
        # NX-OS copy streams a progress bar (with pauses) and ends with
        # "Copy complete." + prompt, no "[OK]". That is success: wr must
        # never be sent (it is invalid on NX-OS and used to fail the
        # whole shell after the config had already been saved).
        sent = []
        chunks = ["Cisco9K-Core# copy running-config startup-config\r\n"
                  "[#                                       ]   0%\r",
                  None,  # pause mid-copy: no output for a while
                  "[####################                    ]  50%\r",
                  "[########################################] 100%\r\n"
                  "Copy complete, now saving to disk (please wait)...\r\n"
                  "Copy complete.\r\nCisco9K-Core#"]

        class Channel:
            def send(self, data):
                sent.append(data.strip())
                if data.strip() == "wr":
                    chunks.append("\r\n                ^\r\n"
                                  "% Incomplete command at '^' marker.\r\n"
                                  "Cisco9K-Core#")

            def recv_ready(self):
                if chunks and chunks[0] is None:
                    chunks.pop(0)
                    return False
                return bool(chunks)

            def recv(self, _size):
                return chunks.pop(0).encode()

        log = []
        with patch("core.sshutil.time.sleep"):
            ok, error = sshutil._save_config(Channel(), log)
        self.assertTrue(ok, error)
        self.assertEqual(sent, ["copy running-config startup-config"])
        self.assertIn("Copy complete.", "".join(log))

    @patch("core.views_main.sshutil.test_and_show_version")
    def test_device_create_parses(self, mock_test):
        mock_test.return_value = {"ok": True, "output": SHOW_VERSION, "error": "",
                                  "model": "CISCO7606", "hostname": "Router1", "os_version": "15.2(4)S7"}
        r = self.client.post("/api/v1/devices/", {"name": "core2", "ip": "10.0.0.9", "ssh_port": 22,
                                                  "username": "u", "password": "p"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["hostname"], "Router1")
        self.assertNotIn("password", r.data)
        self.assertTrue(r.data["has_password"])

    def test_device_delete_confirm(self):
        r = self.client.delete(f"/api/v1/devices/{self.device.id}/", {"confirm_name": "wrong"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.delete(f"/api/v1/devices/{self.device.id}/", {"confirm_name": "core1"}, format="json")
        self.assertEqual(r.status_code, 204)

    def test_terminal_blocked(self):
        r = self.client.post(f"/api/v1/devices/{self.device.id}/terminal/",
                             {"command": "reload"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertTrue(r.data["blocked"])

    # monitors
    @patch("core.views_main.nfsen.test_monitor")
    def test_monitor_field_error(self, mock_test):
        mock_test.return_value = (False, {"api_key": ["bad key"]}, "bad key")
        r = self.client.post("/api/v1/monitors/", {"device_name": "Cisco7606", "nfsen_ip": "10.0.0.2",
                                                   "api_key": "wrong", "collect_interval_minutes": 5},
                             format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("api_key", r.data["fields"])

    @patch("core.views_main.nfsen.test_monitor")
    def test_monitor_create_ok(self, mock_test):
        mock_test.return_value = (True, {}, "ok")
        r = self.client.post("/api/v1/monitors/", {"device_name": "Cisco7606", "nfsen_domain": "nfsen.example.com",
                                                   "api_key": "k", "collect_interval_minutes": 5},
                             format="json")
        self.assertEqual(r.status_code, 201)
        self.assertNotIn("api_key", r.data)

    # services
    @patch("core.common.sshutil.run_commands")
    def test_service_create_initial_op_and_add_traffic(self, mock_run):
        mock_run.return_value = (True, "login\ncommands\nexit\n", "")
        shell = Shell.objects.create(device=self.device, name="initial",
                                     body="interface %interface_mode%\ndescription %description%")
        DeviceOperations.objects.create(device=self.device, initial_shell=shell)
        r = self.client.post("/api/v1/services/", {
            "service_code": "S9", "server_name": "srv-9", "ip_addresses": "192.168.1.1/24",
            "interface_type": "Port-channel", "interface_name": "2.1351", "bandwidth_mbps": 100,
            "monthly_traffic_bytes": 1000, "traffic_calc": "both", "device": self.device.id,
            "monitor": self.monitor.id, "customer": self.customer.id, "reset_monthly": True}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["initial_execution"]["status"], "success")
        self.assertEqual(r.data["bandwidth_display"], "100m")
        sid = r.data["id"]
        r = self.client.post(f"/api/v1/services/{sid}/add-traffic/", {"bytes": 500}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(TrafficPurchase.objects.count(), 1)
        service = Service.objects.get(pk=sid)
        self.assertEqual(service.total_bytes, 1500)

    @patch("core.common.sshutil.run_commands")
    def test_service_not_created_when_initial_op_fails(self, mock_run):
        mock_run.return_value = (False, "Cannot apply output qos policy to sub-interface po2.2026\n",
                                 "Cannot apply output qos policy to sub-interface po2.2026")
        shell = Shell.objects.create(device=self.device, name="initial",
                                     body="interface %interface_mode%\nservice-policy output %shape%")
        DeviceOperations.objects.create(device=self.device, initial_shell=shell)
        payload = {
            "service_code": "S10", "server_name": "srv-10", "ip_addresses": "192.168.1.1/24",
            "interface_type": "Port-channel", "interface_name": "2.2026", "bandwidth_mbps": 60,
            "monthly_traffic_bytes": 1000, "traffic_calc": "both", "device": self.device.id,
            "monitor": self.monitor.id, "customer": self.customer.id, "reset_monthly": True}
        r = self.client.post("/api/v1/services/", payload, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(Service.objects.count(), 0)
        self.assertIn("Cannot apply output qos policy", r.data["diagnostic"])
        self.assertEqual(r.data["initial_execution"]["status"], "failed")
        # same behaviour through the public web service
        raw = self._api_key(["services.write"])
        r = APIClient().post("/api/v1/services/", payload, format="json",
                             HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(Service.objects.count(), 0)
        self.assertIn("Cannot apply output qos policy", r.data["diagnostic"])

    def test_service_validation(self):
        r = self.client.post("/api/v1/services/", {
            "service_code": "Sx", "server_name": "سرور", "ip_addresses": "",
            "interface_type": "Port-channel", "interface_name": "abc", "bandwidth_mbps": 100,
            "monthly_traffic_bytes": 1, "traffic_calc": "both", "device": self.device.id,
            "monitor": self.monitor.id}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("server_name", r.data["fields"])

    # public API Bearer
    def _api_key(self, permissions):
        role = ApiRole.objects.create(name="r" + str(len(permissions)) + permissions[0],
                                      permissions=permissions)
        raw = "flowds_testtoken123"
        ApiKey.objects.create(name="key1", role=role,
                              key_hash=hashlib.sha256(raw.encode()).hexdigest(),
                              key_enc=encrypt(raw))
        return raw

    def test_public_bearer_allow_and_deny(self):
        raw = self._api_key(["customers.read"])
        c = APIClient()
        r = c.get("/api/v1/customers/", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 200)
        r = c.post("/api/v1/customers/", {"customer_code": "C2", "full_name": "X"}, format="json",
                   HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 403)
        r = c.get("/api/v1/customers/", HTTP_X_API_KEY=raw)
        self.assertIn(r.status_code, (401, 403))

    def test_public_add_traffic_purchase(self):
        service = self.make_service()
        raw = self._api_key(["services.add_traffic"])
        r = APIClient().post(f"/api/v1/services/{service.service_code}/add-traffic/",
                             {"bytes": 250}, format="json", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["source"], "api")
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, 250)

    # reports / stats / docs
    def test_reports_and_stats(self):
        self.make_service(used_bytes=400)
        for fmt in ("xlsx", "txt", "pdf"):
            for lang in ("fa", "en"):
                r = self.client.get(f"/api/v1/reports/customers/?format={fmt}&lang={lang}")
                self.assertEqual(r.status_code, 200, (fmt, lang))
                self.assertTrue(len(r.content) > 100)
                r = self.client.get(f"/api/v1/reports/services/?format={fmt}&lang={lang}")
                self.assertEqual(r.status_code, 200, (fmt, lang))
        r = self.client.get("/api/v1/stats/cards/")
        self.assertEqual(r.data["top_consumer"]["name"], "srv-1")
        r = self.client.get("/api/v1/stats/charts/?kind=total&range=30d")
        self.assertIn("series", r.data)
        r = self.client.get("/api/v1/api-docs/")
        self.assertEqual(r.status_code, 200)
        self.assertIn("Bearer", str(r.data))
        r = self.client.get("/api/v1/api-docs/postman/")
        self.assertEqual(r.status_code, 200)
        for lang in ("fa", "en"):
            r = self.client.get(f"/api/v1/reports/api-docs/?format=pdf&lang={lang}")
            self.assertEqual(r.status_code, 200)
            self.assertTrue(r.content.startswith(b"%PDF"))
            self.assertGreater(len(r.content), 20000)  # full docs, not methods only

    # traffic units: binary B/KiB/MiB/GiB/TiB like NetFlow, 1024 GiB = 1 TiB
    @patch("core.common.sshutil.run_commands")
    def test_service_monthly_traffic_gb_input_and_display(self, mock_run):
        mock_run.return_value = (True, "login\nexit\n", "")
        gb = 1024 ** 3
        r = self.client.post("/api/v1/services/", {
            "service_code": "SG", "server_name": "srv-g", "ip_addresses": "192.168.1.1/24",
            "interface_type": "vlan", "interface_name": "10", "bandwidth_mbps": 100,
            "monthly_traffic_gb": 1.5, "traffic_calc": "both", "device": self.device.id,
            "monitor": self.monitor.id, "customer": self.customer.id}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["monthly_traffic_bytes"], int(1.5 * gb))
        self.assertEqual(r.data["monthly_traffic_gb"], 1.5)
        self.assertEqual(r.data["monthly_display"], {"value": 1.5, "unit": "GiB"})
        self.assertEqual(r.data["used_display"], {"value": 0, "unit": "B"})
        # under 1 GB usage -> MB; over -> GB
        service = Service.objects.get(service_code="SG")
        service.used_bytes = 500 * 1024 ** 2
        service.save(update_fields=["used_bytes"])
        r = self.client.get(f"/api/v1/services/{service.id}/")
        self.assertEqual(r.data["used_gb"], 0.48828125)
        self.assertEqual(r.data["used_display"], {"value": 500.0, "unit": "MiB"})
        self.assertEqual(r.data["remaining_display"], {"value": 1.01, "unit": "GiB"})
        # fractional GB via PATCH, invalid GB rejected
        r = self.client.patch(f"/api/v1/services/{service.id}/",
                              {"monthly_traffic_gb": 0.25}, format="json")
        self.assertEqual(r.data["monthly_display"], {"value": 256.0, "unit": "MiB"})
        r = self.client.patch(f"/api/v1/services/{service.id}/",
                              {"monthly_traffic_gb": -1}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("monthly_traffic_gb", r.data["fields"])

    def test_add_traffic_gb_staff_and_public(self):
        gb = 1024 ** 3
        service = self.make_service()
        r = self.client.post(f"/api/v1/services/{service.id}/add-traffic/",
                             {"gb": 0.5}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["bytes"], gb // 2)
        self.assertEqual(r.data["gb"], 0.5)
        self.assertEqual(r.data["display"], {"value": 512.0, "unit": "MiB"})
        raw = self._api_key(["services.add_traffic"])
        r = APIClient().post(f"/api/v1/services/{service.service_code}/add-traffic/",
                             {"gb": 2}, format="json", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["gb"], 2.0)
        self.assertEqual(r.data["display"], {"value": 2.0, "unit": "GiB"})
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, gb // 2 + 2 * gb)
        r = self.client.post(f"/api/v1/services/{service.id}/add-traffic/",
                             {"gb": 0}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("gb", r.data["fields"])

    def test_stats_and_report_gb(self):
        gb = 1024 ** 3
        self.make_service(monthly_traffic_bytes=2 * gb, used_bytes=gb // 2)
        r = self.client.get("/api/v1/stats/cards/")
        self.assertEqual(r.data["top_consumer"]["gb"], 0.5)
        self.assertEqual(r.data["top_consumer"]["display"], {"value": 512.0, "unit": "MiB"})
        r = self.client.get("/api/v1/stats/charts/?kind=total&range=7d")
        series = r.data["series"][0]
        self.assertIn("data_gb", series)
        self.assertIn(series["unit"], ("B", "KiB", "MiB", "GiB", "TiB"))
        self.assertIn("display_data", series)
        r = self.client.get("/api/v1/reports/services/?format=txt&lang=en")
        text = r.content.decode("utf-8")
        self.assertIn("B/KiB/MiB/GiB/TiB", text)
        self.assertIn("2 GiB", text)
        self.assertIn("512 MiB", text)
        r = self.client.get("/api/v1/reports/services/?format=txt&lang=fa")
        text = r.content.decode("utf-8")
        self.assertIn("GiB", text)
        self.assertIn("MiB", text)

    def test_traffic_exact_gib_like_netflow_no_rounding(self):
        from core.units import bytes_to_gb, display, format_traffic, gb_to_bytes
        gib = 1024 ** 3
        # NetFlow 7.74 GiB must show 7.74 GiB here, never 8.3 GB.
        raw = round(7.74 * gib)
        self.assertEqual(display(raw), {"value": 7.74, "unit": "GiB"})
        self.assertEqual(format_traffic(raw), "7.74 GiB")
        self.assertEqual(format_traffic(raw, "en"), "7.74 GiB")
        # Raw-byte conversion is exact, no rounding anywhere.
        self.assertEqual(bytes_to_gb(raw), raw / gib)
        self.assertEqual(bytes_to_gb(1), 1 / gib)
        self.assertEqual(gb_to_bytes(7.74), raw)
        self.assertEqual(display(1024 * gib), {"value": 1.0, "unit": "TiB"})
        service = self.make_service(monthly_traffic_bytes=3 * gib, used_bytes=gib)
        self.assertEqual(service.percent_used, 100.0 / 3)

    def test_settings_secrets_write_only(self):
        r = self.client.patch("/api/v1/settings/", {"sms_provider": "ippanel",
                                                    "sms_api_key": "topsecret"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertNotIn("topsecret", str(r.data))
        self.assertTrue(r.data["has_sms_api_key"])

    # session setting + calendar (2026-12-19 correction)
    def test_session_hours_validation_and_token_lifetime(self):
        import jwt as pyjwt
        r = self.client.patch("/api/v1/settings/", {"session_hours": 0}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("session_hours", r.data["fields"])
        r = self.client.patch("/api/v1/settings/", {"session_hours": 721}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.patch("/api/v1/settings/", {"session_hours": "5"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.patch("/api/v1/settings/", {"session_hours": 5}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["session_hours"], 5)
        c = APIClient()
        r = c.post("/api/v1/auth/login/", {"username": "admin", "password": "password123"},
                   format="json")
        self.assertEqual(r.status_code, 200)
        refresh = pyjwt.decode(r.data["refresh"], options={"verify_signature": False})
        access = pyjwt.decode(r.data["access"], options={"verify_signature": False})
        self.assertAlmostEqual(refresh["exp"] - refresh["iat"], 5 * 3600, delta=120)
        self.assertAlmostEqual(access["exp"] - access["iat"], 5 * 3600, delta=120)
        r2 = c.post("/api/v1/auth/refresh/", {"refresh": r.data["refresh"]}, format="json")
        self.assertEqual(r2.status_code, 200)
        access2 = pyjwt.decode(r2.data["access"], options={"verify_signature": False})
        self.assertAlmostEqual(access2["exp"] - access2["iat"], 5 * 3600, delta=120)

    def test_calendar_month_nowruz_and_convert(self):
        r = self.client.get("/api/v1/calendar/?year=1405&month=1")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["month_name_fa"], "فروردین")
        self.assertEqual(len(r.data["days"]), 31)
        first = r.data["days"][0]
        self.assertEqual(first["jalali"], "1405/01/01")
        self.assertEqual(first["gregorian"], "2026-03-21")
        self.assertTrue(any(o["title_en"] == "Nowruz" and o["is_holiday"]
                            for o in first["occasions"]))
        r = self.client.get("/api/v1/calendar/convert/?jalali=1405/09/28")
        self.assertEqual(r.data["gregorian"], "2026-12-19")
        r = self.client.get("/api/v1/calendar/convert/?gregorian=2026-12-19")
        self.assertEqual(r.data["jalali"], "1405/09/28")
        self.assertEqual(self.client.get("/api/v1/calendar/?year=1405&month=13").status_code, 400)

    def test_calendar_events_crud_merge_and_permission(self):
        r = self.client.post("/api/v1/calendar/events/",
                             {"title_fa": "جلسه", "title_en": "Meeting",
                              "jalali_date": "1405/01/05", "is_holiday": False,
                              "repeat_yearly": True}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["jalali_date"], "1405/01/05")
        self.assertEqual(r.data["date"], "2026-03-25")
        self.assertEqual(r.data["created_by"], "admin")
        event_id = r.data["id"]
        # merged into month grid, also next year (repeat_yearly)
        for year in (1405, 1406):
            grid = self.client.get(f"/api/v1/calendar/?year={year}&month=1").data
            day5 = grid["days"][4]
            self.assertTrue(any(o.get("custom") and o["event_id"] == event_id
                                for o in day5["occasions"]))
        r = self.client.get("/api/v1/calendar/events/?year=1405&month=1&search=Meeting")
        self.assertEqual(r.data["count"], 1)
        r = self.client.patch(f"/api/v1/calendar/events/{event_id}/",
                              {"jalali_date": "1405/02/10"}, format="json")
        self.assertEqual(r.data["jalali_date"], "1405/02/10")
        # staff without calendar.write cannot create; without calendar.read cannot list
        staff = User.objects.create_user("plain", password="password123")
        StaffProfile.objects.create(user=staff)
        c = APIClient(); c.force_authenticate(staff)
        self.assertEqual(c.get("/api/v1/calendar/events/").status_code, 403)
        self.assertEqual(c.post("/api/v1/calendar/events/",
                                {"title_fa": "x", "jalali_date": "1405/01/01"},
                                format="json").status_code, 403)
        self.assertEqual(self.client.delete(f"/api/v1/calendar/events/{event_id}/").status_code, 204)

    def test_report_dates_shamsi_fa_gregorian_en(self):
        import datetime as dt
        from django.utils import timezone as dj_tz
        self.make_service()
        # created now (Tehran) -> fa report shows today's Jalali, en shows Gregorian
        import jdatetime
        today_g = dj_tz.localtime(dj_tz.now()).date()
        today_j = jdatetime.date.fromgregorian(date=today_g)
        jalali_str = f"{today_j.year:04d}/{today_j.month:02d}/{today_j.day:02d}"
        r = self.client.get("/api/v1/reports/services/?format=txt&lang=fa")
        self.assertIn(jalali_str, r.content.decode("utf-8"))
        r = self.client.get("/api/v1/reports/services/?format=txt&lang=en")
        text = r.content.decode("utf-8")
        self.assertIn(today_g.isoformat(), text)
        self.assertNotIn(jalali_str, text)
        self.assertIsInstance(dt.date.today(), dt.date)

    def test_i18n_languages_and_overrides(self):
        r = self.client.get("/api/v1/i18n/languages/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual([item["code"] for item in r.data],
                         ["fa", "en", "zh", "ja", "ko", "ar", "ru", "fr"])
        rtl = {item["code"]: item["rtl"] for item in r.data}
        self.assertTrue(rtl["fa"] and rtl["ar"])
        self.assertFalse(any(rtl[code] for code in ("en", "zh", "ja", "ko", "ru", "fr")))
        for item in r.data:
            self.assertTrue(item["name_native"] and item["name_en"])
        # upsert, read back, update, delete with null
        r = self.client.patch("/api/v1/i18n/zh/",
                              {"overrides": {"menu.dashboard": "仪表盘", "app.title": "FlowDS"}},
                              format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["overrides"]["menu.dashboard"], "仪表盘")
        r = self.client.patch("/api/v1/i18n/zh/",
                              {"overrides": {"menu.dashboard": "控制台", "app.title": None}},
                              format="json")
        self.assertEqual(r.data["overrides"], {"menu.dashboard": "控制台"})
        r = self.client.get("/api/v1/i18n/zh/")
        self.assertEqual(r.data, {"language": "zh", "overrides": {"menu.dashboard": "控制台"}})
        self.assertEqual(self.client.get("/api/v1/i18n/fr/").data["overrides"], {})
        # invalid language / key / value
        self.assertEqual(self.client.get("/api/v1/i18n/de/").status_code, 400)
        self.assertEqual(self.client.patch("/api/v1/i18n/de/",
                                           {"overrides": {"a": "b"}}, format="json").status_code, 400)
        self.assertEqual(self.client.patch("/api/v1/i18n/fa/",
                                           {"overrides": {"bad key!": "x"}}, format="json").status_code, 400)
        self.assertEqual(self.client.patch("/api/v1/i18n/fa/",
                                           {"overrides": {"ok.key": "x" * 5001}}, format="json").status_code, 400)
        self.assertEqual(self.client.patch("/api/v1/i18n/fa/",
                                           {"overrides": ["nope"]}, format="json").status_code, 400)
        # any authenticated staff can read; write needs i18n.write
        staff = User.objects.create_user("plain2", password="password123")
        StaffProfile.objects.create(user=staff)
        c = APIClient(); c.force_authenticate(staff)
        self.assertEqual(c.get("/api/v1/i18n/languages/").status_code, 200)
        self.assertEqual(c.get("/api/v1/i18n/zh/").status_code, 200)
        self.assertEqual(c.patch("/api/v1/i18n/zh/", {"overrides": {"a": "b"}},
                                 format="json").status_code, 403)
        role = StaffRole.objects.create(name="translator", permissions=["i18n.write"])
        staff.profile.roles.add(role)
        self.assertEqual(c.patch("/api/v1/i18n/ja/", {"overrides": {"menu.dashboard": "ダッシュボード"}},
                                 format="json").status_code, 200)
        # settings default language accepts the 8, rejects others
        self.assertEqual(self.client.patch("/api/v1/settings/", {"language": "ko"},
                                           format="json").data["language"], "ko")
        self.assertEqual(self.client.patch("/api/v1/settings/", {"language": "de"},
                                           format="json").status_code, 400)

    def test_error_messages_follow_accept_language(self):
        from core.messages import MESSAGES
        anon = APIClient()
        details = {}
        for lang in ("fa", "en", "zh", "ar"):
            r = anon.post("/api/v1/auth/login/",
                          {"username": "admin", "password": "wrong-password"},
                          format="json", HTTP_ACCEPT_LANGUAGE=lang)
            self.assertEqual(r.status_code, 401)
            self.assertEqual(r.data["code"], "invalid_credentials")
            self.assertEqual(r.data["detail"], MESSAGES["invalid_credentials"][lang])
            details[lang] = r.data["detail"]
        self.assertEqual(len(set(details.values())), 4)  # truly localized
        # default (no header) is fa; unsupported falls back to fa; q-values honored
        r = anon.post("/api/v1/auth/login/", {"username": "admin", "password": "x"},
                      format="json")
        self.assertEqual(r.data["detail"], MESSAGES["invalid_credentials"]["fa"])
        r = anon.post("/api/v1/auth/login/", {"username": "admin", "password": "x"},
                      format="json", HTTP_ACCEPT_LANGUAGE="de-DE,de;q=0.9")
        self.assertEqual(r.data["detail"], MESSAGES["invalid_credentials"]["fa"])
        r = anon.post("/api/v1/auth/login/", {"username": "admin", "password": "x"},
                      format="json", HTTP_ACCEPT_LANGUAGE="fr-CA,fr;q=0.9,en;q=0.8")
        self.assertEqual(r.data["detail"], MESSAGES["invalid_credentials"]["fr"])
        # permission denied + not found via exception handler
        staff = User.objects.create_user("plain3", password="password123")
        StaffProfile.objects.create(user=staff)
        c = APIClient(); c.force_authenticate(staff)
        for lang in ("fa", "en", "zh", "ar"):
            r = c.get("/api/v1/settings/", HTTP_ACCEPT_LANGUAGE=lang)
            self.assertEqual((r.status_code, r.data["code"]), (403, "permission_denied"))
            self.assertEqual(r.data["detail"], MESSAGES["permission_denied"][lang])
            r = self.client.get("/api/v1/devices/999999/", HTTP_ACCEPT_LANGUAGE=lang)
            self.assertEqual((r.status_code, r.data["code"]), (404, "not_found"))
            self.assertEqual(r.data["detail"], MESSAGES["not_found"][lang])
        # delete-confirm mismatch, field message localized too
        for lang in ("en", "zh"):
            r = self.client.delete(f"/api/v1/devices/{self.device.id}/",
                                   {"confirm_name": "wrong"}, format="json",
                                   HTTP_ACCEPT_LANGUAGE=lang)
            self.assertEqual(r.data["code"], "delete_confirm_mismatch")
            self.assertEqual(r.data["detail"], MESSAGES["delete_confirm_mismatch"][lang])
            self.assertEqual(r.data["fields"]["confirm_name"],
                             [MESSAGES["delete_confirm_mismatch"][lang]])
        # shell forbidden via validate endpoint
        r = self.client.post(f"/api/v1/devices/{self.device.id}/shells/validate/",
                             {"body": "interface Port-channel2.1351\nreload"},
                             format="json", HTTP_ACCEPT_LANGUAGE="ja")
        self.assertFalse(r.data["ok"])
        self.assertEqual(r.data["code"], "shell_forbidden")
        self.assertEqual(r.data["errors"][0]["reason"], MESSAGES["shell_forbidden"]["ja"])
        # validation error (missing required field) localized
        r = self.client.post("/api/v1/customers/", {}, format="json",
                             HTTP_ACCEPT_LANGUAGE="ru")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.data["code"], "required")
        self.assertIn(MESSAGES["required"]["ru"], r.data["fields"]["customer_code"])

    @patch("core.views_main.nfsen.test_monitor")
    def test_monitor_field_error_localized(self, mock_test):
        from core.messages import MESSAGES
        mock_test.return_value = (False, {"api_key": ["unauthorized"]}, "unauthorized")
        r = self.client.post("/api/v1/monitors/",
                             {"device_name": "Cisco7606", "nfsen_ip": "10.0.0.2",
                              "api_key": "bad", "collect_interval_minutes": 5},
                             format="json", HTTP_ACCEPT_LANGUAGE="ko")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.data["code"], "monitor_connection_failed")
        self.assertEqual(r.data["detail"], MESSAGES["monitor_connection_failed"]["ko"])
        self.assertEqual(r.data["fields"]["api_key"],
                         [MESSAGES["monitor_field_invalid"]["ko"]])

    @patch("core.views_main.collect_monitor")
    def test_force_collect_endpoint(self, mock_collect):
        monitor = Monitor.objects.create(device_name="Cisco7606", nfsen_ip="10.0.0.2")
        mock_collect.return_value = {"services": 3, "updated": 2,
                                     "last_collected_at": "2026-12-19T17:00:00+03:30"}
        r = self.client.post(f"/api/v1/monitors/{monitor.id}/collect/", {}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.data["ok"])
        self.assertEqual(r.data["updated"], 2)
        mock_collect.assert_called_once()
        mock_collect.side_effect = RuntimeError("unauthorized (HTTP 401)")
        r = self.client.post(f"/api/v1/monitors/{monitor.id}/collect/", {}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("unauthorized", r.data["diagnostic"])

    def test_collect_interval_anchored_to_dispatch(self):
        from datetime import timedelta

        from django.conf import settings
        from django.utils import timezone

        from core import tasks

        # beat checks every second so dispatch lands on the exact due minute
        self.assertEqual(
            settings.CELERY_BEAT_SCHEDULE["collect-due-monitors"]["schedule"], 1.0)
        # every interval value the admin can set is honoured exactly:
        # due at precisely that many minutes, not one second before
        for minutes in (1, 3, 7, 15, 60):
            self.monitor.collect_interval_minutes = minutes
            self.monitor.last_collected_at = (
                timezone.now() - timedelta(minutes=minutes, seconds=-1))
            self.monitor.save()
            with patch.object(tasks.collect_monitor_task, "delay") as delay:
                self.assertEqual(tasks.collect_due_monitors()["due"], [])
            delay.assert_not_called()
            self.monitor.last_collected_at = timezone.now() - timedelta(minutes=minutes)
            self.monitor.save()
            with patch.object(tasks.collect_monitor_task, "delay") as delay:
                self.assertEqual(
                    tasks.collect_due_monitors()["due"], [self.monitor.id])
            delay.assert_called_once()
        self.monitor.collect_interval_minutes = 3
        self.monitor.last_collected_at = timezone.now() - timedelta(minutes=3)
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            result = tasks.collect_due_monitors()
            # claimed at dispatch: an immediate second tick enqueues nothing
            result2 = tasks.collect_due_monitors()
        self.assertEqual(result["due"], [self.monitor.id])
        self.assertEqual(result2["due"], [])
        delay.assert_called_once()
        claimed = delay.call_args[0][1]
        self.monitor.refresh_from_db()
        self.assertEqual(self.monitor.last_collected_at.isoformat(), claimed)
        # not due again until exactly one interval after the claim
        self.monitor.last_collected_at = timezone.now() - timedelta(minutes=2, seconds=59)
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            self.assertEqual(tasks.collect_due_monitors()["due"], [])
        delay.assert_not_called()
        # a long collection does not push the anchor to its finish time
        self.make_service()
        anchor = timezone.now() - timedelta(minutes=6)
        with patch("core.tasks.nfsen.collect_batch", return_value=[]):
            out = tasks.collect_monitor(self.monitor, claimed_at=anchor)
        self.assertEqual(out["last_collected_at"], anchor.isoformat())
        self.monitor.refresh_from_db()
        self.assertEqual(self.monitor.last_collected_at, anchor)

    def test_service_limited_automatically_at_100_percent(self):
        from core import tasks
        from core.models import Execution, TrafficAlert

        # 8 GiB cap, usage reaches exactly 100% on collection: the limit
        # shell runs and the service becomes limited with NO TrafficAlert
        # configured at all (that dependency was why it stayed active).
        gib = 1024 ** 3
        service = self.make_service(monthly_traffic_bytes=8 * gib, used_bytes=0)
        shell = Shell.objects.create(device=self.device, name="limit",
                                     body="interface %interface_name%\nshutdown")
        DeviceOperations.objects.create(device=self.device, limit_shell=shell)
        self.assertEqual(TrafficAlert.objects.count(), 0)
        item = {"interface": service.full_interface, "upload_bytes": 0,
                "download_bytes": 8 * gib, "total_bytes": 8 * gib}
        with patch("core.tasks.nfsen.collect_batch", return_value=[item]), \
                patch("core.common.sshutil.run_commands",
                      return_value=(True, "ok", "")) as run:
            out = tasks.collect_monitor(self.monitor)
        service.refresh_from_db()
        self.assertEqual(service.used_bytes, 8 * gib)
        self.assertEqual(service.status, "limited")
        self.assertEqual(out["limited"], 1)
        run.assert_called_once()
        self.assertTrue(Execution.objects.filter(operation="limit", status="success").exists())
        # next collection does not re-run the limit shell
        with patch("core.tasks.nfsen.collect_batch", return_value=[item]), \
                patch("core.common.sshutil.run_commands",
                      return_value=(True, "ok", "")) as run:
            tasks.collect_monitor(self.monitor)
        run.assert_not_called()
        service.refresh_from_db()
        self.assertEqual(service.status, "limited")

    def test_exhausted_active_service_limited_by_alert_evaluation(self):
        from core import tasks

        # Already at 100% and still active (the reported state): the
        # periodic evaluation limits it even with no alert configured.
        service = self.make_service(monthly_traffic_bytes=1000, used_bytes=1000)
        with patch("core.common.sshutil.run_commands", return_value=(True, "ok", "")):
            tasks.evaluate_alerts_now()
        service.refresh_from_db()
        self.assertEqual(service.status, "limited")
        # under the cap: untouched
        other = self.make_service(service_code="S2", interface_name="2.1350",
                                  monthly_traffic_bytes=1000, used_bytes=999)
        tasks.evaluate_alerts_now()
        other.refresh_from_db()
        self.assertEqual(other.status, "active")

    def test_collect_anchor_exact_no_drift_and_queues(self):
        from datetime import timedelta

        from django.conf import settings
        from django.utils import timezone

        from core import tasks

        # dispatch check never queues behind a long collection
        self.assertEqual(settings.CELERY_TASK_ROUTES[
            "core.tasks.collect_due_monitors"]["queue"], "scheduler")
        self.assertEqual(settings.CELERY_TASK_ROUTES[
            "core.tasks.collect_monitor_task"]["queue"], "collect")
        # tick lands 0.9s after the exact due time: anchor is the due time
        # itself, so the next cycle is due exactly one interval later
        self.monitor.collect_interval_minutes = 3
        last = timezone.now() - timedelta(minutes=3, seconds=0.9)
        self.monitor.last_collected_at = last
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            self.assertEqual(tasks.collect_due_monitors()["due"], [self.monitor.id])
        self.monitor.refresh_from_db()
        self.assertEqual(self.monitor.last_collected_at, last + timedelta(minutes=3))
        self.assertEqual(delay.call_args[0][1],
                         (last + timedelta(minutes=3)).isoformat())

    def test_customer_name_english_capitalised(self):
        from core.names import normalize_customer_name
        self.assertEqual(normalize_customer_name("رضا کریمی"), "Reza Karimi")
        self.assertEqual(normalize_customer_name("reza karimi"), "Reza Karimi")
        self.assertEqual(normalize_customer_name("REZA KARIMI"), "Reza Karimi")
        self.assertEqual(normalize_customer_name("فاطمه زهرا حسینی"), "Fatemeh Zahra Hosseini")
        self.assertEqual(normalize_customer_name("عرفان تقی‌پور"), "Erfan Taghipour")
        # saved through the API and directly on the model alike
        r = self.client.post("/api/v1/customers/",
                             {"customer_code": "C9", "full_name": "محمد محمدی"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["full_name"], "Mohammad Mohammadi")
        c = Customer.objects.create(customer_code="C10", full_name="مریم احمدی")
        self.assertEqual(c.full_name, "Maryam Ahmadi")
        # form preview endpoint, no save
        r = self.client.post("/api/v1/customers/preview-name/",
                             {"full_name": "علی رضایی"}, format="json")
        self.assertEqual(r.data["full_name"], "Ali Rezaei")
        self.assertFalse(Customer.objects.filter(full_name="Ali Rezaei").exists())
