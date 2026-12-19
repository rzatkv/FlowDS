"""SSH access to Cisco devices (paramiko). Line-by-line shell execution."""
import re
import time

import paramiko

from .crypto import decrypt

ERROR_PATTERNS = ("% Invalid", "% Incomplete", "% Ambiguous", "%Error", "Error:", "% Bad")


def parse_show_version(output):
    hostname = ""
    model = ""
    version = ""
    m = re.search(r"^(\S+)\s+uptime is", output, re.M)
    if m:
        hostname = m.group(1)
    m = re.search(r"[Hh]ostname[:\s]+(\S+)", output)
    if m and not hostname:
        hostname = m.group(1)
    m = re.search(r"Version\s+([0-9][^\s,]*)", output)
    if m:
        version = m.group(1)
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
    if not model:
        m = re.search(r"Cisco IOS XE Software.*?Version\s+\S+", output, re.S)
        if m:
            model = "Cisco IOS XE"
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


def test_and_show_version(device):
    try:
        client = _connect(device)
    except Exception as exc:  # connection/auth failure reported to caller
        return {"ok": False, "output": "", "error": str(exc), "model": "", "hostname": "", "os_version": ""}
    try:
        channel = client.invoke_shell()
        banner = _read(channel)
        channel.send("show version\n")
        output = banner + _read(channel, 2.0)
        channel.send("exit\n")
        parsed = parse_show_version(output)
        return {"ok": True, "output": output, "error": "", **parsed}
    except Exception as exc:
        return {"ok": False, "output": "", "error": str(exc), "model": "", "hostname": "", "os_version": ""}
    finally:
        client.close()


def run_commands(device, commands):
    """Execute line by line; stop on first error. Returns (ok, full_log, error)."""
    log_parts = []
    try:
        client = _connect(device)
    except Exception as exc:
        return False, f"login failed: {exc}\n", str(exc)
    try:
        channel = client.invoke_shell()
        log_parts.append(_read(channel))
        for command in commands:
            log_parts.append(f"{command}\n")
            channel.send(command + "\n")
            output = _read(channel)
            log_parts.append(output)
            if any(p in output for p in ERROR_PATTERNS):
                channel.send("exit\n")
                log_parts.append(_read(channel, 0.5))
                return False, "".join(log_parts), output.strip()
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
