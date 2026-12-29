"""SMS providers: melipayamak and ippanel. Best-effort, never raises."""
import json
import logging
import urllib.request

from .crypto import decrypt
from .models import SystemSettings
from .sendlog import log_send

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
        if key in ("percentage", "percent", "usage_percent") and isinstance(value, float):
            # Never render a raw float percent (80.65978411663072):
            # at most one decimal, no trailing zero, Latin digits.
            value = f"{value:.1f}".rstrip("0").rstrip(".")
        elif isinstance(value, float) and value == int(value):
            value = int(value)
        for name in [key, *ALIASES.get(key, [])]:
            text = text.replace(f"%{name}%", str(value))
    return text


def _provider_result(body):
    """(ok, result_text) from a provider response body; tolerant parsing."""
    text = (body or b"").decode("utf-8", "replace").strip()
    try:
        data = json.loads(text)
    except Exception:
        data = None
    if isinstance(data, dict):
        # Melipayamak REST: {"Value": "<recId or negative error code>", ...}
        value = data.get("Value", data.get("value"))
        if value is not None:
            try:
                return int(str(value)) > 0, str(value)[:100]
            except ValueError:
                return bool(value), str(value)[:100]
        # IPPanel: {"meta": {"status": true/false, ...}, "data": {...}}
        meta = data.get("meta") or {}
        if "status" in meta:
            return bool(meta["status"]), str(meta.get("message", meta["status"]))[:200]
        return True, text[:200]
    if text.lstrip("-").isdigit():  # plain recId / error code
        return int(text) > 0, text[:100]
    return True, text[:200]


def send_sms(phone, text, source="notification"):
    settings = SystemSettings.load()
    provider = settings.sms_provider or "melipayamak"
    if not phone:
        return False
    try:
        if provider == "ippanel":
            api_key = decrypt(settings.sms_api_key_enc)
            if not api_key:
                log_send("sms", phone, False,
                         f"source={source} provider=ippanel error=not configured")
                return False
            payload = {"recipient": [phone], "sender": settings.sms_sender, "message": text}
            req = urllib.request.Request(
                "https://api2.ippanel.com/api/v1/sms/send/webservice/single",
                data=json.dumps(payload).encode(), method="POST")
            req.add_header("apikey", api_key)
            req.add_header("Content-Type", "application/json")
        else:
            username, password = settings.sms_username, decrypt(settings.sms_password_enc)
            if not username or not password:
                log_send("sms", phone, False,
                         f"source={source} provider=melipayamak error=not configured")
                return False
            payload = {"username": username, "password": password, "to": phone,
                       "from": settings.sms_sender, "text": text, "isFlash": False}
            req = urllib.request.Request(
                "https://rest.payamak-panel.com/api/SendSMS/SendSMS",
                data=json.dumps(payload).encode(), method="POST")
            req.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(req, timeout=15) as resp:
            ok, result = _provider_result(resp.read())
            ok = ok and resp.status < 300
        log_send("sms", phone, ok,
                 f"source={source} provider={provider} result={result}")
        return ok
    except Exception as exc:
        logger.warning("sms send failed: %s", exc)
        log_send("sms", phone, False,
                 f"source={source} provider={provider} error={str(exc)[:300]}")
        return False
