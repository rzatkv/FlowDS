"""Celery tasks: monitor collection, Jalali monthly reset, alert evaluation."""
import logging
from datetime import date, timedelta

import jdatetime
from celery import shared_task
from django.core.cache import cache
from django.core.mail import send_mail
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from . import nfsen
from .common import enforce_traffic_limit, log, restore_service, run_shell_execution
from .models import AlertFiring, Monitor, Service, SystemSettings, TrafficAlert, TrafficSample
from .sms import render_template, send_sms

logger = logging.getLogger(__name__)


def jalali_month_start(today=None):
    today = today or timezone.localdate()
    j = jdatetime.date.fromgregorian(date=today)
    return jdatetime.date(j.year, j.month, 1).togregorian()


def collect_monitor(monitor, claimed_at=None):
    """Collect one monitor.

    The interval is anchored to the moment collection is dispatched/started
    (``claimed_at``), never to when it finishes: anchoring to the finish time
    made the real period = collect duration + interval (+ beat granularity),
    so a 3-minute interval collected roughly every 9 minutes. A per-monitor
    lock also stops duplicate/overlapping collections of the same monitor,
    whose late finishes kept pushing the next due time further out.
    """
    anchor = claimed_at or timezone.now()
    lock_key = f"flowds:collect:{monitor.id}"
    if not cache.add(lock_key, "1", timeout=900):
        last = monitor.last_collected_at or anchor
        return {"services": 0, "updated": 0, "skipped": True,
                "last_collected_at": last.isoformat()}
    try:
        monitor.last_collected_at = anchor
        monitor.save(update_fields=["last_collected_at"])
        services = list(Service.objects.filter(monitor=monitor).select_related("device", "customer"))
        if not services:
            return {"services": 0, "updated": 0,
                    "last_collected_at": anchor.isoformat()}
        interfaces = sorted({s.full_interface for s in services})
        month_start = jalali_month_start()
        results = nfsen.collect_batch(monitor, interfaces, month_start.isoformat(),
                                      timezone.localdate().isoformat())
        by_iface = {}
        for item in results:
            name = item.get("interface") or item.get("name") or ""
            by_iface[name] = item
        updated = 0
        for service in services:
            item = by_iface.get(service.full_interface)
            if not item:
                continue
            updated += 1
            upload = int(item.get("upload_bytes") or 0)
            download = int(item.get("download_bytes") or 0)
            total = int(item.get("total_bytes") or upload + download)
            used = {"download": download, "upload": upload, "both": total}[service.traffic_calc]
            service.used_bytes = used
            if not service.period_start:
                service.period_start = month_start
            service.save(update_fields=["used_bytes", "period_start", "updated_at"])
            TrafficSample.objects.create(service=service, upload_bytes=upload,
                                         download_bytes=download, total_bytes=total)
        limited = sum(1 for service in services if enforce_traffic_limit(service))
        log("system", "system", f"collect monitor {monitor.device_name}",
            f"{len(services)} services, {limited} limited at 100%")
        return {"services": len(services), "updated": updated, "limited": limited,
                "last_collected_at": anchor.isoformat()}
    finally:
        cache.delete(lock_key)


@shared_task
def collect_monitor_task(monitor_id, claimed_at=None):
    monitor = Monitor.objects.get(pk=monitor_id)
    anchor = parse_datetime(claimed_at) if isinstance(claimed_at, str) else claimed_at
    return collect_monitor(monitor, claimed_at=anchor)


@shared_task
def collect_due_monitors():
    now = timezone.now()
    due = []
    for monitor in Monitor.objects.all():
        interval = timedelta(minutes=monitor.collect_interval_minutes)
        if monitor.last_collected_at is None:
            anchor = now
        else:
            due_at = monitor.last_collected_at + interval
            if due_at > now:
                continue
            # Anchor to the exact due time, not to "now": claiming at now
            # added the beat tick's sub-second lateness to every cycle, so
            # the period drifted past the admin's exact interval. Only a
            # monitor that missed a whole cycle or more re-anchors to now
            # (one catch-up collection, never a burst).
            anchor = due_at if now - due_at < interval else now
        # Claim this cycle atomically at dispatch time: the next collection
        # is due exactly one interval after this anchor, and a second beat
        # tick cannot enqueue a duplicate while this one is still running.
        claimed = Monitor.objects.filter(
            pk=monitor.pk, last_collected_at=monitor.last_collected_at,
        ).update(last_collected_at=anchor)
        if claimed:
            due.append(monitor.id)
            collect_monitor_task.delay(monitor.id, anchor.isoformat())
    return {"due": due}


@shared_task
def monthly_reset():
    today = timezone.localdate()
    j = jdatetime.date.fromgregorian(date=today)
    if j.day != 1:
        return {"reset": 0}
    count = 0
    for service in Service.objects.filter(reset_monthly=True):
        if service.period_start != today:
            service.used_bytes = 0
            service.extra_traffic_bytes = 0
            service.period_start = today
            service.save()
            restore_service(service)
            count += 1
    log("system", "system", "monthly reset", str(count))
    return {"reset": count}


def evaluate_alerts_now():
    # Safety net, independent of alert configuration: any active service
    # at/over 100% is limited now (collection also enforces immediately).
    for service in Service.objects.filter(status="active").select_related("device"):
        enforce_traffic_limit(service)
    settings = SystemSettings.load()
    fired = 0
    period_key = jalali_month_start().isoformat()
    for alert in TrafficAlert.objects.filter(enabled=True).select_related("email_template"):
        for service in Service.objects.select_related("device", "customer", "monitor"):
            if service.percent_used < alert.percent:
                continue
            _, created = AlertFiring.objects.get_or_create(
                alert=alert, service=service, period_key=period_key)
            if not created:
                continue
            fired += 1
            values = {"servername": service.server_name, "percentage": service.percent_used,
                      "clientname": service.customer.full_name if service.customer else ""}
            target = "limited" if alert.action == "limit" else "blocked"
            if alert.device_operation and alert.action in ("limit", "block") \
                    and service.status != target:
                ops = getattr(service.device, "operations", None)
                shell = None
                if ops:
                    shell = ops.limit_shell if alert.action == "limit" else ops.block_shell
                run_shell_execution(service.device, shell, alert.action, service=service)
                service.status = "limited" if alert.action == "limit" else "blocked"
                service.save(update_fields=["status", "updated_at"])
            if alert.send_email and alert.email_template and service.customer and service.customer.email:
                subject = render_template(alert.email_template.subject, values)
                body = render_template(alert.email_template.body_html, values)
                try:
                    send_mail(subject or "FlowDS", body, None, [service.customer.email],
                              html_message=body)
                except Exception as exc:
                    logger.warning("alert email failed: %s", exc)
            if alert.send_sms and service.customer and service.customer.phone:
                text = render_template(settings.sms_template, values)
                send_sms(service.customer.phone, text)
            log("system", "system", f"traffic alert {alert.percent}%", service.server_name)
    return {"fired": fired}


@shared_task
def evaluate_alerts():
    return evaluate_alerts_now()
