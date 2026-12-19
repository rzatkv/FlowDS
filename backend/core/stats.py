from datetime import timedelta

from django.db.models import Sum
from django.utils import timezone

from .models import Customer, Service, TrafficPurchase, TrafficSample
from .tasks import jalali_month_start
from .units import GB, UNITS, bytes_to_gb, display


def _entry(name, value):
    amount = int(value or 0)
    return {"name": name or "", "bytes": amount, "gb": bytes_to_gb(amount),
            "display": display(amount)}


def _series(name, data):
    """Bytes kept for compatibility; GB data + decimal unit hint by max."""
    values = [int(v or 0) for v in data]
    peak = max(values) if values else 0
    unit, divisor = next(((u, sz) for u, sz in UNITS if peak >= sz), ("B", 1))
    return {"name": name, "data": values,
            "data_gb": [round(v / GB, 4) for v in values],
            "display_data": [round(v / divisor, 3) for v in values],
            "unit": unit}


def stats_cards():
    services = list(Service.objects.select_related("customer"))
    if services:
        top = max(services, key=lambda s: s.used_bytes)
        low = min(services, key=lambda s: s.used_bytes)
    else:
        top = low = None
    today = timezone.localdate()
    daily = (TrafficSample.objects.filter(sampled_at__date=today)
             .values("service__server_name").annotate(total=Sum("total_bytes")).order_by("-total"))
    daily_list = list(daily)
    buyers = (TrafficPurchase.objects.values("customer__full_name")
              .annotate(total=Sum("bytes")).order_by("-total"))
    buyer = buyers.first()
    return {
        "top_consumer": _entry(top.server_name if top else "", top.used_bytes if top else 0),
        "lowest_consumer": _entry(low.server_name if low else "", low.used_bytes if low else 0),
        "top_daily": _entry(daily_list[0]["service__server_name"], daily_list[0]["total"]) if daily_list else _entry("", 0),
        "lowest_daily": _entry(daily_list[-1]["service__server_name"], daily_list[-1]["total"]) if daily_list else _entry("", 0),
        "top_buyer": _entry(buyer["customer__full_name"], buyer["total"]) if buyer else _entry("", 0),
    }


def chart_data(kind="total", range_key="30d", monitor=None, customer=None, service=None):
    today = timezone.localdate()
    if range_key == "24h":
        start = today - timedelta(days=1)
    elif range_key == "7d":
        start = today - timedelta(days=7)
    elif range_key == "month":
        start = jalali_month_start(today)
    else:
        start = today - timedelta(days=30)
    samples = TrafficSample.objects.filter(sampled_at__date__gte=start)
    if service:
        samples = samples.filter(service_id=service)
    if customer:
        samples = samples.filter(service__customer_id=customer)
    if monitor:
        samples = samples.filter(service__monitor_id=monitor)
    days = []
    day = start
    while day <= today:
        days.append(day)
        day += timedelta(days=1)
    labels = [d.isoformat() for d in days]
    if kind == "monitor":
        series = []
        monitor_ids = samples.values_list("service__monitor_id", "service__monitor__device_name").distinct()
        for mid, mname in monitor_ids:
            per_day = {row["sampled_at__date"]: row["total"] for row in
                       samples.filter(service__monitor_id=mid).values("sampled_at__date")
                       .annotate(total=Sum("total_bytes"))}
            series.append(_series(mname, [per_day.get(d, 0) for d in days]))
        return {"labels": labels, "series": series}
    per_day = {row["sampled_at__date"]: row["total"] for row in
               samples.values("sampled_at__date").annotate(total=Sum("total_bytes"))}
    if kind == "daily":
        data = [int(per_day.get(d, 0)) for d in days]
        return {"labels": labels, "series": [_series("daily", data)]}
    cumulative, running = [], 0
    for d in days:
        running += int(per_day.get(d, 0))
        cumulative.append(running)
    return {"labels": labels, "series": [_series("total", cumulative)]}
