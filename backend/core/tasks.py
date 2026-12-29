"""Celery tasks: monitor collection, Jalali monthly reset, alert evaluation."""
import logging
from datetime import datetime, time, timedelta

from celery import shared_task
from django.core.cache import cache
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from . import nfsen
from .common import _shell_ok, enforce_traffic_limit, log, run_shell_execution
from .models import AlertFiring, Monitor, Service, SystemSettings, TrafficAlert, TrafficSample
from .monitor_health import evaluate_health, mark_degraded, mark_recovered
from .periods import (NO_COLLECT_STATUSES, anchor_date, jalali_month_start,
                      process_service_periods, reset_traffic)
from .emailing import send_email
from .sms import render_template, send_sms

logger = logging.getLogger(__name__)

__all__ = ["jalali_month_start", "collect_monitor", "collect_monitor_task",
           "collect_due_monitors", "monthly_reset", "process_periods_task",
           "evaluate_alerts", "evaluate_alerts_now"]


def collect_monitor(monitor, claimed_at=None):
    """Collect one monitor.

    The interval is anchored to the moment collection is dispatched/started
    (``claimed_at``), never to when it finishes: anchoring to the finish time
    made the real period = collect duration + interval (+ beat granularity),
    so a 3-minute interval collected roughly every 9 minutes. A per-monitor
    lock also stops duplicate/overlapping collections of the same monitor,
    whose late finishes kept pushing the next due time further out.

    Gap prevention: NfSen /health is checked first. On a health gap /
    nfcapd down / unreachable health, or a failed collect, the monitor
    is marked degraded, the last good readings and the success anchor
    (``last_collected_at``) are kept untouched — usage is never
    silently counted as zero — and the scheduler retries in one minute
    instead of waiting the full interval. Disk-critical alone still
    collects (data is valid) but marks degraded so the admin is warned
    before the disk fills. Regressed (cumulative went backwards) or
    missing NfSen rows likewise keep the last good reading per service.
    """
    anchor = claimed_at or timezone.now()
    lock_key = f"flowds:collect:{monitor.id}"
    if not cache.add(lock_key, "1", timeout=900):
        last = monitor.last_collected_at or anchor
        return {"ok": True, "services": 0, "updated": 0, "skipped": True,
                "degraded": monitor.collect_degraded,
                "last_collected_at": last.isoformat()}
    try:
        monitor.refresh_from_db()
        monitor.last_collect_attempt_at = timezone.now()
        monitor.save(update_fields=["last_collect_attempt_at", "updated_at"])
        health = evaluate_health(monitor)
        if health["blocking"]:
            mark_degraded(monitor, health["reason"], health=health)
            return {"ok": False, "services": 0, "updated": 0,
                    "degraded": True, "error": health["reason"],
                    "last_collected_at": (monitor.last_collected_at.isoformat()
                                          if monitor.last_collected_at else None)}
        # No collection for blocked/ended/deleted/inactive services;
        # limited services DO collect (their usage keeps counting).
        services = list(Service.objects.filter(monitor=monitor)
                        .exclude(status__in=NO_COLLECT_STATUSES)
                        .select_related("device", "customer"))
        # Usage counts from each service's period anchor date; group the
        # NfSen batch query by anchor date. used = cumulative - baseline
        # (baseline snapshot taken when the anchor last moved), so usage
        # from before a reset never resurrects.
        by_anchor = {}
        for service in services:
            by_anchor.setdefault(anchor_date(service), []).append(service)
        fetched = []  # (start_date, group, by_iface); fetch all before applying any
        try:
            for start_date, group in by_anchor.items():
                interfaces = sorted({s.full_interface for s in group})
                results = nfsen.collect_batch(
                    monitor, interfaces, start_date.isoformat(),
                    timezone.localdate().isoformat())
                by_iface = {}
                for item in results:
                    name = item.get("interface") or item.get("name") or ""
                    by_iface[name] = item
                fetched.append((start_date, group, by_iface))
        except Exception as exc:
            reason = f"جمع‌آوری از سرور NfSen ناموفق بود: {exc}"
            mark_degraded(monitor, reason, health=health)
            return {"ok": False, "services": len(services), "updated": 0,
                    "degraded": True, "error": reason,
                    "last_collected_at": (monitor.last_collected_at.isoformat()
                                          if monitor.last_collected_at else None)}
        updated = 0
        problems = []
        for start_date, group, by_iface in fetched:
            for service in group:
                item = by_iface.get(service.full_interface)
                if not item:
                    problems.append(
                        f"برای سرویس {service.server_name} ردیفی از NfSen نیامد")
                    continue
                upload = int(item.get("upload_bytes") or 0)
                download = int(item.get("download_bytes") or 0)
                total = int(item.get("total_bytes") or upload + download)
                cumulative = {"download": download, "upload": upload,
                              "both": total}[service.traffic_calc]
                if service.reset_mode == "jalali_monthly" and \
                        service.period_start and \
                        service.period_start < start_date:
                    # New Jalali month reached collect before the period
                    # tick: archive + reset first (never silently drop
                    # the previous period), then count the new month.
                    month_anchor = timezone.make_aware(
                        datetime.combine(start_date, time.min),
                        timezone.get_current_timezone())
                    reset_traffic(service, month_anchor, baseline=0,
                                  reason="jalali_monthly")
                # Consumption ACCUMULATES in the FlowDS DB: each collect
                # adds only the delta since the last raw cumulative.
                # The period total is never recomputed from NfSen raw
                # files, so deleted/gap files can never decrease the
                # counter — a backwards raw reading adds zero, flags
                # degraded, and rebases the raw marker so genuinely
                # new traffic after the deletion still counts.
                raw_marker = service.last_cumulative_bytes
                if raw_marker == 0 and service.used_bytes == 0 and \
                        service.baseline_bytes:
                    # First collect after a pre-accumulation reset whose
                    # baseline snapshot was never mirrored to the marker.
                    raw_marker = service.baseline_bytes
                delta = cumulative - raw_marker
                if delta < 0:
                    problems.append(
                        f"خوانش خام سرویس {service.server_name} از NfSen "
                        "عقب‌گرد داشت (فایل داده حذف شده یا گپ است)؛ "
                        "مصرف ثبت‌شده نگه داشته شد")
                    delta = 0
                updated += 1
                service.used_bytes += delta
                service.last_cumulative_bytes = cumulative
                service.period_start = start_date
                service.save(update_fields=["used_bytes",
                                            "last_cumulative_bytes",
                                            "period_start", "updated_at"])
                TrafficSample.objects.create(service=service, upload_bytes=upload,
                                             download_bytes=download, total_bytes=total,
                                             used_bytes=service.used_bytes)
        if services and updated == 0:
            reason = "؛ ".join(problems) or "جمع‌آوری از سرور NfSen نتیجه‌ای نداشت"
            mark_degraded(monitor, reason, health=health)
            return {"ok": False, "services": len(services), "updated": 0,
                    "degraded": True, "error": reason,
                    "last_collected_at": (monitor.last_collected_at.isoformat()
                                          if monitor.last_collected_at else None)}
        # Success (possibly partial): only now does the success anchor move.
        monitor.last_collected_at = anchor
        monitor.save(update_fields=["last_collected_at", "updated_at"])
        limited = sum(1 for service in services if enforce_traffic_limit(service))
        log("system", "system", f"collect monitor {monitor.device_name}",
            f"{len(services)} services, {limited} limited at 100%")
        degraded_reason = health["reason"] if health["degraded"] else ""
        if problems:
            degraded_reason = "؛ ".join(
                part for part in (degraded_reason, "؛ ".join(problems)) if part)
        if degraded_reason:
            mark_degraded(monitor, degraded_reason, health=health)
        else:
            mark_recovered(monitor, health=health)
        return {"ok": True, "services": len(services), "updated": updated,
                "limited": limited, "degraded": bool(degraded_reason),
                "error": degraded_reason or None,
                "last_collected_at": anchor.isoformat()}
    finally:
        cache.delete(lock_key)


