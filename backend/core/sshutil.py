"""SSH access to Cisco devices (paramiko). Line-by-line shell execution."""
import re
import time

import paramiko

from .crypto import decrypt

ERROR_PATTERNS = ("% Invalid", "% Incomplete", "% Ambiguous", "%Error", "Error:", "% Bad")


_ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


def _clean(output):
    return _ANSI.sub("", output or "").replace("\r", "")


def parse_show_hostname(output):
    """Hostname from ``show hostname`` output only: lines before the
    command echo are leftovers of the previous command and must never
    be mistaken for the name (that is how "Cisco" appeared)."""
    lines = [ln.strip() for ln in _clean(output).splitlines()]
    start = 0
    for i, line in enumerate(lines):
        if "show hostname" in line:
            start = i + 1
    for line in lines[start:]:
        if not line:
            continue
        if line.startswith("%") or any(pat in line for pat in ERROR_PATTERNS):
            return ""
        if re.fullmatch(r"[A-Za-z0-9_.\-]+(\([^)]*\))?[#>]", line):
            continue
        m = re.search(r"[Hh]ostname[:\s]+([A-Za-z0-9_.\-]+)", line)
        if m:
            return m.group(1)
        token = line.split()[0]
        if token.lower() in ("cisco", "kernel", "system"):
            continue
        if re.fullmatch(r"[A-Za-z0-9_.\-]+", token):
            return token
        return ""
    return ""


def parse_show_version(output):
    output = _clean(output)
    hostname = ""
    model = ""
    version = ""
    # NX-OS first: "Device name: switch" (its "Kernel uptime is" line must
    # never be mistaken for the hostname).
    m = re.search(r"Device name:\s*(\S+)", output)
    if m:
        hostname = m.group(1)
    if not hostname:
        m = re.search(r"[Hh]ostname[:\s]+(\S+)", output)
        if m:
            hostname = m.group(1)
    if not hostname:
        # IOS / IOS XE: "IDC-7606 uptime is ..."
        m = re.search(r"^(\S+)\s+uptime is", output, re.M)
        if m and m.group(1).lower() not in ("kernel", "system"):
            hostname = m.group(1)
    # Prompt fallback: "switch# show version"
    if not hostname:
        m = re.search(r"^\s*([A-Za-z0-9_.-]+)[#>]\s*show version", output, re.M)
        if m:
            hostname = m.group(1)
    # NX-OS version: "NXOS: version 10.3(2)" / "system: version ..."
    m = re.search(r"(?:NXOS|system):\s*version\s+(\S+)", output, re.I) or re.search(r"NX-OS\s+version\s+(\S+)", output, re.I)
    if m:
        version = "NX-OS " + m.group(1)
    if not version:
        m = re.search(r"Version\s+([0-9][^\s,]*)", output)
        if m:
            version = m.group(1)
    # NX-OS hardware: "cisco Nexus9000 C9300v Chassis"
    m = re.search(r"cisco\s+(Nexus\S*(?:\s+\S+)?)\s+Chassis", output, re.I)
    if m:
        model = m.group(1)
    if not model:
        m = re.search(r"[Mm]odel number[:\s]+(\S+)", output)
        if m:
            model = m.group(1)
    if not model:
        m = re.search(r"cisco\s+(\S+)\s+\(", output, re.I)
        if m:
            model = m.group(1)
    if not model:
        m = re.search(r"Cisco IOS Software,\s*(\S+)\s+Software", output)
        if m:
            model = m.group(1)
    if not model and "Nexus 9000v" in output:
        model = "Nexus 9000v"
    if not model:
        m = re.search(r"Cisco IOS XE Software.*?Version\s+\S+", output, re.S)
        if m:
            model = "Cisco IOS XE"
    if not version and "NX-OS" in output:
        version = "NX-OS"
    return {"hostname": hostname, "model": model, "os_version": version}


def _connect(device, timeout=15):
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(hostname=device.ip, port=device.ssh_port or 22, username=device.username,
                   password=decrypt(device.password_enc), timeout=timeout,
                   look_for_keys=False, allow_agent=False)
    return client


def _read(channel, wait=1.2):
    time.sleep(wait)
    chunks = []
    while channel.recv_ready():
        chunks.append(channel.recv(65535).decode(errors="replace"))
        time.sleep(0.2)
    return "".join(chunks)


_PROMPT = re.compile(r"^[A-Za-z0-9_.\-]+(\([^)]*\))?[#>][ ]?$")


def _read_until_prompt(channel, timeout=30):
    """Read until the device prompt returns instead of a fixed sleep:
    a slow ``show version`` (NX-OS especially) streams for seconds, and
    cutting it off early loses the Device name / model lines at the end,
    which is how the hostname ended up blank. Handles --More-- paging."""
    deadline = time.monotonic() + timeout
    chunks = []
    paged = 0
    while time.monotonic() < deadline:
        if channel.recv_ready():
            chunks.append(channel.recv(65535).decode(errors="replace"))
            text = "".join(chunks)
            if text.count("--More--") > paged:
                paged = text.count("--More--")
                channel.send(" ")
                continue
            lines = [ln.strip() for ln in _clean(text).splitlines() if ln.strip()]
            if lines and _PROMPT.match(lines[-1]):
                break
        else:
            time.sleep(0.1)
    return "".join(chunks)


