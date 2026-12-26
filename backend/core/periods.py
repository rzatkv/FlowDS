"""Service period lifecycle: traffic reset modes, renewal, expiry block, end.

Rules (Reza, 2026-12-20):
- reset_mode jalali_monthly: traffic resets on the 1st of the Jalali month.
- reset_mode billing: traffic resets exactly at ends_at, whatever the
  period length. A renewal registered ahead of time never moves or
  prevents that reset; editing the current ends_at does move it.
- reset_mode none: traffic never auto-resets.
- At ends_at with no pending renewal the system itself blocks the service
  (all modes). Renewal after that expiry-block resets traffic and
  unblocks immediately; a manual block is never auto-restored.
- ended is manual/API only: it runs the device ended_shell (teardown) and
  only on shell success does the service become deleted.

Collection accounting: usage counts from the current period anchor.
NfSen answers whole days, so at the reset moment we first collect from
NfSen and snapshot the cumulative counter as baseline_bytes; only then
does the reset apply. Collection reports cumulative-from-anchor-date
minus baseline (floored at 0), so pre-reset usage can never resurrect
after a reset. If that collect fails, the reset waits for the next tick
instead of guessing a baseline (Reza, 2026-12-20: «همون لحظه ریست
جمع آوری کن بخون بعد ریست کن»).
"""
import logging
from datetime import datetime, time

import jdatetime
from django.utils import timezone

from . import nfsen
from .common import _shell_ok, log, restore_service, run_shell_execution
from .models import Service, ServicePeriodArchive
from .monitor_health import evaluate_health, mark_degraded

logger = logging.getLogger(__name__)

# Statuses that never collect traffic and are never period-processed.
NO_COLLECT_STATUSES = ("blocked", "ended", "deleted", "inactive")


def jalali_month_start(today=None):
    today = today or timezone.localdate()
    j = jdatetime.date.fromgregorian(date=today)
    return jdatetime.date(j.year, j.month, 1).togregorian()


def anchor_date(service):
    """Local date collection counts from, per reset mode."""
    if service.reset_mode == "jalali_monthly":
        month_start = jalali_month_start()
        anchor = service.period_anchor_at
        if anchor and timezone.localtime(anchor).date() > month_start:
            # Manual reset inside the month re-anchored collection.
            return timezone.localtime(anchor).date()
        return month_start
    anchor = service.period_anchor_at or service.starts_at or service.created_at
    return timezone.localtime(anchor).date() if anchor else timezone.localdate()


def _cumulative(item, calc):
    upload = int(item.get("upload_bytes") or 0)
    download = int(item.get("download_bytes") or 0)
    total = int(item.get("total_bytes") or upload + download)
    return {"download": download, "upload": upload, "both": total}[calc]


class SnapshotUnavailable(Exception):
    """NfSen did not answer the reset-moment collect; reset must wait."""


def _snapshot_baseline(service, new_anchor_at):
    """Collect from NfSen right now; cumulative counter to subtract after
    the anchor moves to new_anchor_at.

    Asks NfSen for the cumulative from the new anchor's local date (same
    day: includes pre-reset traffic of that day, exactly what must be
    excluded). Raises SnapshotUnavailable when NfSen is unreachable or
    returns no row for the interface — the caller postpones the reset
    to the next tick rather than resetting on a guessed baseline.
    """
    new_date = timezone.localtime(new_anchor_at).date()
    # A health gap would snapshot a partial/zero baseline and silently
    # resurrect or erase usage after the reset: wait for recovery.
    health = evaluate_health(service.monitor)
    if health["blocking"]:
        mark_degraded(service.monitor, health["reason"], health=health)
        raise SnapshotUnavailable(health["reason"])
    try:
        results = nfsen.collect_batch(service.monitor, [service.full_interface],
                                      new_date.isoformat(),
                                      timezone.localdate().isoformat())
    except Exception as exc:
        raise SnapshotUnavailable(str(exc)) from exc
    for item in results:
        if (item.get("interface") or item.get("name") or "") == service.full_interface:
            return _cumulative(item, service.traffic_calc)
    raise SnapshotUnavailable(
        f"no NfSen row for {service.full_interface}")


