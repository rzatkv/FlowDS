"""Monitor degraded/gap state: NfSen health interpretation + admin notice.

A collect round first asks NfSen /health. Gap / nfcapd down / health
unreachable means the numbers would be partial or zero, so collection
is blocked and the last good reading stays. Disk-critical alone still
collects (the data is valid) but marks the monitor degraded so the
admin sees it before the disk fills and a real gap opens — the
2026-12-23 disk-full outage left consumption uncounted for days.

Notification is the existing LogEntry mechanism (system history the
admin reads in the panel), written ONLY on the transition into
degraded and on recovery, never on every one-minute retry.
"""
from django.utils import timezone

from . import nfsen
from .common import log


def _num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def evaluate_health(monitor):
    """Ask NfSen /health and interpret it.

    Returns dict: degraded, blocking (skip collect, keep last good),
    reason (fa, admin-visible), disk_used_percent, disk_critical.
    Missing extended fields (older API) are not a fault.
    """
    status, data = nfsen.health(monitor)
    disk = _num(data.get("disk_used_percent"))
    disk_critical = bool(data.get("disk_critical"))
    state = {"degraded": False, "blocking": False, "reason": "",
             "disk_used_percent": disk, "disk_critical": disk_critical}
    if status != 200:
        state.update(degraded=True, blocking=True, reason=(
            "بررسی سلامت سرور NfSen ناموفق بود: "
            f"{nfsen._server_detail(status, data)}"))
        return state
    reasons = []
    if data.get("gap"):
        age = _num(data.get("newest_file_age_seconds"))
        detail = (f" (آخرین فایل داده {int(age)} ثانیه پیش)"
                  if age is not None else "")
        reasons.append(f"سرور NfSen گپ جمع‌آوری گزارش کرده است{detail}")
        state["blocking"] = True
    if data.get("nfcapd_running") is False:
        reasons.append("فرایند nfcapd روی سرور NfSen در حال اجرا نیست")
        state["blocking"] = True
    if data.get("ok") is False and not reasons:
        reasons.append("سرور NfSen وضعیت سلامت نامطلوب گزارش کرده است")
        state["blocking"] = True
    if disk_critical:
        pct = f" ({disk:g}٪)" if disk is not None else ""
        reasons.append(f"دیسک سرور NfSen در وضعیت بحرانی است{pct}")
    if reasons:
        state.update(degraded=True, reason="؛ ".join(reasons))
    return state


def mark_degraded(monitor, reason, health=None, now=None):
    """Record degraded state; notify the admin only on transition."""
    now = now or timezone.now()
    transition = not monitor.collect_degraded
    monitor.collect_degraded = True
    monitor.degraded_reason = str(reason)[:2000]
    if transition or monitor.degraded_since is None:
        monitor.degraded_since = now
        monitor.last_gap_started_at = now
        monitor.last_gap_ended_at = None
    if health is not None:
        monitor.last_health_at = now
        monitor.disk_used_percent = health.get("disk_used_percent")
        monitor.disk_critical = bool(health.get("disk_critical"))
    monitor.save(update_fields=[
        "collect_degraded", "degraded_reason", "degraded_since",
        "last_gap_started_at", "last_gap_ended_at", "last_health_at",
        "disk_used_percent", "disk_critical", "updated_at"])
    if transition:
        log("system", "system",
            f"اختلال در جمع‌آوری پایشگر {monitor.device_name}",
            f"{monitor.degraded_reason} | شروع اختلال: {now.isoformat()}")
    return transition


def mark_recovered(monitor, health=None, now=None):
    """Clear degraded state after a clean health + collect; notify once."""
    now = now or timezone.now()
    was_degraded = monitor.collect_degraded
    gap_start = monitor.degraded_since or monitor.last_gap_started_at
    monitor.collect_degraded = False
    monitor.degraded_reason = ""
    monitor.degraded_since = None
    if health is not None:
        monitor.last_health_at = now
        monitor.disk_used_percent = health.get("disk_used_percent")
        monitor.disk_critical = bool(health.get("disk_critical"))
    if was_degraded:
        if gap_start is not None:
            monitor.last_gap_started_at = gap_start
        monitor.last_gap_ended_at = now
    monitor.save(update_fields=[
        "collect_degraded", "degraded_reason", "degraded_since",
        "last_gap_started_at", "last_gap_ended_at", "last_health_at",
        "disk_used_percent", "disk_critical", "updated_at"])
    if was_degraded:
        window = (f"{gap_start.isoformat()} تا {now.isoformat()}"
                  if gap_start else now.isoformat())
        log("system", "system",
            f"رفع اختلال جمع‌آوری پایشگر {monitor.device_name}",
            f"بازه اختلال: {window}")
    return was_degraded
