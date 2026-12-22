"""SSH access to Cisco devices (paramiko). Line-by-line shell execution."""
import re
import time
from hashlib import sha1

import paramiko
from cryptography.hazmat.primitives import hashes
from paramiko.kex_gex import KexGexSHA256
from paramiko.kex_group14 import KexGroup14SHA256
from paramiko.rsakey import RSAKey

from .crypto import decrypt

ERROR_PATTERNS = ("% Invalid", "% Incomplete", "% Ambiguous", "%Error", "Error:", "% Bad")

# Device-side config failures are not always "% ...": NX-OS answers e.g.
# "Cannot apply output qos policy to sub-interface po2.2026" with no % and
# no "Error:" — that slipped past ERROR_PATTERNS, so execution continued
# and the config was saved. Match the failure wording itself.
_ERROR_RE = re.compile(
    r"\b(cannot|can'?t|unable to|failed|failure|error|invalid|incomplete|"
    r"ambiguous|rejected|not supported|unsupported|denied|does not exist|"
    r"no such|overlaps?|conflicts?|not compatible|command failed)\b",
    re.I)
# Syslog lines "%FACILITY-SEVERITY-MNEMONIC:": severities 0-4 are errors,
# 5-7 are informational (e.g. %SYS-5-CONFIG_I after a config session).
_SYSLOG_RE = re.compile(r"^%[A-Z0-9_]+-([0-7])-[A-Z0-9_]+:")


def detect_error(output, command=""):
    """Return the device error line in ``output``, or "" if none.

    The echoed command line is ignored first, so a description that merely
    contains a word like "error" never stops a shell."""
    for raw in _clean(output).splitlines():
        line = raw.strip()
        if not line:
            continue
        if command and command.strip() and command.strip() in line:
            continue
        if _PROMPT.match(line):
            continue
        m = _SYSLOG_RE.match(line)
        if m:
            if int(m.group(1)) <= 4:
                return line
            continue
        if line.startswith("%") or _ERROR_RE.search(line):
            return line
    return ""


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


class _KexGroup14SHA1(KexGroup14SHA256):
    """diffie-hellman-group14-sha1: same RFC 3526 group as the SHA256
    variant, SHA1 exchange hash (RFC 4253). Paramiko 5 removed it, but
    old IOS (e.g. 7606 on 15.5(3)S) offers nothing newer."""

    name = "diffie-hellman-group14-sha1"
    hash_algo = sha1


class _KexGroup1SHA1(KexGroup14SHA256):
    """diffie-hellman-group1-sha1: RFC 2409 1024-bit group, SHA1 hash."""

    # RFC 2409 section 6.2 prime (1024-bit Oakley group 2).
    P = 0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DDEF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7EDEE386BFB5A899FA5AE9F24117C4B1FE649286651ECE65381FFFFFFFFFFFFFFFF  # noqa
    name = "diffie-hellman-group1-sha1"
    hash_algo = sha1


class _KexGexSHA1(KexGexSHA256):
    """diffie-hellman-group-exchange-sha1 (RFC 4419 with SHA1)."""

    name = "diffie-hellman-group-exchange-sha1"
    hash_algo = sha1
    # Old IOS may only offer smaller groups than the SHA256 default floor.
    min_bits = 1024


class _LegacyRSAKey(RSAKey):
    """RSA host key that also verifies the legacy ssh-rsa (SHA1)
    signature old IOS sends; rsa-sha2 stays available and preferred."""

    HASHES = {**RSAKey.HASHES, "ssh-rsa": hashes.SHA1}


class _DeviceTransport(paramiko.Transport):
    """Paramiko transport with the legacy algorithms old Cisco IOS
    needs appended AFTER every modern one, so a device that offers
    modern algorithms always negotiates those; SHA1 is only ever
    agreed when the peer offers nothing else (the exchange hash is
    host-key signed, so a peer cannot be silently downgraded).
    Ciphers (aes-ctr/cbc) and MACs (hmac-sha1) paramiko still ships."""

    _preferred_kex = paramiko.Transport._preferred_kex + (
        "diffie-hellman-group14-sha1",
        "diffie-hellman-group-exchange-sha1",
        "diffie-hellman-group1-sha1",
    )
    _preferred_keys = paramiko.Transport._preferred_keys + ("ssh-rsa",)
    _kex_info = {
        **paramiko.Transport._kex_info,
        "diffie-hellman-group14-sha1": _KexGroup14SHA1,
        "diffie-hellman-group-exchange-sha1": _KexGexSHA1,
        "diffie-hellman-group1-sha1": _KexGroup1SHA1,
    }
    _key_info = {**paramiko.Transport._key_info, "ssh-rsa": _LegacyRSAKey}