def _archive_period(service, anchor_at, reason):
    """Archive the closing period BEFORE any counter is overwritten.

    The window is [old period anchor, reset moment]; a monitor gap
    overlapping it is flagged on the row so a low used_bytes reads as
    possibly-uncounted, never as silently-real zero.
    """
    started = service.period_anchor_at or service.starts_at
    monitor = service.monitor
    gap_start = monitor.degraded_since or monitor.last_gap_started_at
    gap_end = monitor.last_gap_ended_at
    has_gap = bool(gap_start and gap_start <= anchor_at and
                   (gap_end is None or started is None or gap_end >= started))
    return ServicePeriodArchive.objects.create(
        service=service, period_started_at=started,
        period_ended_at=anchor_at, reset_mode=service.reset_mode,
        reason=reason or service.reset_mode,
        monthly_traffic_bytes=service.monthly_traffic_bytes,
        extra_traffic_bytes=service.extra_traffic_bytes,
        used_bytes=service.used_bytes,
        baseline_bytes=service.baseline_bytes,
        last_cumulative_bytes=service.last_cumulative_bytes,
        has_gap=has_gap,
        gap_started_at=gap_start if has_gap else None,
        gap_ended_at=gap_end if has_gap else None)


def reset_traffic(service, anchor_at, baseline=None, reason=""):
    """Reset usage to the default quota and re-anchor collection.

    The closing period is archived first; reset never destroys the
    previous period's consumption history.
    """
    new_baseline = (_snapshot_baseline(service, anchor_at)
                    if baseline is None else baseline)
    _archive_period(service, anchor_at, reason)
    service.baseline_bytes = new_baseline
    service.used_bytes = 0
    service.extra_traffic_bytes = 0
    service.period_anchor_at = anchor_at
    service.period_start = timezone.localtime(anchor_at).date()
    # Last cumulative inside the NEW anchor window is the baseline
    # snapshot itself; keeping the old window's counter would make the
    # collect regression guard reject valid readings after a reset.
    service.last_cumulative_bytes = service.baseline_bytes
    service.save(update_fields=["baseline_bytes", "used_bytes", "extra_traffic_bytes",
                                "period_anchor_at", "period_start",
                                "last_cumulative_bytes", "updated_at"])
    # Limited -> unlimit; expiry-blocked -> unblock. A manual block stays:
    # restore_service would unblock it, so only restore when allowed.
    if service.status == "limited" or (service.status == "blocked" and service.expiry_blocked):
        restore_service(service)
    log("system", "system", f"traffic reset {service.server_name}",
        f"mode={service.reset_mode}")


def _apply_next_period(service):
    service.starts_at = service.next_starts_at or service.ends_at
    service.ends_at = service.next_ends_at
    service.next_starts_at = None
    service.next_ends_at = None
    service.save(update_fields=["starts_at", "ends_at", "next_starts_at",
                                "next_ends_at", "updated_at"])


def renew_service(service, next_starts_at=None, next_ends_at=None, now=None):
    """Register a renewal, or apply it now if the period already ended.

    Returns ("pending"|"applied", execution_or_None). Raises ValueError
    with a field name on invalid dates.
    """
    now = now or timezone.now()
    if service.status in ("ended", "deleted"):
        raise ValueError("status")
    due = service.ends_at
    immediate = due is None or due <= now or service.expiry_blocked
    if immediate:
        start = next_starts_at or now
        end = next_ends_at
        if end is not None and end <= start:
            raise ValueError("next_ends_at")
        # Collect at this moment first; if NfSen does not answer, the
        # renewal is not applied on a guessed baseline.
        baseline = _snapshot_baseline(service, start)
        service.next_starts_at = start
        service.next_ends_at = end
        service.save(update_fields=["next_starts_at", "next_ends_at", "updated_at"])
        _apply_next_period(service)
        reset_traffic(service, start, baseline=baseline, reason="renewal")
        log("system", "system", f"service renewed {service.server_name}",
            f"{start} .. {end}")
        return "applied", None
    start = next_starts_at or due
    end = next_ends_at
    if end is None or end <= start:
        raise ValueError("next_ends_at")
    service.next_starts_at = start
    service.next_ends_at = end
    service.save(update_fields=["next_starts_at", "next_ends_at", "updated_at"])
    log("system", "system", f"renewal registered {service.server_name}",
        f"{start} .. {end}")
    return "pending", None


def update_service_period(service, ends_at, now=None):
    """Admin correction of the CURRENT period end (ends_at), immediate.

    Unlike renew_service this is not a renewal registration: ends_at
    moves right away, even into the past (the expiry tick then blocks
    or applies a still-pending renewal on its next run). A pending
    renewal whose next_ends_at no longer extends beyond the new
    ends_at is superseded and cleared; a renewal ending later stays.
    If the service was expiry-blocked and the new end is in the
    future, the unblock shell runs (restore_service); it stays
    blocked if that shell fails or traffic is exhausted.
    Raises ValueError("status") for ended/deleted services.
    Returns a dict describing what happened.
    """
    now = now or timezone.now()
    if service.status in ("ended", "deleted"):
        raise ValueError("status")
    old_ends = service.ends_at
    cleared = False
    fields = ["ends_at", "updated_at"]
    service.ends_at = ends_at
    if service.next_ends_at is not None and service.next_ends_at <= ends_at:
        service.next_starts_at = None
        service.next_ends_at = None
        cleared = True
        fields += ["next_starts_at", "next_ends_at"]
    service.save(update_fields=fields)
    unblocked = False
    if service.expiry_blocked and ends_at > now:
        restore_service(service)
        service.refresh_from_db()
        unblocked = not service.expiry_blocked and service.status == "active"
    log("system", "system", f"period end updated {service.server_name}",
        f"{old_ends} -> {ends_at}")
    return {"ends_at": ends_at, "pending_renewal_cleared": cleared,
            "unblocked": unblocked}


