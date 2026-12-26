from datetime import datetime, time, timedelta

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
    """Bytes kept for compatibility; exact GiB data + binary unit hint by max."""
    values = [int(v or 0) for v in data]
    peak = max(values) if values else 0
    unit, divisor = next(((u, sz) for u, sz in UNITS if peak >= sz), ("B", 1))
    return {"name": name, "data": values,
            "data_gb": [v / GB for v in values],
            "display_data": [round(v / divisor, 2) for v in values],
            "unit": unit}


def _day_bounds(day):
    """Aware [start, end) datetimes for a local calendar day.

    Never use ``__date`` lookups here: on MySQL they compile to CONVERT_TZ,
    which returns NULL when the server has no timezone tables loaded, so
    every chart point silently became 0 on the production server while
    used_bytes (7.7 GiB) was correct. Plain datetime ranges work everywhere.
    """
    tz = timezone.get_current_timezone()
    start = timezone.make_aware(datetime.combine(day, time.min), tz)
    return start, start + timedelta(days=1)


def _sample_value(service, upload, download, total, used=0):
    """The bytes a service counts, per its traffic_calc method — the same
    value collect stores in used_bytes. Charts/cards must not silently
    use upload+download for a download-only service.

    Accumulated DB usage wins when present: raw NfSen cumulative drops
    when raw files are deleted, and ریز مصرف must not follow it down.
    Legacy samples (used=0) fall back to the raw cumulative."""
    if used:
        return int(used)
    if service is None:
        return int(total or 0)
    return {"download": int(download or 0), "upload": int(upload or 0),
            "both": int(total or 0)}.get(service.traffic_calc, int(total or 0))


def _daily_deltas(samples, days, services_by_id=None):
    """Per-day consumed bytes from cumulative month-total samples.

    Each collect stores the month-to-date cumulative total, so summing
    samples (the old code) multiplied usage by the number of collects.
    Daily usage is the rise of each service's daily maximum; a drop
    (monthly reset) counts the new maximum itself.
    Returns {service_id: [delta per day]}.
    """
    start = days[0]
    services_by_id = services_by_id or {}
    per_service = {}
    for service_id, sampled_at, upload, download, total, used in samples:
        total = _sample_value(services_by_id.get(service_id), upload, download, total, used)
        day = timezone.localtime(sampled_at).date()
        entry = per_service.setdefault(service_id, {"before": None, "max": {}})
        if day < start:
            entry["before"] = total if entry["before"] is None else max(entry["before"], total)
        else:
            entry["max"][day] = max(entry["max"].get(day, 0), total)
    result = {}
    for service_id, entry in per_service.items():
        deltas, prev = [], entry["before"]
        for day in days:
            peak = entry["max"].get(day)
            if peak is None:
                deltas.append(0)
                continue
            if prev is None:
                deltas.append(peak)
            elif peak >= prev:
                deltas.append(peak - prev)
            else:
                deltas.append(peak)
            prev = peak
        result[service_id] = deltas
    return result


def _filtered_services(monitor=None, customer=None, service=None):
    qs = Service.objects.all()
    for value, field in ((service, "id"), (customer, "customer_id"),
                         (monitor, "monitor_id")):
        if value:
            try:
                qs = qs.filter(**{field: int(value)})
            except (TypeError, ValueError):
                return qs.none()
    return qs


def stats_cards():
    services = list(Service.objects.select_related("customer"))
    if services:
        top = max(services, key=lambda s: s.used_bytes)
        low = min(services, key=lambda s: s.used_bytes)
    else:
        top = low = None
    today = timezone.localdate()
    start_dt, end_dt = _day_bounds(today)
    # Baseline: samples from the previous 31 days give yesterday's maximum.
    samples = TrafficSample.objects.filter(
        sampled_at__gte=start_dt - timedelta(days=31), sampled_at__lt=end_dt,
    ).values_list("service_id", "sampled_at", "upload_bytes",
                  "download_bytes", "total_bytes", "used_bytes")
    deltas = _daily_deltas(samples, [today], {s.id: s for s in services})
    names = {s.id: s.server_name for s in services}
    daily_list = sorted(
        ((names.get(sid, ""), d[0]) for sid, d in deltas.items() if d[0] > 0),
        key=lambda row: -row[1])
    if not daily_list and services and top.used_bytes:
        # Collected usage exists but no sample today: still show it.
        daily_list = [(top.server_name, top.used_bytes)]
    buyers = (TrafficPurchase.objects.values("customer__full_name")
              .annotate(total=Sum("bytes")).order_by("-total"))
    buyer = buyers.first()
    return {
        "top_consumer": _entry(top.server_name if top else "", top.used_bytes if top else 0),
        "lowest_consumer": _entry(low.server_name if low else "", low.used_bytes if low else 0),
        "top_daily": _entry(daily_list[0][0], daily_list[0][1]) if daily_list else _entry("", 0),
        "lowest_daily": _entry(daily_list[-1][0], daily_list[-1][1]) if daily_list else _entry("", 0),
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
    days = []
    day = start
    while day <= today:
        days.append(day)
        day += timedelta(days=1)
    labels = [d.isoformat() for d in days]
    services = list(_filtered_services(monitor, customer, service)
                    .select_related("monitor"))
    service_ids = [s.id for s in services]
    start_dt, _ = _day_bounds(start)
    _, end_dt = _day_bounds(today)
    samples = TrafficSample.objects.filter(
        service_id__in=service_ids,
        sampled_at__gte=start_dt - timedelta(days=31), sampled_at__lt=end_dt,
    ).values_list("service_id", "sampled_at", "upload_bytes",
                  "download_bytes", "total_bytes", "used_bytes")
    deltas = _daily_deltas(samples, days, {s.id: s for s in services})
    if not any(any(d) for d in deltas.values()):
        # No samples in range (e.g. collected before samples existed):
        # plot current used_bytes on today so the graph is never empty
        # while real consumption exists.
        if any(s.used_bytes for s in services):
            # Per service, so kind=monitor groups each monitor's own usage.
            deltas = {}
            for s in services:
                fallback = [0] * len(days)
                fallback[-1] = s.used_bytes
                deltas[s.id] = fallback

    def total_deltas(ids):
        return [sum(deltas.get(sid, [0] * len(days))[i] for sid in ids)
                for i in range(len(days))]

    if kind == "monitor":
        by_monitor = {}
        for s in services:
            by_monitor.setdefault(
                (s.monitor_id, s.monitor.device_name if s.monitor else ""), []
            ).append(s.id)
        series = [_series(name, total_deltas(ids))  # per-day, never cumulative
                  for (_mid, name), ids in by_monitor.items()]
        return {"labels": labels, "series": series}
    daily = total_deltas(service_ids)
    if kind == "daily":
        return {"labels": labels, "series": [_series("daily", daily)]}
    return {"labels": labels, "series": [_series("total", daily)]}  # per-day total
