from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from core.crypto import decrypt
from core.emailing import send_email
from core.models import SystemSettings

User = get_user_model()


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class EmailSettingsTests(TestCase):
    def setUp(self):
        cache.clear()
        self.admin = User.objects.create_superuser("admin", "a@example.com", "password123")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def test_email_settings_crud_password_never_exposed(self):
        r = self.client.patch("/api/v1/settings/", {
            "email_host": "mail.example.com", "email_port": 465,
            "email_username": "noreply@example.com", "email_password": "s3cret",
            "email_from_address": "noreply@example.com", "email_from_name": "FlowDS",
            "email_security": "ssl", "email_timeout": 20}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.data["has_email_password"])
        self.assertNotIn("email_password", r.data)
        self.assertNotIn("s3cret", str(r.data))
        settings = SystemSettings.load()
        self.assertEqual(decrypt(settings.email_password_enc), "s3cret")
        r = self.client.get("/api/v1/settings/")
        self.assertEqual(r.data["email_host"], "mail.example.com")
        self.assertNotIn("s3cret", str(r.data))

    def test_email_settings_validation(self):
        for payload in ({"email_port": 0}, {"email_port": 70000},
                        {"email_timeout": 0}, {"email_security": "bogus"},
                        {"email_from_address": "not-an-email"}):
            r = self.client.patch("/api/v1/settings/", payload, format="json")
            self.assertEqual(r.status_code, 400, payload)

    def test_test_email_unconfigured(self):
        r = self.client.post("/api/v1/settings/email/test/",
                             {"to": "x@example.com"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(r.data.get("code"), "email_not_configured")

    def test_test_email_configured_sends_via_smtp(self):
        settings = SystemSettings.load()
        settings.email_host = "mail.example.com"
        settings.email_from_address = "noreply@example.com"
        settings.save()
        with patch("core.emailing.EmailMessage") as msg, \
                patch("core.emailing.SmtpEmailBackend") as conn:
            r = self.client.post("/api/v1/settings/email/test/",
                                 {"to": "x@example.com"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.data["sent"])
        conn.assert_called_once()
        msg.return_value.send.assert_called_once()

    def test_send_email_configured_builds_smtp_backend_from_panel_values(self):
        # Regression: settings define MAILERS, so get_connection(backend=...)
        # raises "not supported with MAILERS" live. The SMTP backend class
        # must be constructed directly with the panel values.
        settings = SystemSettings.load()
        settings.email_host = "mail.example.com"
        settings.email_port = 465
        settings.email_username = "noreply@example.com"
        settings.email_from_address = "noreply@example.com"
        settings.email_security = "ssl"
        settings.email_timeout = 20
        settings.save()
        with patch("core.emailing.SmtpEmailBackend") as backend, \
                patch("core.emailing.EmailMessage") as msg:
            self.assertTrue(send_email("s", "b", ["x@example.com"]))
        backend.assert_called_once_with(
            host="mail.example.com", port=465,
            username="noreply@example.com", password=None,
            use_tls=False, use_ssl=True, timeout=20, fail_silently=False,
            alias="panel", ssl_keyfile=None, ssl_certfile=None)
        self.assertIs(msg.call_args.kwargs["connection"], backend.return_value)
        msg.return_value.send.assert_called_once_with(fail_silently=False)

    def test_send_email_configured_real_backend_constructs_under_mailers(self):
        # No mock on the backend constructor: this is the exact live path
        # that raised under MAILERS. Only the message send is mocked.
        settings = SystemSettings.load()
        settings.email_host = "mail.example.com"
        settings.email_port = 465
        settings.email_security = "ssl"
        settings.save()
        with patch("core.emailing.EmailMessage") as msg:
            self.assertTrue(send_email("s", "b", ["x@example.com"]))
        connection = msg.call_args.kwargs["connection"]
        self.assertEqual(connection.host, "mail.example.com")
        self.assertEqual(connection.port, 465)
        self.assertTrue(connection.use_ssl)
        self.assertFalse(connection.use_tls)

    def test_send_email_unconfigured_keeps_old_backend(self):
        with patch("core.emailing.send_mail") as old:
            self.assertTrue(send_email("s", "b", ["x@example.com"]))
        old.assert_called_once()

    def test_send_email_failure_never_raises_by_default(self):
        settings = SystemSettings.load()
        settings.email_host = "mail.example.com"
        settings.save()
        with patch("core.emailing.SmtpEmailBackend", side_effect=OSError("down")):
            self.assertFalse(send_email("s", "b", ["x@example.com"]))