def _connect(device, timeout=15):
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(hostname=device.ip, port=device.ssh_port or 22, username=device.username,
                   password=decrypt(device.password_enc), timeout=timeout,
                   look_for_keys=False, allow_agent=False,
                   transport_factory=_DeviceTransport)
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


def _send(channel, log_parts, command, wait=1.2, until_prompt=False):
    log_parts.append(f"{command}\n")
    channel.send(command + "\n")
    # Config commands: wait for the prompt so a slow error line is read
    # before the next command is sent, never after it.
    output = _read_until_prompt(channel, timeout=15) if until_prompt else _read(channel, wait)
    log_parts.append(output)
    return output


_SAVE_OK_MARKERS = ("[OK]", "Copy complete")
_DESTINATION_RE = re.compile(r"destination filename|\[startup-config\]\s*\?", re.I)


def _run_save_command(channel, log_parts, command, timeout=120):
    """Run one save command and wait for the device prompt to return.

    Returns True (saved), False (device reported an error and is back at
    the prompt, so a fallback command may safely be sent), or None (no
    prompt within ``timeout``: the device may still be saving, so
    NOTHING else may be sent — a queued ``wr`` would run afterwards on
    NX-OS, fail there, and wrongly fail the whole shell).

    A destination question is answered with Enter (accept the default).
    Success is the prompt returning with no error after the command echo
    or a success marker (``[OK]`` on IOS, ``Copy complete`` on NX-OS);
    progress output and pauses mid-copy are waited through, never
    treated as failure.
    """
    log_parts.append(f"{command}\n")
    channel.send(command + "\n")
    deadline = time.monotonic() + timeout
    chunks = []
    answered = 0
    while time.monotonic() < deadline:
        if not channel.recv_ready():
            time.sleep(0.1)
            continue
        chunk = channel.recv(65535).decode(errors="replace")
        if not chunk:
            time.sleep(0.1)
            continue
        chunks.append(chunk)
        log_parts.append(chunk)
        output = "".join(chunks)
        questions = len(_DESTINATION_RE.findall(output))
        if questions > answered:
            # Device asks where to save: accept the default with Enter.
            answered = questions
            channel.send("\n")
            log_parts.append("\n")
            continue
        lines = [ln.strip() for ln in _clean(output).splitlines() if ln.strip()]
        if not lines or not _PROMPT.match(lines[-1]):
            continue
        # Prompt is back: the device is idle and this command is over.
        if detect_error(output, command):
            return False
        if command in output or any(m in output for m in _SAVE_OK_MARKERS):
            return True
        # A bare prompt with neither echo nor marker is leftover output
        # from the previous command; keep waiting for this command.
    return None


def _save_config(channel, log_parts):
    """Persist running-config after a shell, exactly as promised:
    ``copy running-config startup-config`` first (Enter if it asks for
    the destination); if that succeeds we are done and ``wr`` is NEVER
    sent. ``wr`` is only the fallback when copy itself failed.
    Returns (ok, error)."""
    result = _run_save_command(
        channel, log_parts, "copy running-config startup-config")
    if result is True:
        return True, ""
    if result is False:
        # Copy failed and the device is back at the prompt: try wr.
        if _run_save_command(channel, log_parts, "wr") is True:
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
        # Login banner (NX-OS copyright text) is read only to know the
        # prompt/mode: it is NOT part of the shell, so it never goes into
        # the execution log. ``show version`` / ``show hostname`` belong
        # to the connection test only (test_and_show_version) and are
        # never sent here — a shell run sends only its own commands.
        banner = _read(channel)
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
            output = _send(channel, log_parts, "configure terminal", until_prompt=True)
            if detect_error(output, "configure terminal") or "(config" not in output:
                error = output.strip() or "could not enter configure terminal"
                channel.send("exit\n")
                log_parts.append(_read(channel, 0.5))
                return False, "".join(log_parts), error
        for command in commands:
            output = _send(channel, log_parts, command, until_prompt=config_mode)
            # Stop on the first device error: no later command runs and
            # the config is NOT saved (no copy/wr on this path).
            error_line = detect_error(output, command) if config_mode else (
                output.strip() if any(p in output for p in ERROR_PATTERNS) else "")
            if error_line:
                if config_mode:
                    _send(channel, log_parts, "end", wait=0.5)
                channel.send("exit\n")
                log_parts.append(_read(channel, 0.5))
                return False, "".join(log_parts), error_line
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