def test_and_show_version(device):
    try:
        client = _connect(device)
    except Exception as exc:  # connection/auth failure reported to caller
        return {"ok": False, "output": "", "error": str(exc), "model": "", "hostname": "", "os_version": ""}
    try:
        channel = client.invoke_shell()
        banner = _read_until_prompt(channel, timeout=10)
        channel.send("terminal length 0\n")
        _read_until_prompt(channel, timeout=5)
        channel.send("show version\n")
        output = banner + _read_until_prompt(channel, timeout=30)
        parsed = parse_show_version(output)
        # Always ask the device itself: ``show hostname`` is the direct
        # source (NX-OS prints the bare name); devices that reject it
        # keep the hostname parsed from show version.
        channel.send("show hostname\n")
        host_out = _read_until_prompt(channel, timeout=10)
        output += host_out
        hostname = parse_show_hostname(host_out)
        if hostname:
            parsed["hostname"] = hostname
        channel.send("exit\n")
        return {"ok": True, "output": output, "error": "", **parsed}
    except Exception as exc:
        return {"ok": False, "output": "", "error": str(exc), "model": "", "hostname": "", "os_version": ""}
    finally:
        client.close()


def _send(channel, log_parts, command, wait=1.2):
    log_parts.append(f"{command}\n")
    channel.send(command + "\n")
    output = _read(channel, wait)
    log_parts.append(output)
    return output


def _save_config(channel, log_parts):
    """Persist running-config after a shell: copy running-config
    startup-config, pressing Enter at the destination prompt some devices
    show, and falling back to ``wr`` on devices that only accept that.
    Returns (ok, error)."""
    for command in ("copy running-config startup-config", "wr"):
        output = _send(channel, log_parts, command, wait=2.0)
        for _ in range(30):
            if "estination filename" in output or "[startup-config]" in output:
                # Device asks where to save: accept the default with Enter.
                channel.send("\n")
                log_parts.append("\n")
                output = _read(channel, 2.0)
                log_parts.append(output)
                continue
            if any(pat in output for pat in ERROR_PATTERNS):
                break
            if "[OK]" in output or output.rstrip().endswith("#"):
                return True, ""
            output = _read(channel, 1.0)
            log_parts.append(output)
            if not output:
                break
        if not any(pat in output for pat in ERROR_PATTERNS) and "[OK]" in "".join(log_parts):
            return True, ""
    error = "could not save configuration (copy running-config startup-config / wr failed)"
    log_parts.append(error + "\n")
    return False, error


def run_commands(device, commands, config_mode=False):
    """Execute line by line; stop on first error. Returns (ok, full_log, error).

    Shell bodies hold interface-submode commands only (``configure`` is a
    forbidden token in a shell), so with ``config_mode`` the executor itself
    enters privileged/config mode first and leaves it afterwards; sending
    ``interface ...`` straight at the exec prompt fails on a real Cisco.
    Terminal (show) commands run at the exec prompt as-is.
    """
    log_parts = []
    try:
        client = _connect(device)
    except Exception as exc:
        return False, f"login failed: {exc}\n", str(exc)
    try:
        channel = client.invoke_shell()
        banner = _read(channel)
        log_parts.append(banner)
        if config_mode:
            if banner.rstrip().endswith(">"):
                # User exec: try enable. No enable secret is stored, so if the
                # device asks for one, stop cleanly instead of letting the
                # next command be consumed as a password attempt.
                output = _send(channel, log_parts, "enable")
                if "assword" in output:
                    channel.send("\x03")
                    log_parts.append(_read(channel, 0.5))
                    error = "enable password required: use a privilege 15 account"
                    log_parts.append(error + "\n")
                    return False, "".join(log_parts), error
            output = _send(channel, log_parts, "configure terminal")
            if any(p in output for p in ERROR_PATTERNS) or "(config" not in output:
                error = output.strip() or "could not enter configure terminal"
                channel.send("exit\n")
                log_parts.append(_read(channel, 0.5))
                return False, "".join(log_parts), error
        for command in commands:
            output = _send(channel, log_parts, command)
            if any(p in output for p in ERROR_PATTERNS):
                if config_mode:
                    _send(channel, log_parts, "end", wait=0.5)
                channel.send("exit\n")
                log_parts.append(_read(channel, 0.5))
                return False, "".join(log_parts), output.strip()
        if config_mode:
            if not (commands and commands[-1].strip().lower() == "end"):
                _send(channel, log_parts, "end", wait=0.5)
            saved, save_error = _save_config(channel, log_parts)
            if not saved:
                channel.send("exit\n")
                log_parts.append(_read(channel, 0.5))
                return False, "".join(log_parts), save_error
        channel.send("exit\n")
        log_parts.append(_read(channel, 0.5))
        return True, "".join(log_parts), ""
    except Exception as exc:
        return False, "".join(log_parts) + f"\n{exc}\n", str(exc)
    finally:
        client.close()


def run_terminal_command(device, command):
    ok, log, error = run_commands(device, [command])
    return {"ok": ok, "output": log, "error": error}
