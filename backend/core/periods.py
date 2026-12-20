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
NfSen answers whole days, so when the anchor moves we snapshot the
cumulative counter as baseline_bytes and collection reports
cumulative-from-anchor-date minus baseline (floored at 0), so pre-reset
usage can never resurrect after a reset.
"""
import logging
from datetime import datetime, time

import jdatetime
from django.utils import timezone

from . import nfsen
from .common import _shell_ok, log, restore_service, run_shell_execution
from .models import Service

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
        return jalali_month_start()
    anchor = service.period_anchor_at or service.starts_at or service.created_at
    return timezone.localtime(anchor).date() if anchor else timezone.localdate()


def _cumulative(item, calc):
    upload = int(item.get("upload_bytes") or 0)
    download = int(item.get("download_bytes") or 0)
    total = int(item.get("total_bytes") or upload + download)
    return {"download": download, "upload": upload, "both": total}[calc]


def _snapshot_baseline(service, new_anchor_at):
    """Cumulative counter to subtract after the anchor moves to new_anchor_at.

    Asks NfSen for the cumulative from the new anchor's local date (same
    day: includes pre-reset traffic of that day, exactly what must be
    excluded). Falls back to the last collected cumulative when the
    anchor date is unchanged, else 0, if NfSen is unreachable.
    """
    new_date = timezone.localtime(new_anchor_at).date()
    try:
        results = nfsen.collect_batch(service.monitor, [service.full_interface],
                                      new_date.isoformat(),
                                      timezone.localdate().isoformat())
        for item in results:
            if (item.get("interface") or item.get("name") or "") == service.full_interface:
                return _cumulative(item, service.traffic_calc)
    except Exception as exc:
        logger.warning("baseline snapshot failed for %s: %s", service.server_name, exc)
    if anchor_date(service) == new_date:
        return service.last_cumulative_bytes
    return 0


def reset_traffic(service, anchor_at, baseline=None):
    """Reset usage to the default quota and re-anchor collection."""
    service.baseline_bytes = (_snapshot_baseline(service, anchor_at)
                              if baseline is None else baseline)
    service.used_bytes = 0
    service.extra_traffic_bytes = 0
    service.period_anchor_at = anchor_at
    service.period_start = timezone.localtime(anchor_at).date()
    service.save(update_fields=["baseline_bytes", "used_bytes", "extra_traffic_bytes",
                                "period_anchor_at", "period_start", "updated_at"])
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
        service.next_starts_at = start
        service.next_ends_at = end
        service.save(update_fields=["next_starts_at", "next_ends_at", "updated_at"])
        _apply_next_period(service)
        reset_traffic(service, start)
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
            reset_traffic(service, month_anchor, baseline=0)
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
            _apply_next_period(service)
            if service.reset_mode == "billing":
                reset_traffic(service, due_at)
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
