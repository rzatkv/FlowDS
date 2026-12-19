"""Celery tasks: monitor collection, Jalali monthly reset, alert evaluation."""
import logging
from datetime import date, timedelta

import jdatetime
from celery import shared_task
from django.core.mail import send_mail
from django.utils import timezone

from . import nfsen
from .common import log, restore_service, run_shell_execution
from .models import AlertFiring, Monitor, Service, SystemSettings, TrafficAlert, TrafficSample
from .sms import render_template, send_sms

logger = logging.getLogger(__name__)


def jalali_month_start(today=None):
    today = today or timezone.localdate()
    j = jdatetime.date.fromgregorian(date=today)
    return jdatetime.date(j.year, j.month, 1).togregorian()


def collect_monitor(monitor):
    services = list(Service.objects.filter(monitor=monitor).select_related("device", "customer"))
    if not services:
        monitor.last_collected_at = timezone.now()
        monitor.save(update_fields=["last_collected_at"])
        return {"services": 0, "updated": 0,
                "last_collected_at": monitor.last_collected_at.isoformat()}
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
    monitor.last_collected_at = timezone.now()
    monitor.save(update_fields=["last_collected_at"])
    log("system", "system", f"collect monitor {monitor.device_name}", f"{len(services)} services")
    return {"services": len(services), "updated": updated,
            "last_collected_at": monitor.last_collected_at.isoformat()}


@shared_task
def collect_monitor_task(monitor_id):
    monitor = Monitor.objects.get(pk=monitor_id)
    return collect_monitor(monitor)


@shared_task
def collect_due_monitors():
    now = timezone.now()
    due = []
    for monitor in Monitor.objects.all():
        if (monitor.last_collected_at is None or
                monitor.last_collected_at + timedelta(minutes=monitor.collect_interval_minutes) <= now):
            due.append(monitor.id)
            collect_monitor_task.delay(monitor.id)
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
            if alert.device_operation and alert.action in ("limit", "block"):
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