# Per-task time limits (soft = exception inside the task, hard = worker
# child killed and respawned). No task may pin its worker thread
# forever on a hung SSH/SMTP/NfSen call:
#   dispatch tick: a cheap query; 10s is already generous, and ticks
#     queued behind a hung one expire (expires=2) instead of bursting.
#   collection: NfSen batch HTTP timeout is 300s, plus a limit shell
#     (SSH) per service that hit 100%; 900s matches the collect lock.
#   alerts / monthly reset: an SSH shell + SMTP (15s) + SMS (15s) per
#     firing service, so allow a long round — on their own queue it
#     can no longer delay dispatch or collection either way.
@shared_task(soft_time_limit=840, time_limit=900)
def collect_monitor_task(monitor_id, claimed_at=None):
    monitor = Monitor.objects.get(pk=monitor_id)
    anchor = parse_datetime(claimed_at) if isinstance(claimed_at, str) else claimed_at
    return collect_monitor(monitor, claimed_at=anchor)


@shared_task(soft_time_limit=10, time_limit=15)
def collect_due_monitors():
    now = timezone.now()
    due = []
    for monitor in Monitor.objects.all():
        interval = timedelta(minutes=max(1, monitor.collect_interval_minutes or 1))
        if monitor.collect_degraded:
            # Degraded/failed monitor retries on the next minute tick
            # instead of waiting the full collect interval, so a gap is
            # closed as soon as NfSen recovers.
            last_attempt = monitor.last_collect_attempt_at
            if last_attempt is not None and \
                    now < last_attempt + timedelta(minutes=1):
                continue
            anchor = now
        elif monitor.last_collected_at is None:
            # Never collected successfully: dispatch now, but a claim
            # younger than one interval means a round is already in
            # flight (its failure would flip the monitor to degraded).
            last_attempt = monitor.last_collect_attempt_at
            if last_attempt is not None and now - last_attempt < interval:
                continue
            anchor = now
        else:
            due_at = monitor.last_collected_at + interval
            if due_at > now:
                continue
            if monitor.last_collect_attempt_at is not None and \
                    monitor.last_collect_attempt_at >= due_at:
                continue  # this cycle is already claimed / in flight
            # Anchor to the exact due time, not to "now": claiming at now
            # added the beat tick's sub-second lateness to every cycle, so
            # the period drifted past the admin's exact interval. Only a
            # monitor that missed a whole cycle or more re-anchors to now
            # (one catch-up collection, never a burst).
            anchor = due_at if now - due_at < interval else now
        # Claim this cycle atomically at dispatch time via the attempt
        # timestamp: the success anchor (last_collected_at) only moves
        # when a collect actually succeeds, and a second beat tick
        # cannot enqueue a duplicate while this one is still running.
        claimed = Monitor.objects.filter(
            pk=monitor.pk,
            last_collect_attempt_at=monitor.last_collect_attempt_at,
        ).update(last_collect_attempt_at=anchor)
        if not claimed:
            continue
        try:
            collect_monitor_task.delay(monitor.id, anchor.isoformat())
        except Exception as exc:
            # Broker hiccup at dispatch: undo the claim so the next
            # 1-second tick retries this monitor instead of silently
            # losing a whole interval, and keep dispatching the rest.
            Monitor.objects.filter(
                pk=monitor.pk, last_collect_attempt_at=anchor,
            ).update(last_collect_attempt_at=monitor.last_collect_attempt_at)
            logger.warning("collect dispatch failed for monitor %s: %s",
                           monitor.id, exc)
            continue
        due.append(monitor.id)
    return {"due": due}


