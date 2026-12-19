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
