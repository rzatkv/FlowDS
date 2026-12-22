"""Authoritative shell rules: English/ASCII, >=2 lines, interface-submode only."""
import ipaddress
import re

ALLOWED_FIRST = {
    "interface", "description", "shutdown", "shut", "ip", "ipv6", "no", "bandwidth", "service-policy",
    "traffic-shape", "rate-limit", "encapsulation", "switchport", "mtu", "duplex",
    "speed", "negotiation", "load-interval", "carrier-delay", "dampening", "exit", "end",
    # Genuine interface-submode commands (IOS + NX-OS) a port shell needs:
    "channel-group", "channel-protocol", "spanning-tree", "storm-control",
    "cdp", "lldp", "keepalive", "lacp", "udld", "vrf", "mpls", "standby",
    "glbp", "vrrp", "arp", "mac-address", "media-type", "power",
    "flowcontrol", "authentication", "dot1x", "mab", "logging", "snmp",
}
FORBIDDEN_TOKENS = {
    "reload", "router", "configure", "write", "copy", "erase", "delete",
    "format", "boot", "hostname", "username", "line", "vty", "aaa",
    "snmp-server", "access-list", "route-map", "crypto", "key", "password", "secret",
    "service", "ntp", "clock", "banner", "privilege", "route",
}
FORBIDDEN_PHRASES = ["ip route", "ipv6 route"]
VARIABLES = ["%interface_name%", "%interface_mode%", "%ipaddress%", "%shape%", "%description%", "%vlanid%", "%customername%", "%customer_name%"]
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
        if first == "description":
            continue  # free text: words like "key"/"service" are not commands
        # logging/snmp are global commands except their interface forms.
        scoped_ok = (
            (first == "logging" and len(tokens) > 1 and tokens[1] == "event")
            or (first == "snmp" and len(tokens) > 1 and tokens[1] == "trap")
            or first not in ("logging", "snmp")
        )
        forbidden = (
            any(p in low for p in FORBIDDEN_PHRASES)
            or any(t in FORBIDDEN_TOKENS for t in tokens)
            or first not in ALLOWED_FIRST
            or not scoped_ok
        )
        if forbidden:
            errors.append({"line": lineno, "text": text, "reason": FORBIDDEN_MSG})
    return {"ok": not errors, "errors": errors}


def _is_reload_token(token):
    return len(token) >= 3 and "reload".startswith(token)


def terminal_blocked(command):
    """Device terminal: everything is allowed except reload (and its forms
    like `reload in 5`, `reload at ...`, Cisco abbreviations, chained,
    and the config-mode escape `do reload` / `do rel`)."""
    text = (command or "").strip()
    if not text:
        return True
    for segment in re.split(r"[;|&\r\n]+", text.lower()):
        tokens = re.findall(r"[a-z][a-z0-9\-]*", segment)
        if not tokens:
            continue
        if _is_reload_token(tokens[0]):
            return True
        # `do <exec command>` runs an exec command from config mode, so a
        # reload right after `do` is still a reload. A reload word later
        # in a show/filter command (e.g. `show run | include reload`)
        # is not a command position and stays allowed.
        if tokens[0] == "do" and len(tokens) > 1 and _is_reload_token(tokens[1]):
            return True
    return False


def parse_ip_addresses(value):
    """Validate a service IP list: CIDRs separated by comma, semicolon or newline.

    Every entry must carry its prefix (e.g. 172.16.1.29/30): IOS has no
    CIDR form for `ip address` and needs the dotted netmask, so a bare IP
    without a prefix cannot be rendered safely and is rejected here —
    before anything is sent to the device. Returns the normalized list
    (as entered, whitespace trimmed). Raises ValueError on anything else,
    in particular CR/LF or extra words, which would otherwise be rendered
    into a Cisco command and inject arbitrary device commands.
    """
    ips = []
    for part in re.split(r"[,;\r\n]+", value or ""):
        part = part.strip()
        if not part:
            continue
        if any(c.isspace() for c in part) or "/" not in part:
            raise ValueError(f"invalid IP address (CIDR prefix required): {part!r}")
        iface = ipaddress.ip_interface(part)
        if iface.version == 4 and iface.network.prefixlen < 31:
            # IOS rejects the subnet and broadcast addresses as interface IPs.
            if iface.ip == iface.network.network_address:
                raise ValueError(f"network address cannot be an interface IP: {part!r}")
            if iface.ip == iface.network.broadcast_address:
                raise ValueError(f"broadcast address cannot be an interface IP: {part!r}")
        ips.append(part)
    return ips


def _render_ip_value(part):
    """One service CIDR as IOS accepts it on an interface.

    IPv4: `172.16.1.29/30` -> ("ip address", "172.16.1.29 255.255.255.252")
    — IOS rejects the CIDR form (`ip address 172.16.1.29/30` is invalid).
    IPv6 keeps its prefix: ("ipv6 address", "2001:db8::1/64").
    """
    iface = ipaddress.ip_interface(part)
    if iface.version == 6:
        return "ipv6 address", f"{iface.ip}/{iface.network.prefixlen}"
    return "ip address", f"{iface.ip} {iface.network.netmask}"


def _clean_value(value):
    """A substituted shell variable must never break out of its line."""
    return re.sub(r"[\r\n]+", " ", str(value or "")).strip()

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
            "%customername%": (service.customer.full_name if service.customer else ""),
            "%customer_name%": (service.customer.full_name if service.customer else ""),
            "%servername%": service.server_name,
            "%vlanid%": vlanid,
            "%vlan_id%": vlanid,
        }
        # Defense in depth: even a legacy/hand-edited row must not inject
        # commands. Invalid IPs raise; the caller records a failed execution.
        ips = parse_ip_addresses(service.ip_addresses)
    else:
        values = {v: "" for v in VARIABLES}
        ips = []
    values = {k: _clean_value(v) for k, v in values.items()}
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
                    command, ip_value = _render_ip_value(ip)
                    rendered = line
                    for k, v in values.items():
                        rendered = rendered.replace(k, v)
                    # A template that already carries its own dotted mask
                    # after the variable (`ip address %ipaddress%
                    # 255.255.255.252`) gets the bare address only, so the
                    # mask is never duplicated.
                    if re.search(r"%ipaddress%\s+\d+\.\d+\.\d+\.\d+", rendered):
                        ip_value = str(ipaddress.ip_interface(ip).ip)
                    rendered = rendered.replace("%ipaddress%", ip_value).strip()
                    # Every IP line must carry the address command matching
                    # the address family, whatever the template wrote.
                    low = rendered.lower()
                    if low.startswith("ip address "):
                        rendered = command + rendered[len("ip address"):]
                    elif low.startswith("ipv6 address "):
                        rendered = command + rendered[len("ipv6 address"):]
                    else:
                        rendered = command + " " + rendered
                    # First IPv4 is primary, the rest secondary; IPv6 has
                    # no secondary keyword. A template-written secondary
                    # is normalized, never duplicated.
                    rendered = re.sub(r"\s+secondary\s*$", "", rendered, flags=re.I)
                    if idx > 0 and command == "ip address":
                        rendered = rendered.rstrip() + " secondary"
                    out.append(rendered)
            continue
        for k, v in values.items():
            line = line.replace(k, v)
        out.append(line)
    return out