@shared_task(soft_time_limit=1740, time_limit=1800)
def process_periods_task():
    """Every-minute tick: Jalali monthly resets, billing reset at ends_at,
    renewal application and expiry auto-block (exact datetime, Tehran)."""
    return process_service_periods()


@shared_task(soft_time_limit=1740, time_limit=1800)
def monthly_reset():
    # Kept for compatibility; the period tick covers the monthly reset.
    result = process_service_periods()
    return {"reset": result["monthly_reset"]}


def evaluate_alerts_now():
    # Safety net, independent of alert configuration: any active service
    # at/over 100% is limited now (collection also enforces immediately).
    for service in Service.objects.filter(status="active").select_related("device"):
        enforce_traffic_limit(service)
    settings = SystemSettings.load()
    fired = 0
    period_key = jalali_month_start().isoformat()
    for alert in TrafficAlert.objects.filter(enabled=True).select_related("email_template"):
        for service in (Service.objects.exclude(status__in=NO_COLLECT_STATUSES)
                        .select_related("device", "customer", "monitor")):
            if service.percent_used < alert.percent:
                # Condition cleared (usage dropped / period reset /
                # renewal): re-arm so the NEXT crossing alerts again.
                # While usage stays at/above the threshold the existing
                # AlertFiring row blocks every repeat check, so the
                # alert email/SMS is sent once per crossing, never
                # spammed on each collection cycle.
                AlertFiring.objects.filter(
                    alert=alert, service=service, period_key=period_key).delete()
                continue
            _, created = AlertFiring.objects.get_or_create(
                alert=alert, service=service, period_key=period_key)
            if not created:
                continue
            fired += 1
            # %percentage% is the alert threshold itself (80), not the
            # raw actual usage float at crossing (80.65978411663072).
            values = {"servername": service.server_name, "percentage": alert.percent,
                      "clientname": service.customer.full_name if service.customer else ""}
            target = "limited" if alert.action == "limit" else "blocked"
            if alert.device_operation and alert.action in ("limit", "block") \
                    and service.status != target:
                ops = getattr(service.device, "operations", None)
                shell = None
                if ops:
                    shell = ops.limit_shell if alert.action == "limit" else ops.block_shell
                execution = run_shell_execution(service.device, shell, alert.action,
                                                service=service)
                if not _shell_ok(execution):
                    # Device was not limited/blocked: keep the real status
                    # and un-record the firing so it retries next round.
                    AlertFiring.objects.filter(alert=alert, service=service,
                                               period_key=period_key).delete()
                    fired -= 1
                    log("system", "system",
                        f"traffic alert {alert.percent}% shell failed",
                        f"{service.server_name}: {execution.error}")
                    continue
                service.status = target
                service.save(update_fields=["status", "updated_at"])
            if alert.send_email and alert.email_template and service.customer and service.customer.email:
                subject = render_template(alert.email_template.subject, values)
                body = render_template(alert.email_template.body_html, values)
                send_email(subject or "FlowDS", body, [service.customer.email],
                           html_message=body, source="traffic_alert")
            if alert.send_sms and service.customer and service.customer.phone:
                text = render_template(settings.sms_template, values)
                send_sms(service.customer.phone, text, source="traffic_alert")
            log("system", "system", f"traffic alert {alert.percent}%", service.server_name)
    return {"fired": fired}


@shared_task(soft_time_limit=1740, time_limit=1800)
def evaluate_alerts():
    return evaluate_alerts_now()


@shared_task(soft_time_limit=1740, time_limit=1800)
def rollup_traffic_task():
    """Daily 03:30 Tehran: compact raw samples -> hourly/daily, prune
    only verified days. Consumption totals are never deleted."""
    from .rollup import rollup_and_prune
    return rollup_and_prune()
