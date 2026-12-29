"""Email sending through the panel SMTP settings.

When SMTP is configured in Settings, mail goes through it. When it is not,
the previous behaviour is kept exactly: Django's configured mail backend
(environment variables / console). Failures never break callers unless
raise_on_error is set (test-email button).
"""
import logging

from django.core.mail import EmailMessage, get_connection, send_mail

from .crypto import decrypt
from .models import SystemSettings

logger = logging.getLogger(__name__)


def email_configured(settings=None):
    settings = settings or SystemSettings.load()
    return bool((settings.email_host or "").strip())


def send_email(subject, body, recipients, html_message=None, raise_on_error=False):
    """Send one email; returns True on success, False on failure."""
    recipients = [r for r in (recipients or []) if r]
    if not recipients:
        return False
    try:
        settings = SystemSettings.load()
        if not email_configured(settings):
            send_mail(subject, body, None, recipients, html_message=html_message)
            return True
        connection = get_connection(
            backend="django.core.mail.backends.smtp.EmailBackend",
            host=settings.email_host.strip(),
            port=int(settings.email_port or 587),
            username=settings.email_username or None,
            password=decrypt(settings.email_password_enc) or None,
            use_tls=settings.email_security == "tls",
            use_ssl=settings.email_security == "ssl",
            timeout=max(1, int(settings.email_timeout or 15)),
            fail_silently=False,
        )
        from_address = (settings.email_from_address or settings.email_username or "").strip()
        from_name = (settings.email_from_name or "").strip()
        from_email = f"{from_name} <{from_address}>" if from_name and from_address else (from_address or None)
        message = EmailMessage(subject, body, from_email, recipients, connection=connection)
        if html_message:
            message.content_subtype = "html"
            message.body = html_message
        message.send(fail_silently=False)
        return True
    except Exception as exc:
        if raise_on_error:
            raise
        logger.warning("email send failed: %s", exc)
        return False
