"""Authoritative shell rules: English/ASCII, >=2 lines, interface-submode only."""
import re

ALLOWED_FIRST = {
    "interface", "description", "ip", "ipv6", "no", "bandwidth", "service-policy",
    "traffic-shape", "rate-limit", "encapsulation", "switchport", "mtu", "duplex",
    "speed", "negotiation", "load-interval", "carrier-delay", "dampening", "exit", "end",
}
FORBIDDEN_TOKENS = {
    "reload", "shutdown", "router", "configure", "write", "copy", "erase", "delete",
    "format", "boot", "hostname", "username", "enable", "line", "vty", "aaa",
    "snmp-server", "access-list", "route-map", "crypto", "key", "password", "secret",
    "service", "logging", "ntp", "clock", "banner", "privilege", "route",
}
FORBIDDEN_PHRASES = ["ip route", "ipv6 route"]
VARIABLES = ["%interface_name%", "%interface_mode%", "%ipaddress%", "%shape%", "%description%", "%vlanid%"]
FORBIDDEN_MSG = "استفاده از دستورات پر ریسک مجاز نیست"


def validate_shell(body):
    errors = []
    lines = (body or "").splitlines()
    non_empty = [(i + 1, ln.strip()) for i, ln in enumerate(lines) if ln.strip()]
    if len(non_empty) < 2:
        errors.append({"line": 0, "text": "", "reason": "دستورات حتما باید زیر هم باشند و حداقل دو خط لازم است"})
    for lineno, text in non_empty:
        if any(ord(c) > 127 for c in text):
            errors.append({"line": lineno, "text": text, "reason": "دستورات حتما باید به انگلیسی وارد شوند"})
            continue
        low = text.lower()
        if low in ("%ipaddress%", "%ip_address%"):
            continue  # bare IP variable: rendered as ip address ... (+ secondary)
        # strip variables for token checks
        probe = low
        for v in VARIABLES:
            probe = probe.replace(v, " var ")
        tokens = re.findall(r"[a-z][a-z0-9\-]*", probe)
        first = tokens[0] if tokens else ""
        forbidden = (
            any(p in low for p in FORBIDDEN_PHRASES)
            or any(t in FORBIDDEN_TOKENS for t in tokens)
            or first not in ALLOWED_FIRST
        )
        # 'no shutdown' etc still forbidden because shutdown token present
        if forbidden:
            errors.append({"line": lineno, "text": text, "reason": FORBIDDEN_MSG})
    return {"ok": not errors, "errors": errors}


def terminal_blocked(command):
    text = (command or "").strip()
    if not text:
        return True
    if any(ord(c) > 127 for c in text):
        return True
    low = text.lower()
    if any(p in low for p in FORBIDDEN_PHRASES):
        return True
    tokens = re.findall(r"[a-z][a-z0-9\-]*", low)
    if any(t in FORBIDDEN_TOKENS for t in tokens):
        return True
    # read-only show commands allowed in terminal
    if tokens and tokens[0] in ("show", "ping", "traceroute", "exit", "end"):
        return False
    return not (tokens and tokens[0] in ALLOWED_FIRST)


def render_shell(body, service=None, device=None):
    if service is not None:
        iface_full = service.full_interface
        vlanid = service.interface_name.split(".")[-1].split("/")[-1]
        values = {
            # %interface_name% alone = full interface name (Port-channel2.1351);
            # "%interface_mode% %interface_name%" pair is collapsed first below.
            "%interface_name%": iface_full,
            "%interfacename%": iface_full,
            "%interface_mode%": service.interface_type,
            "%interfacemode%": service.interface_type,
            "%shape%": f"{service.bandwidth_mbps}m",
            "%description%": service.server_name,
            "%servername%": service.server_name,
            "%vlanid%": vlanid,
            "%vlan_id%": vlanid,
        }
        ips = [p.strip() for p in (service.ip_addresses or "").split(",") if p.strip()]
    else:
        values = {v: "" for v in VARIABLES}
        ips = []
    out = []
    for raw in (body or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        if service is not None:
            for pair in ("%interface_mode% %interface_name%", "%interfacemode% %interfacename%",
                         "%interface_mode% %interfacename%", "%interfacemode% %interface_name%"):
                line = line.replace(pair, service.full_interface)
        line = line.replace("%ip_address%", "%ipaddress%")
        if "%ipaddress%" in line:
            if not ips:
                out.append(line.replace("%ipaddress%", "").strip())
            else:
                for idx, ip in enumerate(ips):
                    rendered = line
                    for k, v in values.items():
                        rendered = rendered.replace(k, v)
                    rendered = rendered.replace("%ipaddress%", ip).strip()
                    # Every IP line must carry the ip address command.
                    if not rendered.lower().startswith("ip address "):
                        rendered = "ip address " + rendered
                    if idx > 0:
                        rendered = rendered.rstrip() + " secondary"
                    out.append(rendered)
            continue
        for k, v in values.items():
            line = line.replace(k, v)
        out.append(line)
    return out
