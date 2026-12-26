import hashlib
from unittest.mock import patch

import pyotp
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from core.crypto import encrypt
from core.models import (ApiKey, ApiRole, CaptchaChallenge, Customer, Device, DeviceOperations, Execution,
                         LogEntry, Monitor, Service, Shell, StaffProfile, StaffRole,
                         SystemSettings, TrafficAlert, TrafficPurchase, TrafficSample)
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
        # Collect rounds check NfSen /health first; healthy by default,
        # individual gap tests override this patch.
        self.health_ok = patch(
            "core.nfsen.health",
            return_value=(200, {"ok": True, "gap": False,
                                "disk_used_percent": 10.0,
                                "disk_critical": False,
                                "newest_file_age_seconds": 30,
                                "nfcapd_running": True}))
        self.health_ok.start()
        self.addCleanup(self.health_ok.stop)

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

    def test_login_custom_captcha(self):
        from datetime import timedelta

        from django.utils import timezone

        settings = SystemSettings.load()
        settings.captcha_custom_enabled = True
        settings.save()
        c = APIClient()

        def challenge(answer):
            return CaptchaChallenge.objects.create(
                answer_hash=hashlib.sha256(answer.encode()).hexdigest(),
                expires_at=timezone.now() + timedelta(minutes=5))

        # Current frontend shape: captcha_id + captcha_answer (lowercase ok).
        ch = challenge("AB3K9")
        r = c.post("/api/v1/auth/login/",
                   {"username": "admin", "password": "password123",
                    "captcha_id": ch.id, "captcha_answer": "ab3k9"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        # Legacy frontend shape {id, code} with Persian digits also works.
        ch = challenge("AB349")
        r = c.post("/api/v1/auth/login/",
                   {"username": "admin", "password": "password123",
                    "captcha": {"id": ch.id, "code": "AB۳۴۹"}}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        # Wrong answer still rejected.
        ch = challenge("AB3K9")
        r = c.post("/api/v1/auth/login/",
                   {"username": "admin", "password": "password123",
                    "captcha_id": ch.id, "captcha_answer": "XXXXX"}, format="json")
        self.assertEqual(r.status_code, 400)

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
        self.assertEqual(lines[1], "ip address 192.168.1.1 255.255.255.0")
        self.assertEqual(lines[2], "ip address 192.168.2.1 255.255.255.0 secondary")
        self.assertEqual(lines[3], "description srv-1")
        # IOS has no CIDR form for ip address: the service CIDR must render
        # as address + dotted netmask (7606 example), never 172.16.1.29/30.
        service.ip_addresses = "172.16.1.29/30, 172.31.20.25/29"
        lines = render_shell("interface %interface_name%\nip address %ipaddress%",
                             service=service)
        self.assertEqual(lines[1:], ["ip address 172.16.1.29 255.255.255.252",
                                     "ip address 172.31.20.25 255.255.255.248 secondary"])
        # Bare IP (no prefix), subnet and broadcast addresses never reach
        # the device: rendering raises before any command is sent.
        for bad in ("172.16.1.29", "172.16.1.28/30", "172.16.1.31/30"):
            service.ip_addresses = bad
            with self.assertRaises(ValueError):
                render_shell("interface %interface_name%\nip address %ipaddress%",
                             service=service)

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
                                 "ip address 192.168.1.1 255.255.255.0",
                                 "ip address 192.168.2.1 255.255.255.0 secondary"])
        text = render_template("سلام %clientname%، سرور %servername% به %percentage% درصد رسید",
                               {"servername": "srv-1", "percentage": 80.0,
                                "clientname": "رضا کریمی"})
        self.assertEqual(text, "سلام رضا کریمی، سرور srv-1 به 80 درصد رسید")
        self.assertNotIn("%", text)
        # Bare %ipaddress% still gets the ip address command on every IP.
        bare = render_shell("interface %interface_name%\n%ipaddress%", service=service)
        self.assertEqual(bare[1:], ["ip address 192.168.1.1 255.255.255.0",
                                    "ip address 192.168.2.1 255.255.255.0 secondary"])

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

    def test_legacy_ssh_algorithms_appended_after_modern(self):
        # Old IOS (7606 on 15.5(3)S) offers only SHA1 kex + ssh-rsa;
        # paramiko 5 removed both. They must be offered again, but only
        # after every modern algorithm so new devices never downgrade.
        import paramiko
        transport = sshutil._DeviceTransport
        modern_kex = paramiko.Transport._preferred_kex
        self.assertEqual(transport._preferred_kex[:len(modern_kex)], modern_kex)
        self.assertEqual(transport._preferred_kex[len(modern_kex):], (
            "diffie-hellman-group14-sha1",
            "diffie-hellman-group-exchange-sha1",
            "diffie-hellman-group1-sha1"))
        self.assertEqual(transport._preferred_keys[-1], "ssh-rsa")
        self.assertIn("rsa-sha2-512", transport._preferred_keys[:-1])
        for name in transport._preferred_kex[len(modern_kex):]:
            self.assertIs(transport._kex_info[name].hash_algo, hashlib.sha1)
        self.assertEqual(sshutil._KexGroup14SHA1.P.bit_length(), 2048)
        self.assertEqual(sshutil._KexGroup1SHA1.P.bit_length(), 1024)
        # ssh-rsa host-key signature verifies; a tampered one does not.
        from paramiko.message import Message
        key = sshutil._LegacyRSAKey(
            key=sshutil._LegacyRSAKey.generate(2048).key)
        sig = key.sign_ssh_data(b"exchange-hash", "ssh-rsa")
        public = sshutil._LegacyRSAKey(msg=Message(key.asbytes()))
        self.assertTrue(public.verify_ssh_sig(
            b"exchange-hash", Message(sig.asbytes())))
        self.assertFalse(public.verify_ssh_sig(
            b"tampered-hash", Message(sig.asbytes())))
        # _connect really uses the legacy-capable transport.
        with patch("core.sshutil.paramiko.SSHClient") as client_cls:
            sshutil._connect(self.device)
        kwargs = client_cls.return_value.connect.call_args.kwargs
        self.assertIs(kwargs["transport_factory"], sshutil._DeviceTransport)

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

    def test_public_customer_exists(self):
        self.customer.company_name = "Acme"
        self.customer.save()
        raw = self._api_key(["customers.read"])
        c = APIClient()
        auth = {"HTTP_AUTHORIZATION": f"Bearer {raw}"}
        expected = {"exists": True, "customer": {
            "id": self.customer.id, "customer_code": "C1", "full_name": "Ali"}}
        # True by exact customer code, by upper-case email (stripped)
        # and by phone in Persian digits with spaces.
        for query in ({"customer_code": "C1"},
                      {"email": "  ALI@EXAMPLE.COM  "},
                      {"phone": "۰۹۱۲ ۰۰۰ ۰۰۰۰"},
                      {"phone": "٠٩١٢٠٠٠٠٠٠٠"}):
            r = c.get("/api/v1/customers/exists/", query, **auth)
            self.assertEqual(r.status_code, 200, (query, r.data))
            self.assertEqual(r.data, expected, query)
            for hidden in ("email", "phone", "company_name", "company"):
                self.assertNotIn(hidden, r.data["customer"])
            self.assertNotIn("ali@example.com", str(r.data))
            self.assertNotIn("09120000000", str(r.data))
            self.assertNotIn("Acme", str(r.data))
        # The stored side is normalized too: Persian digits + spaces in
        # the database match a plain Latin-digit query.
        self.customer.phone = "۰۹۱۲ ۰۰۰ ۰۰۰۰"
        self.customer.save()
        r = c.get("/api/v1/customers/exists/", {"phone": "0912 0000000"}, **auth)
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data, expected)
        # Absent customer: exists false, customer null, never 404.
        for query in ({"customer_code": "NOPE"}, {"email": "no@example.com"},
                      {"phone": "09999999999"}):
            r = c.get("/api/v1/customers/exists/", query, **auth)
            self.assertEqual(r.status_code, 200, (query, r.data))
            self.assertEqual(r.data, {"exists": False, "customer": None}, query)
        # Missing, empty and multiple lookups are all 400.
        for query in ({}, {"email": ""}, {"phone": "   "},
                      {"customer_code": "C1", "email": "ali@example.com"},
                      {"email": "ali@example.com", "phone": "09120000000"}):
            r = c.get("/api/v1/customers/exists/", query, **auth)
            self.assertEqual(r.status_code, 400, (query, r.data))
            self.assertEqual(r.data["code"], "customer_lookup_invalid", query)
        # No token is 401; a key without customers.read is 403.
        r = APIClient().get("/api/v1/customers/exists/", {"customer_code": "C1"})
        self.assertEqual(r.status_code, 401)
        role2 = ApiRole.objects.create(name="services-only",
                                       permissions=["services.read"])
        raw2 = "flowds_testtoken789"
        ApiKey.objects.create(name="key2", role=role2,
                              key_hash=hashlib.sha256(raw2.encode()).hexdigest(),
                              key_enc=encrypt(raw2))
        r = APIClient().get("/api/v1/customers/exists/", {"customer_code": "C1"},
                            HTTP_AUTHORIZATION=f"Bearer {raw2}")
        self.assertEqual(r.status_code, 403)
        # Staff JWT has no such method: clean 404, and the customers
        # list still works for the API key.
        from rest_framework_simplejwt.tokens import RefreshToken
        staff = str(RefreshToken.for_user(self.admin).access_token)
        r = APIClient().get("/api/v1/customers/exists/", {"customer_code": "C1"},
                            HTTP_AUTHORIZATION=f"Bearer {staff}")
        self.assertEqual(r.status_code, 404)
        r = c.get("/api/v1/customers/", **auth)
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["count"], 1)
        # Docs/Postman list the method (19 public methods in total).
        r = self.client.get("/api/v1/api-docs/")
        paths = [e["path"] for e in r.data["endpoints"]]
        self.assertEqual(len(paths), 20)
        self.assertTrue(any(p.startswith("/api/v1/customers/exists/")
                            for p in paths), paths)
        self.assertIn("customer_lookup_invalid", str(r.data["errors"]))
        r = self.client.get("/api/v1/api-docs/postman/")
        self.assertIn("/api/v1/customers/exists/", r.content.decode())


    def test_public_service_usage_and_charts(self):
        gib = 1024 ** 3
        service = self.make_service(monthly_traffic_bytes=10 * gib,
                                    extra_traffic_bytes=2 * gib,
                                    used_bytes=3 * gib, reset_mode="none")
        raw = self._api_key(["services.read", "charts.read"])
        auth = {"HTTP_AUTHORIZATION": f"Bearer {raw}"}
        c = APIClient()
        r = c.get("/api/v1/services/S1/usage/", **auth)
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["service_code"], "S1")
        self.assertEqual(r.data["status"], "active")
        self.assertEqual(r.data["traffic_calc"], "both")
        self.assertEqual(r.data["monthly_traffic_bytes"], 10 * gib)
        self.assertEqual(r.data["monthly_traffic_gb"], 10.0)
        self.assertEqual(r.data["extra_traffic_bytes"], 2 * gib)
        self.assertEqual(r.data["extra_traffic_gb"], 2.0)
        self.assertEqual(r.data["total_bytes"], 12 * gib)
        self.assertEqual(r.data["total_gb"], 12.0)
        self.assertEqual(r.data["used_bytes"], 3 * gib)
        self.assertEqual(r.data["used_gb"], 3.0)
        self.assertEqual(r.data["remaining_bytes"], 9 * gib)
        self.assertEqual(r.data["remaining_gb"], 9.0)
        self.assertEqual(r.data["percent_used"], 25.0)
        self.assertEqual(r.data["reset_mode"], "none")
        for f in ("monthly_display", "extra_display", "total_display",
                  "used_display", "remaining_display", "starts_at",
                  "ends_at", "period_start", "monitor_last_collected_at",
                  "updated_at"):
            self.assertIn(f, r.data)
        # Gates: no token 401, key without services.read 403, unknown 404.
        self.assertEqual(APIClient().get("/api/v1/services/S1/usage/").status_code, 401)
        role2 = ApiRole.objects.create(name="customers-only",
                                       permissions=["customers.read"])
        raw2 = "flowds_usagegate123"
        ApiKey.objects.create(name="key2", role=role2,
                              key_hash=hashlib.sha256(raw2.encode()).hexdigest(),
                              key_enc=encrypt(raw2))
        r = APIClient().get("/api/v1/services/S1/usage/",
                            HTTP_AUTHORIZATION=f"Bearer {raw2}")
        self.assertEqual(r.status_code, 403)
        r = c.get("/api/v1/services/NOPE/usage/", **auth)
        self.assertEqual(r.status_code, 404)
        # Deleted service still returns last usage (like detail lookup).
        service.status = "deleted"; service.save(update_fields=["status"])
        r = c.get("/api/v1/services/S1/usage/", **auth)
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["status"], "deleted")
        service.status = "active"; service.save(update_fields=["status"])
        # Charts per service: only that service, kinds and ranges.
        other = self.make_service(service_code="S2", server_name="srv-2",
                                  used_bytes=7 * gib)
        for kind in ("total", "daily", "monitor"):
            for rng in ("24h", "7d", "month", "30d"):
                r = c.get("/api/v1/charts/", {"service": "S1", "kind": kind,
                                              "range": rng}, **auth)
                self.assertEqual(r.status_code, 200, (kind, rng, r.data))
                self.assertIn("labels", r.data); self.assertIn("series", r.data)
        r = c.get("/api/v1/charts/", {"service": "S1", "kind": "total",
                                      "range": "30d"}, **auth)
        flat = [v for s in r.data["series"] for v in s["data"]]
        self.assertIn(3 * gib, flat)
        self.assertNotIn(10 * gib, flat)
        # Charts gate: without charts.read -> 403.
        r = APIClient().get("/api/v1/charts/", {"service": "S1"},
                            HTTP_AUTHORIZATION=f"Bearer {raw2}")
        self.assertEqual(r.status_code, 403)
        # Docs/Postman list usage (19 methods).
        r = self.client.get("/api/v1/api-docs/")
        paths = [e["path"] for e in r.data["endpoints"]]
        self.assertEqual(len(paths), 20)
        self.assertTrue(any("usage" in p for p in paths), paths)
        r = self.client.get("/api/v1/api-docs/postman/")
        self.assertIn("/api/v1/services/{service_code}/usage/", r.content.decode())

    def test_public_add_traffic_gb_and_bytes_both_sent(self):
        gib = 1024 ** 3
        service = self.make_service()
        raw = self._api_key(["services.add_traffic"])
        auth = {"HTTP_AUTHORIZATION": f"Bearer {raw}"}
        for payload in ({"gb": 1.5, "bytes": 1.5}, {"gb": 1, "bytes": "abc"}):
            r = APIClient().post(
                f"/api/v1/services/{service.service_code}/add-traffic/",
                payload, format="json", **auth)
            self.assertEqual(r.status_code, 201, r.data)
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, int(2.5 * gib))

    def test_charts_kind_monitor_groups_per_monitor(self):
        gib = 1024 ** 3
        self.make_service(used_bytes=3 * gib)
        monitor2 = Monitor.objects.create(device_name="Nexus9000v",
                                          nfsen_ip="10.0.0.3")
        self.make_service(service_code="S2", server_name="srv-2",
                          monitor=monitor2, used_bytes=5 * gib)
        raw = self._api_key(["charts.read"])
        auth = {"HTTP_AUTHORIZATION": f"Bearer {raw}"}
        r = APIClient().get("/api/v1/charts/", {"kind": "monitor",
                                                "range": "30d"}, **auth)
        self.assertEqual(r.status_code, 200, r.data)
        by_name = {s["name"]: s for s in r.data["series"]}
        self.assertEqual(set(by_name), {"Cisco7606", "Nexus9000v"})
        self.assertIn(3 * gib, by_name["Cisco7606"]["data"])
        self.assertIn(5 * gib, by_name["Nexus9000v"]["data"])
        # AND filter: customer + kind=monitor keeps both monitors of C1;
        # service filter narrows to that service's monitor only.
        r = APIClient().get("/api/v1/charts/",
                            {"kind": "monitor", "customer": "C1",
                             "range": "30d"}, **auth)
        self.assertEqual({s["name"] for s in r.data["series"]},
                         {"Cisco7606", "Nexus9000v"})
        r = APIClient().get("/api/v1/charts/",
                            {"kind": "monitor", "service": "S2",
                             "range": "30d"}, **auth)
        self.assertEqual([s["name"] for s in r.data["series"]],
                         ["Nexus9000v"])

    def test_public_add_traffic_purchase(self):
        service = self.make_service()
        raw = self._api_key(["services.add_traffic"])
        r = APIClient().post(f"/api/v1/services/{service.service_code}/add-traffic/",
                             {"bytes": 250}, format="json", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["source"], "api")
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, 250)

    def test_add_traffic_idempotency_key(self):
        service = self.make_service()
        other = self.make_service(service_code="S2", server_name="srv-2")
        raw = self._api_key(["services.add_traffic"])
        auth = {"HTTP_AUTHORIZATION": f"Bearer {raw}"}
        url = f"/api/v1/services/{service.service_code}/add-traffic/"
        payload = {"gb": 10, "idempotency_key": "whmcs-addon-1480"}
        r1 = APIClient().post(url, payload, format="json", **auth)
        self.assertEqual(r1.status_code, 201, r1.data)
        self.assertEqual(r1.data["idempotency_key"], "whmcs-addon-1480")
        # Timeout retry with the same key: same purchase, no second add.
        r2 = APIClient().post(url, payload, format="json", **auth)
        self.assertEqual(r2.status_code, 200, r2.data)
        self.assertEqual(r2.data["id"], r1.data["id"])
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, 10 * 1024 ** 3)
        self.assertEqual(TrafficPurchase.objects.count(), 1)
        # A different key is a genuinely new purchase.
        r3 = APIClient().post(url, {"gb": 10, "idempotency_key": "whmcs-addon-1481"},
                              format="json", **auth)
        self.assertEqual(r3.status_code, 201, r3.data)
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, 20 * 1024 ** 3)
        # Same key, different amount -> 409, nothing changes.
        r4 = APIClient().post(url, {"gb": 5, "idempotency_key": "whmcs-addon-1480"},
                              format="json", **auth)
        self.assertEqual(r4.status_code, 409, r4.data)
        self.assertEqual(r4.data["code"], "idempotency_conflict")
        # Same key, different service -> 409, nothing changes.
        r5 = APIClient().post(f"/api/v1/services/{other.service_code}/add-traffic/",
                              payload, format="json", **auth)
        self.assertEqual(r5.status_code, 409, r5.data)
        service.refresh_from_db(); other.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, 20 * 1024 ** 3)
        self.assertEqual(other.extra_traffic_bytes, 0)
        # Header key works and dedupes against itself.
        hdr = dict(auth, HTTP_IDEMPOTENCY_KEY="whmcs-addon-2000")
        r6 = APIClient().post(url, {"bytes": 100}, format="json", **hdr)
        r7 = APIClient().post(url, {"bytes": 100}, format="json", **hdr)
        self.assertEqual((r6.status_code, r7.status_code), (201, 200))
        self.assertEqual(r6.data["id"], r7.data["id"])
        # Body and header keys that differ -> 400.
        r8 = APIClient().post(url, {"bytes": 100, "idempotency_key": "other-key"},
                              format="json", **hdr)
        self.assertEqual(r8.status_code, 400, r8.data)
        self.assertEqual(r8.data["code"], "idempotency_key_invalid")
        # Invalid keys -> 400, nothing added.
        for bad in ("", "has space", "کلید", "x" * 129, 123):
            r = APIClient().post(url, {"bytes": 100, "idempotency_key": bad},
                                 format="json", **auth)
            self.assertEqual(r.status_code, 400, (bad, r.data))
            self.assertEqual(r.data["code"], "idempotency_key_invalid")
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, 20 * 1024 ** 3 + 100)
        # No key: legacy behaviour, every call adds.
        for _ in range(2):
            r = APIClient().post(url, {"bytes": 50}, format="json", **auth)
            self.assertEqual(r.status_code, 201, r.data)
            self.assertIsNone(r.data["idempotency_key"])
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, 20 * 1024 ** 3 + 200)
        # Staff endpoint honours the key too.
        staff_url = f"/api/v1/services/{service.id}/add-traffic/"
        r9 = self.client.post(staff_url, {"bytes": 70, "idempotency_key": "panel-1"},
                              format="json")
        r10 = self.client.post(staff_url, {"bytes": 70, "idempotency_key": "panel-1"},
                               format="json")
        self.assertEqual((r9.status_code, r10.status_code), (201, 200))
        self.assertEqual(r9.data["id"], r10.data["id"])
        service.refresh_from_db()
        self.assertEqual(service.extra_traffic_bytes, 20 * 1024 ** 3 + 270)

    def test_manual_reset_is_panel_only(self):
        # Manual reset has no web-service method: an API key gets 404 and
        # the docs/Postman payloads never list a reset-traffic endpoint.
        service = self.make_service()
        raw = self._api_key(["services.control"])
        r = APIClient().post(
            f"/api/v1/services/{service.service_code}/reset-traffic/", {},
            format="json", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 404)
        r = self.client.get("/api/v1/api-docs/")
        self.assertNotIn("reset-traffic", str(r.data))
        self.assertIn("lifecycle", r.data)
        r = self.client.get("/api/v1/api-docs/postman/")
        self.assertNotIn("reset-traffic", r.content.decode())

    def test_api_role_services_control_and_legacy_traffic_read(self):
        # services.control gates limit/block/unlimit/unblock/end, so the
        # panel role form must be able to grant it: role create/update
        # through the panel API accept it.
        r = self.client.post("/api/v1/api-roles/",
                             {"name": "control-role",
                              "permissions": ["services.control"]},
                             format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["permissions"], ["services.control"])
        r = self.client.patch(f"/api/v1/api-roles/{r.data['id']}/",
                              {"permissions": ["services.read",
                                               "services.control"]},
                              format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["permissions"],
                         ["services.read", "services.control"])
        # A key whose role holds services.control passes the control
        # gate (no shell configured -> skipped, status still limited).
        service = self.make_service()
        raw = self._api_key(["services.control"])
        r = APIClient().post(
            f"/api/v1/services/{service.service_code}/limit/", {},
            format="json", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["status"], "limited")
        # A key without services.control is refused on control methods.
        role2 = ApiRole.objects.create(name="read-only",
                                       permissions=["services.read"])
        raw2 = "flowds_testtoken-control-deny"
        ApiKey.objects.create(name="key-deny", role=role2,
                              key_hash=hashlib.sha256(raw2.encode()).hexdigest(),
                              key_enc=encrypt(raw2))
        for action in ("block", "unlimit", "unblock", "end"):
            r = APIClient().post(
                f"/api/v1/services/{service.service_code}/{action}/", {},
                format="json", HTTP_AUTHORIZATION=f"Bearer {raw2}")
            self.assertEqual(r.status_code, 403, (action, r.data))
        # traffic.read is legacy/unused (no method requires it, not
        # selectable for new roles) but backend validation keeps it, so
        # an existing role holding it still validates on update.
        legacy = ApiRole.objects.create(
            name="legacy", permissions=["traffic.read", "charts.read"])
        r = self.client.patch(f"/api/v1/api-roles/{legacy.id}/",
                              {"name": "legacy-renamed",
                               "permissions": ["traffic.read", "charts.read"]},
                              format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["permissions"],
                         ["traffic.read", "charts.read"])
        # Catalog and docs list exactly the same permission codes.
        from core.docs_data import PERMISSIONS as DOC_PERMISSIONS
        from core.permissions_catalog import API_PERMISSIONS
        self.assertEqual([c for c, _fa, _en in DOC_PERMISSIONS],
                         API_PERMISSIONS)

    @patch("core.common.sshutil.run_commands")
    def test_public_devices_and_monitors_list(self, mock_run):
        # API clients discover the numeric device/monitor ids that
        # create-service requires from these read-only lists.
        self.device.model = "CISCO7606"
        self.device.hostname = "Router1"
        self.device.os_version = "IOS 15.2(4)S7"
        self.device.save()
        self.monitor.nfsen_domain = "netflow.example.ir"
        self.monitor.collect_interval_minutes = 5
        self.monitor.last_test_ok = True
        self.monitor.save()
        raw = self._api_key(["services.read", "services.write"])
        c = APIClient()
        r = c.get("/api/v1/devices/", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["count"], 1)
        row = r.data["results"][0]
        self.assertEqual(row, {"id": self.device.id, "name": "core1",
                               "model": "CISCO7606", "hostname": "Router1",
                               "os_version": "IOS 15.2(4)S7"})
        for secret_field in ("ip", "ssh_port", "username", "password",
                             "has_password", "password_enc"):
            self.assertNotIn(secret_field, row)
        self.assertNotIn("10.0.0.1", str(r.data))
        r = c.get("/api/v1/monitors/", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["count"], 1)
        row = r.data["results"][0]
        self.assertEqual(row["id"], self.monitor.id)
        self.assertEqual(row["device_name"], "Cisco7606")
        self.assertEqual(row["collect_interval_minutes"], 5)
        self.assertEqual(row["last_test_ok"], True)
        for secret_field in ("nfsen_ip", "nfsen_domain", "api_key",
                             "has_api_key", "api_key_enc"):
            self.assertNotIn(secret_field, row)
        self.assertNotIn("10.0.0.2", str(r.data))
        self.assertNotIn("netflow.example.ir", str(r.data))
        # The listed ids are directly usable in create-service.
        mock_run.return_value = (True, "login\nexit\n", "")
        r = c.post("/api/v1/services/", {
            "service_code": "SDEV", "server_name": "srv-dev",
            "ip_addresses": "192.168.1.1/24", "interface_type": "vlan",
            "interface_name": "10", "bandwidth_mbps": 100,
            "monthly_traffic_bytes": 1000, "traffic_calc": "both",
            "device": self.device.id, "monitor": self.monitor.id},
            format="json", HTTP_AUTHORIZATION=f"Bearer {raw}")
        self.assertEqual(r.status_code, 201, r.data)
        # Read-only: an API key cannot create devices/monitors.
        for path in ("/api/v1/devices/", "/api/v1/monitors/"):
            r = c.post(path, {}, format="json",
                       HTTP_AUTHORIZATION=f"Bearer {raw}")
            self.assertEqual(r.status_code, 405, path)
        # No token and a key without services.read are rejected.
        for path in ("/api/v1/devices/", "/api/v1/monitors/"):
            r = APIClient().get(path)
            self.assertIn(r.status_code, (401, 403), path)
        role2 = ApiRole.objects.create(name="customers-only",
                                       permissions=["customers.read"])
        raw2 = "flowds_testtoken456"
        ApiKey.objects.create(name="key2", role=role2,
                              key_hash=hashlib.sha256(raw2.encode()).hexdigest(),
                              key_enc=encrypt(raw2))
        for path in ("/api/v1/devices/", "/api/v1/monitors/"):
            r = APIClient().get(path, HTTP_AUTHORIZATION=f"Bearer {raw2}")
            self.assertEqual(r.status_code, 403, path)
        # Staff panel list is untouched (full fields incl. ip).
        r = self.client.get("/api/v1/devices/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["results"][0]["ip"], "10.0.0.1")
        r = self.client.get("/api/v1/monitors/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["results"][0]["nfsen_ip"], "10.0.0.2")
        # Docs/Postman list both endpoints.
        r = self.client.get("/api/v1/api-docs/")
        paths = [e["path"] for e in r.data["endpoints"]]
        self.assertIn("/api/v1/devices/", paths)
        self.assertIn("/api/v1/monitors/", paths)
        r = self.client.get("/api/v1/api-docs/postman/")
        self.assertIn("/api/v1/devices/", r.content.decode())
        self.assertIn("/api/v1/monitors/", r.content.decode())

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

    # traffic units: binary B/MiB/GiB/TiB, 1024 GiB = 1 TiB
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
        self.assertIn(series["unit"], ("B", "MiB", "GiB", "TiB"))
        self.assertIn("display_data", series)
        r = self.client.get("/api/v1/reports/services/?format=txt&lang=en")
        text = r.content.decode("utf-8")
        self.assertIn("B/MiB/GiB/TiB", text)
        self.assertIn("2 GiB", text)
        self.assertIn("512 MiB", text)
        r = self.client.get("/api/v1/reports/services/?format=txt&lang=fa")
        text = r.content.decode("utf-8")
        self.assertIn("GiB", text)
        self.assertIn("مگابایت", text)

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
        # Below 1 GiB shows MiB, never a GiB fraction (Reza, 2026-12-20).
        under = round(0.828843 * gib)
        self.assertEqual(display(under), {"value": 848.74, "unit": "MiB"})
        self.assertEqual(format_traffic(under), "848.74 مگابایت")
        self.assertEqual(format_traffic(under, "en"), "848.74 MiB")
        self.assertEqual(display(gib), {"value": 1.0, "unit": "GiB"})
        # Below 1 MiB shows exact whole bytes, never KiB.
        self.assertEqual(display(500 * 1024), {"value": 512000, "unit": "B"})
        self.assertEqual(format_traffic(500 * 1024), "512000 بایت")
        self.assertEqual(format_traffic(1024 ** 2 - 1, "en"), "1048575 B")
        self.assertEqual(display(1024 ** 2), {"value": 1.0, "unit": "MiB"})
        service = self.make_service(monthly_traffic_bytes=3 * gib, used_bytes=gib)
        self.assertEqual(service.percent_used, 100.0 / 3)

    def test_charts_plot_collected_usage_without_date_lookup(self):
        # Regression: charts were empty on MySQL because __date lookups
        # compile to CONVERT_TZ (NULL without tz tables). Samples are
        # cumulative month totals; many collects must not multiply usage.
        gib = 1024 ** 3
        used = int(7.7 * gib)
        service = self.make_service(monthly_traffic_bytes=8 * gib, used_bytes=used)
        for _ in range(5):
            TrafficSample.objects.create(service=service, download_bytes=used,
                                         total_bytes=used)
        for kind in ("total", "daily", "monitor"):
            r = self.client.get(f"/api/v1/stats/charts/?kind={kind}&range=30d")
            self.assertEqual(r.status_code, 200, kind)
            data = r.data["series"][0]["data"]
            self.assertEqual(data[-1], used, kind)
            self.assertEqual(max(data), used, kind)
        r = self.client.get("/api/v1/dashboard/")
        self.assertEqual(r.data["charts"]["total"]["series"][0]["data"][-1], used)
        r = self.client.get("/api/v1/stats/cards/")
        self.assertEqual(r.data["top_daily"]["bytes"], used)
        # No samples at all: current used_bytes still plots on today.
        TrafficSample.objects.all().delete()
        r = self.client.get("/api/v1/stats/charts/?kind=total&range=30d")
        self.assertEqual(r.data["series"][0]["data"][-1], used)

    def test_charts_total_and_monitor_are_per_day_not_cumulative(self):
        # Reza 2026-12-21: total/monitor charts added previous days into
        # each day. Samples are cumulative month totals (100 yesterday,
        # 250 today); every kind must plot per-day points 100 then 150.
        from datetime import datetime, time, timedelta
        from django.utils import timezone
        service = self.make_service(used_bytes=250)
        tz = timezone.get_current_timezone()
        today = timezone.localdate()
        for day, total in ((today - timedelta(days=1), 100), (today, 250)):
            sample = TrafficSample.objects.create(
                service=service, download_bytes=total, total_bytes=total)
            TrafficSample.objects.filter(pk=sample.pk).update(
                sampled_at=timezone.make_aware(datetime.combine(day, time(12, 0)), tz))
        for kind in ("total", "daily", "monitor"):
            r = self.client.get(f"/api/v1/stats/charts/?kind={kind}&range=7d")
            self.assertEqual(r.status_code, 200, kind)
            data = r.data["series"][0]["data"]
            self.assertEqual(data[-2:], [100, 150], (kind, data))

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
        for minutes in (1, 2, 3, 5, 7, 10, 15, 60, 1440):
            self.monitor.collect_interval_minutes = minutes
            self.monitor.last_collect_attempt_at = None
            self.monitor.last_collected_at = (
                timezone.now() - timedelta(minutes=minutes, seconds=-1))
            self.monitor.save()
            with patch.object(tasks.collect_monitor_task, "delay") as delay:
                self.assertEqual(tasks.collect_due_monitors()["due"], [])
            delay.assert_not_called()
            self.monitor.last_collect_attempt_at = None
            self.monitor.last_collected_at = timezone.now() - timedelta(minutes=minutes)
            self.monitor.save()
            with patch.object(tasks.collect_monitor_task, "delay") as delay:
                self.assertEqual(
                    tasks.collect_due_monitors()["due"], [self.monitor.id])
            delay.assert_called_once()
        self.monitor.collect_interval_minutes = 3
        self.monitor.last_collect_attempt_at = None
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
        # claim lives on the attempt timestamp; the success anchor only
        # moves when a collect actually succeeds
        self.assertEqual(self.monitor.last_collect_attempt_at.isoformat(), claimed)
        # not due again until exactly one interval after the last success
        self.monitor.last_collect_attempt_at = None
        self.monitor.last_collected_at = timezone.now() - timedelta(minutes=2, seconds=59)
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            self.assertEqual(tasks.collect_due_monitors()["due"], [])
        delay.assert_not_called()
        # a long collection does not push the anchor to its finish time
        self.make_service()
        anchor = timezone.now() - timedelta(minutes=6)
        item = {"interface": "Port-channel2.1351", "upload_bytes": 10,
                "download_bytes": 20, "total_bytes": 30}
        with patch("core.tasks.nfsen.collect_batch", return_value=[item]):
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
        # the scheduler queue carries ONLY the 1-second dispatch tick:
        # alert evaluation / monthly reset (SSH/SMTP) starved that tick
        # when they shared its single thread, slipping every interval
        scheduler_tasks = [name for name, route
                           in settings.CELERY_TASK_ROUTES.items()
                           if route["queue"] == "scheduler"]
        self.assertEqual(scheduler_tasks, ["core.tasks.collect_due_monitors"])
        self.assertEqual(settings.CELERY_TASK_ROUTES[
            "core.tasks.evaluate_alerts"]["queue"], "alerts")
        self.assertEqual(settings.CELERY_TASK_ROUTES[
            "core.tasks.monthly_reset"]["queue"], "alerts")
        # prefetch 1: no worker reserves tasks it is not running, which
        # bypassed queue priority and let ticks expire unseen
        self.assertEqual(settings.CELERY_WORKER_PREFETCH_MULTIPLIER, 1)
        # every task is time-bounded so a hung SSH/SMTP/NfSen call can
        # never pin a worker thread (the dispatch tick above all)
        for task in (tasks.collect_due_monitors, tasks.collect_monitor_task,
                     tasks.evaluate_alerts, tasks.monthly_reset):
            self.assertIsNotNone(task.soft_time_limit, task.name)
            self.assertIsNotNone(task.time_limit, task.name)
            self.assertLess(task.soft_time_limit, task.time_limit, task.name)
        self.assertLessEqual(tasks.collect_due_monitors.time_limit, 15)
        self.assertGreater(settings.CELERY_TASK_SOFT_TIME_LIMIT, 0)
        self.assertLess(settings.CELERY_TASK_SOFT_TIME_LIMIT,
                        settings.CELERY_TASK_TIME_LIMIT)
        # SMTP is bounded too (a dead mail server hung alert rounds).
        # Read the project settings module: the test runner replaces
        # settings.MAILERS with the locmem backend, dropping OPTIONS.
        from config import settings as project_settings

        self.assertEqual(
            project_settings.MAILERS["default"]["OPTIONS"]["timeout"], 15)
        # priorities: dispatch tick outranks collections (0 = highest)
        self.assertEqual(settings.CELERY_TASK_ROUTES[
            "core.tasks.collect_due_monitors"]["priority"], 0)
        self.assertGreater(settings.CELERY_TASK_ROUTES[
            "core.tasks.collect_monitor_task"]["priority"], 0)
        self.assertEqual(
            settings.CELERY_BROKER_TRANSPORT_OPTIONS["queue_order_strategy"],
            "priority")
        # tick lands 0.9s after the exact due time: anchor is the due time
        # itself, so the next cycle is due exactly one interval later
        self.monitor.collect_interval_minutes = 3
        last = timezone.now() - timedelta(minutes=3, seconds=0.9)
        self.monitor.last_collected_at = last
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            self.assertEqual(tasks.collect_due_monitors()["due"], [self.monitor.id])
        self.monitor.refresh_from_db()
        self.assertEqual(self.monitor.last_collect_attempt_at,
                         last + timedelta(minutes=3))
        self.assertEqual(self.monitor.last_collected_at, last)
        self.assertEqual(delay.call_args[0][1],
                         (last + timedelta(minutes=3)).isoformat())

    def test_collect_dispatch_failure_rolls_back_claim(self):
        from datetime import timedelta

        from django.utils import timezone

        from core import tasks

        # Broker hiccup while dispatching: the claim is undone so the
        # next 1-second tick retries, instead of the monitor silently
        # losing a whole interval (whatever interval the admin set).
        self.monitor.collect_interval_minutes = 3
        last = timezone.now() - timedelta(minutes=3)
        self.monitor.last_collected_at = last
        self.monitor.save()
        with patch.object(tasks.collect_monitor_task, "delay",
                          side_effect=RuntimeError("broker down")):
            self.assertEqual(tasks.collect_due_monitors()["due"], [])
        self.monitor.refresh_from_db()
        self.assertEqual(self.monitor.last_collected_at, last)
        self.assertIsNone(self.monitor.last_collect_attempt_at)
        # next tick, broker back: dispatched at the exact due anchor
        with patch.object(tasks.collect_monitor_task, "delay") as delay:
            self.assertEqual(
                tasks.collect_due_monitors()["due"], [self.monitor.id])
        delay.assert_called_once_with(
            self.monitor.id, (last + timedelta(minutes=3)).isoformat())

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


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class AuditFixTests(TestCase):
    """Regression tests for the 2026-12-19 backend audit fixes."""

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
        # Collect rounds check NfSen /health first; healthy by default,
        # individual gap tests override this patch.
        self.health_ok = patch(
            "core.nfsen.health",
            return_value=(200, {"ok": True, "gap": False,
                                "disk_used_percent": 10.0,
                                "disk_critical": False,
                                "newest_file_age_seconds": 30,
                                "nfcapd_running": True}))
        self.health_ok.start()
        self.addCleanup(self.health_ok.stop)

    def make_service(self, **kw):
        defaults = dict(service_code="S1", server_name="srv-1",
                        ip_addresses="192.168.1.1/24", interface_type="Port-channel",
                        interface_name="2.1351", bandwidth_mbps=100,
                        monthly_traffic_bytes=1000, traffic_calc="both",
                        device=self.device, monitor=self.monitor, customer=self.customer)
        defaults.update(kw)
        return Service.objects.create(**defaults)

    def staff_client(self, permissions):
        role = StaffRole.objects.create(name="r-" + permissions[0], permissions=permissions)
        user = User.objects.create_user("staffx", password="password123")
        profile, _ = StaffProfile.objects.get_or_create(user=user)
        profile.roles.add(role)
        c = APIClient()
        c.force_authenticate(user)
        return c, user

    # 1) staff privilege escalation + last superuser
    def test_staff_cannot_escalate(self):
        c, user = self.staff_client(["staff.create", "staff.edit", "staff_roles.create",
                                     "staff_roles.edit", "staff.delete"])
        r = c.post("/api/v1/staff/", {"username": "evil", "password": "password123",
                                      "is_superuser": True}, format="json")
        self.assertEqual(r.status_code, 400, r.data)
        powerful = StaffRole.objects.create(name="powerful", permissions=["settings.edit"])
        r = c.patch(f"/api/v1/staff/{user.id}/", {"roles": [powerful.id]}, format="json")
        self.assertEqual(r.status_code, 400, r.data)
        r = c.post("/api/v1/staff-roles/", {"name": "all", "permissions": ["settings.edit"]},
                   format="json")
        self.assertEqual(r.status_code, 400, r.data)
        r = c.delete(f"/api/v1/staff/{self.admin.id}/",
                     {"confirm_username": "admin"}, format="json")
        self.assertEqual(r.status_code, 403, r.data)
        self.assertTrue(User.objects.filter(pk=self.admin.pk).exists())

    def test_last_superuser_protected(self):
        r = self.client.delete(f"/api/v1/staff/{self.admin.id}/",
                               {"confirm_username": "admin"}, format="json")
        self.assertEqual(r.status_code, 409, r.data)
        r = self.client.patch(f"/api/v1/staff/{self.admin.id}/",
                              {"is_superuser": False}, format="json")
        self.assertEqual(r.status_code, 400, r.data)
        r = self.client.patch(f"/api/v1/staff/{self.admin.id}/",
                              {"is_active": False}, format="json")
        self.assertEqual(r.status_code, 400, r.data)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_superuser and self.admin.is_active)

    # 2) Cisco command injection via service IPs / shell variables
    def test_service_ip_injection_rejected(self):
        for bad in ("192.168.1.1/24\nreload", "192.168.1.1; reload", "999.1.1.1",
                    "192.168.1.1/33", "reload"):
            r = self.client.post("/api/v1/services/", {
                "service_code": "Sx", "server_name": "srv-x", "ip_addresses": bad,
                "interface_type": "Port-channel", "interface_name": "2.1",
                "bandwidth_mbps": 100, "monthly_traffic_bytes": 1000,
                "device": self.device.id, "monitor": self.monitor.id}, format="json")
            self.assertEqual(r.status_code, 400, (bad, r.data))
            self.assertIn("ip_addresses", r.data["fields"])
        r = self.client.post("/api/v1/services/", {
            "service_code": "Sip", "server_name": "srv-ip",
            "ip_addresses": "172.16.1.41/30\n89.33.129.193/29, 172.16.1.49/30",
            "interface_type": "Port-channel", "interface_name": "2.1",
            "bandwidth_mbps": 100, "monthly_traffic_bytes": 1000,
            "device": self.device.id, "monitor": self.monitor.id}, format="json")
        self.assertIn(r.status_code, (200, 201), r.data)
        service = self.make_service()
        service.server_name = "srv\nreload"
        lines = render_shell("interface %interface_name%\ndescription %description%",
                             service=service)
        self.assertEqual(len(lines), 2)
        self.assertNotIn("reload", [ln.strip() for ln in lines])

    # 3) terminal `do reload` bypass
    def test_terminal_do_reload_blocked(self):
        from core.shellrules import terminal_blocked
        for bad in ("do reload", "do rel", "do  reload in 5", "show ver; do reload",
                    "reload", "rel"):
            self.assertTrue(terminal_blocked(bad), bad)
        for good in ("show version", "show running-config | include reload",
                     "do show version"):
            self.assertFalse(terminal_blocked(good), good)
        r = self.client.post(f"/api/v1/devices/{self.device.id}/terminal/",
                             {"command": "do reload"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertTrue(r.data["blocked"])

    # 4) Google login: empty / unverified email
    def test_google_empty_or_unverified_email_rejected(self):
        import io
        import json as jsonlib
        settings = SystemSettings.load()
        settings.google_login_enabled = True
        settings.google_client_id = "client-1"
        settings.save()
        profile, _ = StaffProfile.objects.get_or_create(user=self.admin)
        profile.google_email = ""
        profile.save()

        def fake_urlopen(payload):
            class Resp(io.BytesIO):
                def __enter__(self):
                    return self

                def __exit__(self, *a):
                    return False
            return lambda *a, **k: Resp(jsonlib.dumps(payload).encode())

        base = {"aud": "client-1", "iss": "https://accounts.google.com"}
        for payload in ({**base, "email": "", "email_verified": "true"},
                        {**base, "email": "a@example.com", "email_verified": "false"},
                        {**base, "email": "a@example.com"}):
            with patch("core.views_auth.urllib.request.urlopen", fake_urlopen(payload)):
                r = APIClient().post("/api/v1/auth/login/google/",
                                     {"credential": "x"}, format="json")
            self.assertEqual(r.status_code, 401, payload)
        with patch("core.views_auth.urllib.request.urlopen",
                   fake_urlopen({**base, "email": "a@example.com",
                                 "email_verified": "true"})):
            r = APIClient().post("/api/v1/auth/login/google/",
                                 {"credential": "x"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)

    # 5) TOTP secret replacement requires proof; pending until enable
    def test_totp_replace_requires_current_code(self):
        secret = pyotp.random_base32()
        profile, _ = StaffProfile.objects.get_or_create(user=self.admin)
        profile.totp_secret_enc = encrypt(secret)
        profile.totp_enabled = True
        profile.save()
        r = self.client.post("/api/v1/auth/me/2fa/setup/", {}, format="json")
        self.assertEqual(r.status_code, 400, r.data)
        profile.refresh_from_db()
        from core.crypto import decrypt
        self.assertEqual(decrypt(profile.totp_secret_enc), secret)
        r = self.client.post("/api/v1/auth/me/2fa/setup/",
                             {"current_code": pyotp.TOTP(secret).now()}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        new_secret = r.data["secret"]
        profile.refresh_from_db()
        self.assertEqual(decrypt(profile.totp_secret_enc), secret)  # still pending
        r = self.client.post("/api/v1/auth/me/2fa/enable/",
                             {"code": pyotp.TOTP(new_secret).now()}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        profile.refresh_from_db()
        self.assertEqual(decrypt(profile.totp_secret_enc), new_secret)
        self.assertTrue(profile.totp_enabled)

    # 6) OTP / 2FA attempt caps
    def test_otp_attempt_cap(self):
        from core.common import check_otp, make_otp
        code = make_otp("0912", "phone_login")
        for _ in range(5):
            self.assertFalse(check_otp("0912", "phone_login", "000000"
                                       if code != "000000" else "111111"))
        self.assertFalse(check_otp("0912", "phone_login", code))  # burned

    def test_2fa_challenge_attempt_cap(self):
        secret = pyotp.random_base32()
        profile, _ = StaffProfile.objects.get_or_create(user=self.admin)
        profile.totp_secret_enc = encrypt(secret)
        profile.totp_enabled = True
        profile.save()
        c = APIClient()
        r = c.post("/api/v1/auth/login/", {"username": "admin",
                                           "password": "password123"}, format="json")
        challenge = r.data["challenge"]
        good = pyotp.TOTP(secret).now()
        bad = "000000" if good != "000000" else "111111"
        for _ in range(5):
            r = c.post("/api/v1/auth/login/2fa/",
                       {"challenge": challenge, "code": bad}, format="json")
            self.assertEqual(r.status_code, 401)
        r = c.post("/api/v1/auth/login/2fa/",
                   {"challenge": challenge, "code": good}, format="json")
        self.assertEqual(r.status_code, 400)  # challenge burned

    # 7) service status follows shell result only
    def test_status_unchanged_when_shell_fails(self):
        from core.common import control_service, restore_service
        shell = Shell.objects.create(device=self.device, name="limit",
                                     body="interface %interface_name%\nshutdown")
        unlimit = Shell.objects.create(device=self.device, name="unlimit",
                                       body="interface %interface_name%\nno shutdown")
        DeviceOperations.objects.create(device=self.device, limit_shell=shell,
                                        unlimit_shell=unlimit)
        service = self.make_service()
        with patch("core.common.sshutil.run_commands",
                   return_value=(False, "err", "device error")):
            execution = control_service(service, "limit")
        self.assertEqual(execution.status, "failed")
        service.refresh_from_db()
        self.assertEqual(service.status, "active")
        service.status = "limited"
        service.save(update_fields=["status"])
        with patch("core.common.sshutil.run_commands",
                   return_value=(False, "err", "device error")):
            restore_service(service)
        service.refresh_from_db()
        self.assertEqual(service.status, "limited")
        with patch("core.common.sshutil.run_commands", return_value=(True, "ok", "")):
            restore_service(service)
        service.refresh_from_db()
        self.assertEqual(service.status, "active")

    def test_alert_shell_failure_retries(self):
        from core import tasks
        from core.models import AlertFiring
        shell = Shell.objects.create(device=self.device, name="limit",
                                     body="interface %interface_name%\nshutdown")
        DeviceOperations.objects.create(device=self.device, limit_shell=shell)
        service = self.make_service(monthly_traffic_bytes=1000, used_bytes=600)
        TrafficAlert.objects.create(percent=50, action="limit", device_operation=True)
        with patch("core.common.sshutil.run_commands",
                   return_value=(False, "err", "device error")):
            tasks.evaluate_alerts_now()
        service.refresh_from_db()
        self.assertEqual(service.status, "active")
        self.assertEqual(AlertFiring.objects.count(), 0)  # will retry
        with patch("core.common.sshutil.run_commands", return_value=(True, "ok", "")):
            tasks.evaluate_alerts_now()
        service.refresh_from_db()
        self.assertEqual(service.status, "limited")

    # 8) monitor edit re-tests connection; interval validated
    @patch("core.views_main.nfsen.test_monitor")
    def test_monitor_update_tests_connection(self, mock_test):
        mock_test.return_value = (False, {"nfsen_ip": ["bad"]}, "bad")
        r = self.client.patch(f"/api/v1/monitors/{self.monitor.id}/",
                              {"nfsen_ip": "10.9.9.9"}, format="json")
        self.assertEqual(r.status_code, 400, r.data)
        self.monitor.refresh_from_db()
        self.assertEqual(self.monitor.nfsen_ip, "10.0.0.2")  # nothing saved
        r = self.client.patch(f"/api/v1/monitors/{self.monitor.id}/",
                              {"collect_interval_minutes": 0}, format="json")
        self.assertEqual(r.status_code, 400, r.data)
        mock_test.reset_mock()
        r = self.client.patch(f"/api/v1/monitors/{self.monitor.id}/",
                              {"collect_interval_minutes": 7}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        mock_test.assert_not_called()  # interval-only edit needs no test
        self.monitor.refresh_from_db()
        self.assertEqual(self.monitor.collect_interval_minutes, 7)

    # 9) service status read-only; monthly traffic non-negative
    def test_service_status_read_only_and_monthly_non_negative(self):
        service = self.make_service()
        r = self.client.patch(f"/api/v1/services/{service.id}/",
                              {"status": "blocked"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["status"], "active")
        service.refresh_from_db()
        self.assertEqual(service.status, "active")
        r = self.client.patch(f"/api/v1/services/{service.id}/",
                              {"monthly_traffic_bytes": -5}, format="json")
        self.assertEqual(r.status_code, 400, r.data)

    # 10) deleting a device/monitor with services -> 409, not 500
    def test_delete_dependent_device_monitor_409(self):
        self.make_service()
        r = self.client.delete(f"/api/v1/devices/{self.device.id}/",
                               {"confirm_name": "core1"}, format="json")
        self.assertEqual(r.status_code, 409, r.data)
        r = self.client.delete(f"/api/v1/monitors/{self.monitor.id}/",
                               {"confirm_name": "Cisco7606"}, format="json")
        self.assertEqual(r.status_code, 409, r.data)

    # 11) Execution.error is persisted
    def test_execution_error_persisted(self):
        from core.common import run_shell_execution
        shell = Shell.objects.create(device=self.device, name="limit",
                                     body="interface %interface_name%\nshutdown")
        service = self.make_service()
        with patch("core.common.sshutil.run_commands",
                   return_value=(False, "some log\n", "Cannot apply policy")):
            execution = run_shell_execution(self.device, shell, "limit", service=service)
        execution.refresh_from_db()
        self.assertEqual(execution.error, "Cannot apply policy")
        self.assertEqual(Execution.objects.get(pk=execution.pk).error,
                         "Cannot apply policy")

    # 12) stats follow traffic_calc
    def test_stats_follow_traffic_calc(self):
        service = self.make_service(traffic_calc="download", used_bytes=40)
        TrafficSample.objects.create(service=service, upload_bytes=100,
                                     download_bytes=40, total_bytes=140)
        r = self.client.get("/api/v1/stats/charts/?kind=daily&range=7d")
        self.assertEqual(r.data["series"][0]["data"][-1], 40)
        r = self.client.get("/api/v1/stats/cards/")
        self.assertEqual(r.data["top_daily"]["bytes"], 40)

    # __date regression: date filters use aware bounds (MySQL-safe)
    def test_date_filters_use_local_day_bounds(self):
        from datetime import datetime
        from django.utils import timezone
        tz = timezone.get_current_timezone()
        # 00:30 Tehran on Jan 15 is still Jan 14 in UTC: a __date filter
        # (CONVERT_TZ on MySQL) would miss/misplace it.
        moment = timezone.make_aware(datetime(2026, 1, 15, 0, 30), tz)
        entry = LogEntry.objects.create(kind="admin", actor="admin", action="x")
        LogEntry.objects.filter(pk=entry.pk).update(created_at=moment)
        Customer.objects.filter(pk=self.customer.pk).update(created_at=moment)
        service = self.make_service()
        purchase = TrafficPurchase.objects.create(service=service, bytes=10)
        TrafficPurchase.objects.filter(pk=purchase.pk).update(created_at=moment)

        r = self.client.get("/api/v1/logs/admin/?date_from=2026-01-15&date_to=2026-01-15")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(len(r.data["results"]), 1)
        r = self.client.get("/api/v1/logs/admin/?date_from=2026-01-14&date_to=2026-01-14")
        self.assertEqual(len(r.data["results"]), 0)
        r = self.client.get("/api/v1/logs/admin/?date_from=not-a-date")
        self.assertEqual(r.status_code, 400, r.data)

        r = self.client.get("/api/v1/reports/customers/?format=txt&lang=en"
                            "&date_from=2026-01-15&date_to=2026-01-15")
        self.assertEqual(r.status_code, 200)
        self.assertIn(b"C1", r.content)
        r = self.client.get("/api/v1/reports/customers/?format=txt&lang=en"
                            "&date_from=2026-01-16&date_to=2026-01-16")
        self.assertNotIn(b"C1", r.content)
        r = self.client.get("/api/v1/reports/services/?format=txt&lang=en"
                            "&date_from=2026-01-15&date_to=2026-01-15")
        self.assertEqual(r.status_code, 200)

        r = self.client.get("/api/v1/traffic-purchases/"
                            "?date_from=2026-01-15&date_to=2026-01-15")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(len(r.data["results"]), 1)
        r = self.client.get("/api/v1/traffic-purchases/?date_from=bogus")
        self.assertEqual(r.status_code, 400, r.data)

    def test_worker_units_and_installer_live_verification(self):
        from pathlib import Path

        root = Path(__file__).resolve().parents[2]
        # One worker per queue, prefetch 1, distinct Celery hostnames:
        # scheduler = dispatch tick only, alerts = SSH/SMTP work.
        units = {
            "flowds-celery": ("-Q collect", "--hostname=collect@%%h"),
            "flowds-scheduler": ("-Q scheduler", "--hostname=scheduler@%%h"),
            "flowds-alerts": ("-Q alerts", "--hostname=alerts@%%h"),
        }
        for unit, needles in units.items():
            text = (root / "deploy" / "systemd" / f"{unit}.service").read_text()
            for needle in (*needles, "--prefetch-multiplier=1"):
                self.assertIn(needle, text, unit)
        installer = (root / "installation" / "install.sh").read_text()
        # The alerts worker is installed/enabled/restarted like the rest,
        # and verification waits, pings every worker live, then requires
        # the same PIDs still active (crash-loop cannot pass).
        for needle in ("flowds-alerts flowds-celery-beat",
                       "inspect ping --timeout=5",
                       "MISSING_WORKERS",
                       "SERVICE_PIDS",
                       "crash-looping"):
            self.assertIn(needle, installer)
        # Microsoft NTP is the first/preferred source, before any pool.
        self.assertLess(installer.index("time.windows.com"),
                        installer.index("pool.ntp.org"))


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class TimezoneTests(TestCase):
    """One Tehran clock: app, Celery, API offsets, installer, services."""

    def test_app_and_celery_zone_is_tehran(self):
        import os
        import time as time_mod

        from django.conf import settings
        from django.utils import timezone

        self.assertEqual(settings.TIME_ZONE, "Asia/Tehran")
        self.assertEqual(settings.CELERY_TIMEZONE, "Asia/Tehran")
        self.assertTrue(settings.USE_TZ)
        self.assertEqual(os.environ.get("TZ"), "Asia/Tehran")
        self.assertEqual(time_mod.timezone, -12600)  # UTC+03:30
        self.assertEqual(str(timezone.get_current_timezone()), "Asia/Tehran")
        # Tehran is UTC+03:30 (no DST since 2022).
        offset = timezone.localtime(timezone.now()).utcoffset()
        self.assertEqual(offset.total_seconds(), 3.5 * 3600)

    def test_health_reports_tehran_server_time(self):
        r = self.client.get("/health/")
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertEqual(body["timezone"], "Asia/Tehran")
        self.assertTrue(body["server_time"].endswith("+03:30"), body["server_time"])

    def test_api_timestamps_carry_tehran_offset(self):
        from datetime import datetime

        from django.utils import timezone

        admin = User.objects.create_superuser("tzadmin", "tz@example.com", "password123")
        client = APIClient()
        client.force_authenticate(admin)
        moment = timezone.make_aware(
            datetime(2026, 12, 19, 18, 55), timezone.get_current_timezone())
        entry = LogEntry.objects.create(kind="admin", actor="tzadmin", action="x")
        LogEntry.objects.filter(pk=entry.pk).update(created_at=moment)
        r = client.get("/api/v1/logs/admin/")
        self.assertEqual(r.status_code, 200, r.data)
        created = r.data["results"][0]["created_at"]
        self.assertTrue(created.startswith("2026-12-19T18:55"), created)
        self.assertTrue(created.endswith("+03:30"), created)

    def test_installer_sets_zone_and_ntp_on_install_and_repair(self):
        from pathlib import Path

        root = Path(__file__).resolve().parents[2]
        installer = (root / "installation" / "install.sh").read_text()
        # Server zone + NTP sync, called unconditionally (install+repair).
        for needle in ('FLOWDS_TZ="Asia/Tehran"', "timedatectl set-timezone",
                       "timedatectl set-ntp true", "chronyc makestep",
                       "NTPSynchronized", "sync_server_clock\n",
                       "server time.windows.com iburst prefer",
                       "host_managed_clock", "https_clock_offset",
                       "FLOWDS_TIME_ZONE=${FLOWDS_TZ}", "TZ=${FLOWDS_TZ}",
                       "SET GLOBAL time_zone", "default-time-zone"):
            self.assertIn(needle, installer)
        for unit in ("flowds-web", "flowds-celery", "flowds-scheduler",
                     "flowds-alerts", "flowds-celery-beat"):
            text = (root / "deploy" / "systemd" / f"{unit}.service").read_text()
            self.assertIn("Environment=TZ=Asia/Tehran", text, unit)


class TrafficAmountParsingTests(TestCase):
    def test_decimal_bytes_rejected_not_truncated(self):
        from core.units import parse_traffic_amount
        self.assertEqual(parse_traffic_amount({"bytes": 1.5}), (0, "bytes"))
        self.assertEqual(parse_traffic_amount({"bytes": "1.5"}), (0, "bytes"))
        self.assertEqual(parse_traffic_amount({"bytes": True}), (0, "bytes"))

    def test_integer_bytes_and_decimal_gb_accepted(self):
        from core.units import GIB, parse_traffic_amount
        self.assertEqual(parse_traffic_amount({"bytes": 100}), (100, None))
        self.assertEqual(parse_traffic_amount({"gb": 1.5}),
                         (int(1.5 * GIB), None))

    def test_gb_wins_and_bytes_never_validated(self):
        from core.units import GIB, parse_traffic_amount
        # Both sent: gb wins, bytes ignored entirely and never validated,
        # even when bytes is decimal or otherwise invalid.
        self.assertEqual(parse_traffic_amount({"gb": 1.5, "bytes": 1.5}),
                         (int(1.5 * GIB), None))
        self.assertEqual(parse_traffic_amount({"gb": 2, "bytes": "abc"}),
                         (2 * GIB, None))

    def test_decimal_monthly_traffic_bytes_rejected(self):
        from core.serializers import ServiceSerializer
        s = ServiceSerializer(data={"monthly_traffic_bytes": 1.5}, partial=True)
        self.assertFalse(s.is_valid())
        self.assertIn("monthly_traffic_bytes", s.errors)
