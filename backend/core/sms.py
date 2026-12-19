"""SMS providers: melipayamak and ippanel. Best-effort, never raises."""
import json
import logging
import urllib.request

from .crypto import decrypt
from .models import LogEntry, SystemSettings

logger = logging.getLogger(__name__)


ALIASES = {
    "servername": ["server_name", "server"],
    "clientname": ["client_name", "customername", "customer_name"],
    "percentage": ["percent", "usage_percent"],
}


def render_template(template, values):
    """Replace every %variable% (and its common aliases) with its real value."""
    text = template or ""
    for key, value in values.items():
        if isinstance(value, float) and value == int(value):
            value = int(value)
        for name in [key, *ALIASES.get(key, [])]:
            text = text.replace(f"%{name}%", str(value))
    return text


def send_sms(phone, text):
    settings = SystemSettings.load()
    if not phone:
        return False
    try:
        if settings.sms_provider == "ippanel":
            api_key = decrypt(settings.sms_api_key_enc)
            if not api_key:
                LogEntry.objects.create(kind="system", action="sms not configured", detail="ippanel")
                return False
            payload = {"recipient": [phone], "sender": settings.sms_sender, "message": text}
            req = urllib.request.Request(
                "https://api2.ippanel.com/api/v1/sms/send/webservice/single",
                data=json.dumps(payload).encode(), method="POST")
            req.add_header("apikey", api_key)
            req.add_header("Content-Type", "application/json")
            with urllib.request.urlopen(req, timeout=15) as resp:
                return resp.status < 300
        username, password = settings.sms_username, decrypt(settings.sms_password_enc)
        if not username or not password:
            LogEntry.objects.create(kind="system", action="sms not configured", detail="melipayamak")
            return False
        payload = {"username": username, "password": password, "to": phone,
                   "from": settings.sms_sender, "text": text, "isFlash": False}
        req = urllib.request.Request(
            "https://rest.payamak-panel.com/api/SendSMS/SendSMS",
            data=json.dumps(payload).encode(), method="POST")
        req.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(req, timeout=15) as resp:
            return resp.status < 300
    except Exception as exc:
        logger.warning("sms send failed: %s", exc)
        LogEntry.objects.create(kind="system", action="sms send failed", detail=str(exc)[:500])
        return False
