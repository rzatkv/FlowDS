import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from core.crypto import encrypt
from core.emailing import send_email
from core.models import LogEntry, SystemSettings
from core.sms import send_sms

User = get_user_model()


class FakeResponse:
    def __init__(self, body, status=200):
        self._body = body if isinstance(body, bytes) else body.encode()
        self.status = status

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class SendLogTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("admin", "a@example.com", "password123")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def configure_email(self):
        settings = SystemSettings.load()
        settings.email_host = "mail.example.com"
        settings.email_from_address = "noreply@example.com"
        settings.save()

    def test_email_success_logged(self):
        self.configure_email()
        with patch("core.emailing.EmailMessage") as msg, \
                patch("core.emailing.SmtpEmailBackend"):
            self.assertTrue(send_email("Hi", "body", ["x@example.com"], source="test"))
        row = LogEntry.objects.get(kind="email")
        self.assertEqual(row.action, "email_sent")
        self.assertEqual(row.actor, "x@example.com")
        self.assertIn("source=test", row.detail)
        self.assertIn("subject=Hi", row.detail)
        self.assertNotIn("body", row.detail)

    def test_email_failure_logged_and_otp_never_stored(self):
        self.configure_email()
        with patch("core.emailing.EmailMessage") as msg, \
                patch("core.emailing.SmtpEmailBackend"):
            msg.return_value.send.side_effect = OSError("smtp down")
            self.assertFalse(send_email("بازیابی رمز عبور FlowDS",
                                        "کد بازیابی رمز عبور شما: 123456",
                                        ["x@example.com"], source="password_recovery"))
        row = LogEntry.objects.get(kind="email")
        self.assertEqual(row.action, "email_failed")
        self.assertIn("smtp down", row.detail)
        self.assertNotIn("123456", row.detail + row.action + row.actor)

    def test_sms_melipayamak_success_and_provider_error_logged(self):
        settings = SystemSettings.load()
        settings.sms_provider = "melipayamak"
        settings.sms_username = "user"
        settings.sms_password_enc = encrypt("s3cret")
        settings.sms_sender = "5000"
        settings.save()
        with patch("core.sms.urllib.request.urlopen",
                   return_value=FakeResponse(json.dumps({"Value": "98765"}))):
            self.assertTrue(send_sms("09120000000", "کد ورود FlowDS: 654321",
                                     source="phone_login"))
        with patch("core.sms.urllib.request.urlopen",
                   return_value=FakeResponse(json.dumps({"Value": "-109"}))):
            self.assertFalse(send_sms("09120000000", "کد ورود FlowDS: 654321",
                                      source="phone_login"))
        rows = list(LogEntry.objects.filter(kind="sms").order_by("id"))
        self.assertEqual([r.action for r in rows], ["sms_sent", "sms_failed"])
        self.assertIn("provider=melipayamak", rows[0].detail)
        self.assertIn("result=98765", rows[0].detail)
        self.assertIn("result=-109", rows[1].detail)
        for row in rows:
            self.assertNotIn("654321", row.detail)
            self.assertNotIn("s3cret", row.detail)

    def test_sms_ippanel_failure_and_not_configured_logged(self):
        settings = SystemSettings.load()
        settings.sms_provider = "ippanel"
        settings.sms_api_key_enc = encrypt("key123")
        settings.save()
        with patch("core.sms.urllib.request.urlopen",
                   side_effect=OSError("timeout")):
            self.assertFalse(send_sms("09120000000", "hi", source="traffic_alert"))
        row = LogEntry.objects.get(kind="sms")
        self.assertEqual(row.action, "sms_failed")
        self.assertIn("provider=ippanel", row.detail)
        self.assertIn("timeout", row.detail)
        self.assertNotIn("key123", row.detail)

        settings.sms_api_key_enc = ""
        settings.save()
        self.assertFalse(send_sms("09120000000", "hi"))
        self.assertEqual(LogEntry.objects.filter(kind="sms").count(), 2)

    def test_log_write_failure_never_breaks_send(self):
        self.configure_email()
        with patch("core.emailing.EmailMessage"), \
                patch("core.emailing.SmtpEmailBackend"), \
                patch("core.sendlog.LogEntry.objects.create",
                      side_effect=RuntimeError("db down")):
            self.assertTrue(send_email("Hi", "body", ["x@example.com"]))

    def test_logs_endpoints_return_email_and_sms_rows(self):
        LogEntry.objects.create(kind="email", actor="x@example.com",
                                action="email_sent", detail="source=test subject=Hi")
        LogEntry.objects.create(kind="sms", actor="09120000000",
                                action="sms_failed",
                                detail="source=phone_login provider=melipayamak result=-109")
        r = self.client.get("/api/v1/logs/email/")
        self.assertEqual(r.status_code, 200, r.content)
        row = r.data["results"][0]
        self.assertEqual(row["recipient"], "x@example.com")
        self.assertEqual(row["result"], "success")
        r = self.client.get("/api/v1/logs/sms/")
        self.assertEqual(r.status_code, 200, r.content)
        row = r.data["results"][0]
        self.assertEqual(row["recipient"], "09120000000")
        self.assertEqual(row["result"], "failure")
        # Other histories unchanged: no recipient/result columns there.
        LogEntry.objects.create(kind="system", actor="system", action="boot")
        r = self.client.get("/api/v1/logs/system/")
        self.assertNotIn("recipient", r.data["results"][0])


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class AlertDedupeTests(TestCase):
    def setUp(self):
        cache.clear()
        from core.models import (Customer, Device, EmailTemplate, Monitor,
                                 Service, TrafficAlert)
        device = Device.objects.create(name="core1", ip="10.0.0.1", username="u",
                                       password_enc=encrypt("secret"))
        monitor = Monitor.objects.create(device_name="Cisco7606", nfsen_ip="10.0.0.2",
                                         api_key_enc=encrypt("k"))
        customer = Customer.objects.create(customer_code="C1", full_name="Ali",
                                           email="ali@example.com", phone="09120000000")
        self.service = Service.objects.create(
            service_code="S1", server_name="srv-1", interface_type="Port-channel",
            interface_name="2.1351", bandwidth_mbps=100,
            monthly_traffic_bytes=1000, used_bytes=0, device=device,
            monitor=monitor, customer=customer)
        template = EmailTemplate.objects.create(
            name="warn", subject="هشدار %percentage%", body_html="مصرف %percentage%")
        self.alert80 = TrafficAlert.objects.create(
            percent=80, action="none", email_template=template,
            send_email=True, send_sms=True, enabled=True)
        self.alert95 = TrafficAlert.objects.create(
            percent=95, action="none", email_template=template,
            send_email=True, send_sms=True, enabled=True)

    def evaluate(self, used):
        from core import tasks
        self.service.used_bytes = used
        self.service.save(update_fields=["used_bytes"])
        with patch("core.tasks.send_email", return_value=True) as email, \
                patch("core.tasks.send_sms", return_value=True) as sms:
            tasks.evaluate_alerts_now()
        return email.call_count, sms.call_count

    def test_alert_email_and_sms_once_per_crossing(self):
        self.assertEqual(self.evaluate(500), (0, 0))     # below: nothing
        self.assertEqual(self.evaluate(850), (1, 1))     # cross 80: once
        self.assertEqual(self.evaluate(860), (0, 0))     # still over: no spam
        self.assertEqual(self.evaluate(870), (0, 0))     # next checks: still none
        self.assertEqual(self.evaluate(960), (1, 1))     # higher threshold: once
        self.assertEqual(self.evaluate(970), (0, 0))     # still over both: none
        self.assertEqual(self.evaluate(100), (0, 0))     # clears: re-arms
        self.assertEqual(self.evaluate(850), (1, 1))     # crosses again: once more
        self.assertEqual(self.evaluate(850), (0, 0))