def _block_at_expiry(service):
    ops = getattr(service.device, "operations", None)
    execution = run_shell_execution(service.device,
                                    ops.block_shell if ops else None,
                                    "block", service=service)
    if _shell_ok(execution):
        service.status = "blocked"
        service.expiry_blocked = True
        service.save(update_fields=["status", "expiry_blocked", "updated_at"])
        log("system", "system", f"service expired, blocked {service.server_name}",
            f"ends_at={service.ends_at}")
    else:
        # Device was not blocked: keep the real status, retry next tick.
        log("system", "system", f"expiry block shell failed {service.server_name}",
            execution.error if execution else "")
    return execution


def process_service_periods(now=None):
    """One tick: Jalali monthly resets + expiry due processing."""
    now = now or timezone.now()
    counts = {"monthly_reset": 0, "billing_reset": 0, "renewed": 0, "blocked": 0}
    month_start = jalali_month_start(timezone.localtime(now).date())
    month_anchor = timezone.make_aware(
        datetime.combine(month_start, time.min), timezone.get_current_timezone())
    monthly = Service.objects.filter(reset_mode="jalali_monthly").exclude(
        status__in=("ended", "deleted")).select_related("device", "monitor")
    for service in monthly:
        if service.period_start != month_start:
            # Anchor date is the month's 1st: collection from that date is
            # exactly the new month, so the baseline is 0.
            reset_traffic(service, month_anchor, baseline=0, reason="jalali_monthly")
            counts["monthly_reset"] += 1
    # Blocked services are due-processed only when a renewal is pending
    # (reset still applies; a manual block itself is never auto-restored).
    from django.db.models import Q
    due = (Service.objects.filter(ends_at__isnull=False, ends_at__lte=now)
           .exclude(status__in=("ended", "deleted"))
           .filter(Q(next_ends_at__isnull=False) | ~Q(status="blocked"))
           .select_related("device", "monitor"))
    for service in due:
        if service.next_ends_at is not None:
            due_at = service.ends_at
            baseline = None
            if service.reset_mode == "billing":
                try:
                    # Collect at the reset moment first, then reset.
                    baseline = _snapshot_baseline(service, due_at)
                except SnapshotUnavailable as exc:
                    # Renewal stays pending; next tick collects again.
                    log("system", "system",
                        f"billing reset postponed {service.server_name}", str(exc))
                    continue
            _apply_next_period(service)
            if service.reset_mode == "billing":
                reset_traffic(service, due_at, baseline=baseline, reason="billing")
                counts["billing_reset"] += 1
            elif service.status == "limited":
                restore_service(service)
            counts["renewed"] += 1
            log("system", "system", f"renewal applied {service.server_name}",
                f"{service.starts_at} .. {service.ends_at}")
        else:
            execution = _block_at_expiry(service)
            if _shell_ok(execution):
                counts["blocked"] += 1
    return counts


def end_service(service):
    """Mark ended and run the teardown shell; deleted only on success."""
    if service.status == "deleted":
        raise ValueError("status")
    if service.status != "ended":
        service.status = "ended"
        service.expiry_blocked = False
        service.save(update_fields=["status", "expiry_blocked", "updated_at"])
    ops = getattr(service.device, "operations", None)
    execution = run_shell_execution(service.device,
                                    ops.ended_shell if ops else None,
                                    "ended", service=service)
    if _shell_ok(execution):
        service.status = "deleted"
        service.save(update_fields=["status", "updated_at"])
        log("system", "system", f"service ended, deleted {service.server_name}", "")
    else:
        log("system", "system", f"ended shell failed {service.server_name}",
            execution.error if execution else "")
    return execution


def manual_reset(service, now=None):
    """Admin manual traffic reset: collect at this moment first, then
    reset to the default quota. Raises SnapshotUnavailable when NfSen
    does not answer (nothing resets), ValueError("status") for
    ended/deleted. Period dates and pending renewal are untouched."""
    if service.status in ("ended", "deleted"):
        raise ValueError("status")
    now = now or timezone.now()
    baseline = _snapshot_baseline(service, now)
    reset_traffic(service, now, baseline=baseline, reason="manual")
    log("system", "system", f"manual traffic reset {service.server_name}",
        f"mode={service.reset_mode}")
    return service
