"""Client for nfsen-traffic-api (health, interfaces, batch traffic)."""
import json
import urllib.error
import urllib.parse
import urllib.request

from .crypto import decrypt


def base_url(monitor):
    domain = (monitor.nfsen_domain or "").strip()
    if domain:
        if domain.startswith(("http://", "https://")):
            return domain.rstrip("/"), "nfsen_domain"
        return f"http://{domain}".rstrip("/"), "nfsen_domain"
    ip = (monitor.nfsen_ip or "").strip()
    if ip.startswith(("http://", "https://")):
        return ip.rstrip("/"), "nfsen_ip"
    return f"http://{ip}:8088", "nfsen_ip"


def _request(monitor, method, path, payload=None, api_key=None, timeout=20):
    base, field = base_url(monitor)
    url = base + path
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    key = api_key if api_key is not None else decrypt(monitor.api_key_enc)
    key = (key or "").strip()
    if key:
        req.add_header("Authorization", f"Bearer {key}")
        req.add_header("X-API-Token", key)
    if data:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read().decode(errors="replace")
            return resp.status, json.loads(body) if body else {}, field
    except urllib.error.HTTPError as exc:
        body = exc.read().decode(errors="replace") if exc.fp else ""
        try:
            parsed = json.loads(body) if body else {}
        except ValueError:
            parsed = {"detail": body}
        return exc.code, parsed, field
    except Exception as exc:
        return 0, {"detail": str(exc)}, field


def _server_detail(status, data):
    """Real server error text + status, so the cause is visible in the UI."""
    if isinstance(data, dict):
        msg = data.get("detail") or data.get("error") or data.get("message") or ""
        if not msg and data:
            msg = json.dumps(data, ensure_ascii=False)
    else:
        msg = str(data or "")
    msg = str(msg).strip()[:500]
    return f"{msg} (HTTP {status})" if msg else f"HTTP {status}"


def test_monitor(monitor, api_key=None):
    """Returns (ok, fields_dict, detail). Field names the bad input."""
    if not monitor.nfsen_ip and not monitor.nfsen_domain:
        return False, {"nfsen_ip": ["آی پی یا دامنه سرور NfSen لازم است"]}, "آی پی یا دامنه سرور NfSen لازم است"
    status, data, field = _request(monitor, "GET", "/health", api_key=api_key)
    if status != 200:
        msg = _server_detail(status, data)
        return False, {field: [msg]}, msg
    status, data, field = _request(monitor, "GET", "/api/v1/interfaces", api_key=api_key)
    if status in (401, 403):
        msg = f"کلید وب سرویس NfSen پذیرفته نشد: {_server_detail(status, data)}"
        return False, {"api_key": [msg]}, msg
    if status != 200:
        msg = _server_detail(status, data)
        return False, {field: [msg]}, msg
    interfaces = data.get("interfaces") or data.get("results") or []
    names = []
    for item in interfaces:
        if isinstance(item, dict):
            names.append(item.get("name") or item.get("interface") or item.get("label") or "")
        else:
            names.append(str(item))
    if monitor.device_name and names and not any(monitor.device_name in n for n in names):
        # device_name is the router name in NfSen; only fail if list clearly has routers
        routers = {item.get("router") for item in interfaces if isinstance(item, dict) and item.get("router")}
        if routers and monitor.device_name not in routers:
            return False, {"device_name": ["نام دستگاه در سرور NfSen پیدا نشد"]}, "نام دستگاه در سرور NfSen پیدا نشد"
    return True, {}, "اتصال موفقیت آمیز بود"


def health(monitor):
    """(status, data) — NfSen /health, checked before every collect.

    Extended fields: ok, gap, disk_used_percent, disk_critical,
    newest_file_age_seconds, nfcapd_running. An older API without the
    extended fields still answers 200 and is treated as healthy by the
    caller (missing fields are not a gap).
    """
    status, data, _ = _request(monitor, "GET", "/health", timeout=20)
    return status, data if isinstance(data, dict) else {}


def list_interfaces(monitor):
    """(status, data) — interface rows of this NfSen server (MySQL-backed)."""
    status, data, _ = _request(monitor, "GET", "/api/v1/interfaces")
    return status, data


def create_interface(monitor, payload):
    """(status, data) — add one interface {ifindex, interface_name, ...}."""
    status, data, _ = _request(monitor, "POST", "/api/v1/interfaces",
                               payload=payload)
    return status, data


def update_interface(monitor, ifindex, payload):
    """(status, data) — edit the interface with this ifIndex."""
    status, data, _ = _request(
        monitor, "PUT", f"/api/v1/interfaces/{int(ifindex)}", payload=payload)
    return status, data


def delete_interface(monitor, ifindex, router_name=None):
    """(status, data) — delete the interface with this ifIndex."""
    path = f"/api/v1/interfaces/{int(ifindex)}"
    if router_name:
        path += "?" + urllib.parse.urlencode({"router_name": router_name})
    status, data, _ = _request(monitor, "DELETE", path)
    return status, data


def collect_batch(monitor, interfaces, date_from, date_to):
    payload = {"interfaces": interfaces, "from": date_from, "to": date_to}
    status, data, _ = _request(monitor, "POST", "/api/v1/traffic/batch", payload=payload, timeout=300)
    if status != 200:
        raise RuntimeError(_server_detail(status, data))
    return data.get("results") or []