class PercentFormatTests(TestCase):
    def test_raw_float_percent_never_rendered(self):
        from core.sms import render_template
        out = render_template("%percentage% درصد", {"percentage": 80.65978411663072})
        self.assertEqual(out, "80.7 درصد")
        self.assertNotIn("80.659", out)

    def test_whole_percent_has_no_decimal(self):
        from core.sms import render_template
        self.assertEqual(render_template("%percentage%", {"percentage": 80.0}), "80")
        self.assertEqual(render_template("%percentage%", {"percentage": 80}), "80")

    def test_alert_uses_threshold_not_actual_usage(self):
        # Actual usage 85% crossing the 80% alert must say 80, not 85.
        from core import tasks
        from core.models import (Customer, Device, EmailTemplate, Monitor,
                                 Service, TrafficAlert)
        from core.crypto import encrypt
        device = Device.objects.create(name="d", ip="10.0.0.1", username="u",
                                       password_enc=encrypt("x"))
        monitor = Monitor.objects.create(device_name="m", nfsen_ip="10.0.0.2",
                                         api_key_enc=encrypt("k"))
        customer = Customer.objects.create(customer_code="C9", full_name="Ali",
                                           email="a@example.com", phone="09120000000")
        Service.objects.create(
            service_code="S9", server_name="srv-9", interface_type="Port-channel",
            interface_name="2.1", bandwidth_mbps=100,
            monthly_traffic_bytes=1000, used_bytes=850, device=device,
            monitor=monitor, customer=customer)
        template = EmailTemplate.objects.create(
            name="w", subject="هشدار %percentage%",
            body_html="%percentage% درصد مصرف شده است")
        TrafficAlert.objects.create(percent=80, action="none",
                                    email_template=template, send_email=True,
                                    send_sms=True, enabled=True)
        with patch("core.tasks.send_email", return_value=True) as email, \
                patch("core.tasks.send_sms", return_value=True) as sms:
            tasks.evaluate_alerts_now()
        self.assertEqual(email.call_args[0][0], "هشدار 80")
        self.assertEqual(email.call_args[0][1], "80 درصد مصرف شده است")
        self.assertNotIn("85", sms.call_args[0][1])
