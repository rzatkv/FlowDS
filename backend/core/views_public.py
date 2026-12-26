import hashlib

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .common import (_shell_ok, log, run_initial_or_delete, run_shell_execution,
                     restore_service, control_service)
from .messages import error_response
from .models import ApiKey, Customer, Device, Monitor, Service, TrafficPurchase
from .periods import (SnapshotUnavailable, end_service, renew_service,
                      update_service_period)
from .pagination import StandardPagination
from .serializers import (CustomerSerializer, ExecutionSerializer,
                          PublicDeviceSerializer, PublicMonitorSerializer,
                          ServicePeriodArchiveSerializer, ServiceSerializer, TrafficPurchaseSerializer)
from .stats import chart_data
from .throttling import PublicApiRateThrottle
from .traffic_apply import (ServiceBlockedError, apply_add_traffic,
                            parse_idempotency_key)
from .tasks import jalali_month_start
from .units import bytes_to_gb, display as traffic_display, parse_traffic_amount


class ApiKeyAuthentication:
    """Public web-service auth: Authorization: Bearer <token> only."""
    def authenticate(self, request):
        header = request.headers.get("Authorization", "")
        raw = header[7:].strip() if header[:7].lower() == "bearer " else ""
        if not raw:
            return None
        key = ApiKey.objects.select_related("role").filter(
            key_hash=hashlib.sha256(raw.encode()).hexdigest()).first()
        if not key:
            return None
        if key.expires_at and key.expires_at < timezone.now():
            return None
        key.last_used_at = timezone.now()
        key.save(update_fields=["last_used_at"])
        request.api_key = key
        return (key, raw)

    def authenticate_header(self, request):
        return "Bearer"


class PublicView(APIView):
    authentication_classes = [ApiKeyAuthentication]
    permission_classes = [permissions.AllowAny]
    throttle_classes = [PublicApiRateThrottle]
    required_api_permission = None

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        key = getattr(request, "api_key", None)
        if key is None:
            from rest_framework.exceptions import AuthenticationFailed
            raise AuthenticationFailed("کلید وب سرویس نامعتبر است")
        log("api", key.name, f"{request.method} {request.path}", "", request)
        code = self.required_api_permission
        if code and code not in (key.role.permissions or []):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("دسترسی این کلید کافی نیست")

    def paginate(self, request, qs, serializer_cls):
        paginator = StandardPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(serializer_cls(page, many=True).data)


class PublicDevicesView(PublicView):
    """Read-only device list so API clients can find the numeric
    ``device`` id create-service requires. Gated by the existing
    ``services.read`` permission (the API catalog has no separate
    devices/monitors read code); safe fields only, never IP/SSH
    details or credentials."""
    required_api_permission = "services.read"

    def get(self, request):
        qs = Device.objects.all().order_by("id")
        if request.query_params.get("search"):
            s = request.query_params["search"]
            qs = (qs.filter(name__icontains=s) | qs.filter(model__icontains=s)
                  | qs.filter(hostname__icontains=s))
        return self.paginate(request, qs, PublicDeviceSerializer)


class PublicMonitorsView(PublicView):
    """Read-only monitor list so API clients can find the numeric
    ``monitor`` id create-service requires. Gated by the existing
    ``services.read`` permission; safe fields only, never the NfSen
    IP/domain or its API key."""
    required_api_permission = "services.read"

    def get(self, request):
        qs = Monitor.objects.all().order_by("id")
        if request.query_params.get("search"):
            qs = qs.filter(device_name__icontains=request.query_params["search"])
        return self.paginate(request, qs, PublicMonitorSerializer)


class PublicCustomersView(PublicView):
    def get(self, request):
        self.required_api_permission = "customers.read"
        self.initial_permission_check(request)
        qs = Customer.objects.all().order_by("-created_at")
        if request.query_params.get("search"):
            s = request.query_params["search"]
            qs = qs.filter(full_name__icontains=s) | qs.filter(customer_code__icontains=s)
        return self.paginate(request, qs, CustomerSerializer)

    def post(self, request):
        self.required_api_permission = "customers.write"
        self.initial_permission_check(request)
        serializer = CustomerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def initial_permission_check(self, request):
        key = request.api_key
        if self.required_api_permission not in (key.role.permissions or []):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("دسترسی این کلید کافی نیست")


def _normalize_phone(value):
    """Latin digits, no spaces: Persian/Arabic digits become 0-9 and
    every whitespace character is removed, on both sides of a lookup."""
    digits = str(value or "").translate(
        str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
    return "".join(digits.split())


class PublicCustomerExistsView(PublicView):
    """Check whether a customer exists, by exactly one exact lookup:
    ``customer_code`` (exact), ``email`` (case-insensitive, stripped)
    or ``phone`` (exact after digit/space normalization). The answer
    carries only id/customer_code/full_name -- never email, phone or
    company -- and an absent customer is ``exists: false``, not 404."""
    required_api_permission = "customers.read"

    def get(self, request):
        lookups = ("customer_code", "email", "phone")
        given = [name for name in lookups if name in request.query_params]
        if len(given) != 1 or len(request.query_params.getlist(given[0])) != 1 \
                or not request.query_params[given[0]].strip():
            return error_response(request, "customer_lookup_invalid", 400)
        name, value = given[0], request.query_params[given[0]]
        if name == "customer_code":
            customer = Customer.objects.filter(customer_code=value).first()
        elif name == "email":
            customer = Customer.objects.filter(
                email__iexact=value.strip()).order_by("id").first()
        else:
            wanted = _normalize_phone(value)
            customer = next(
                (row for row in Customer.objects.exclude(phone="")
                 .order_by("id").only("id", "customer_code", "full_name", "phone")
                 if _normalize_phone(row.phone) == wanted), None)
        if customer is None:
            return Response({"exists": False, "customer": None})
        return Response({"exists": True, "customer": {
            "id": customer.id, "customer_code": customer.customer_code,
            "full_name": customer.full_name}})


class PublicCustomerDetailView(PublicView):
    required_api_permission = "customers.write"

    def patch(self, request, customer_code):
        customer = get_object_or_404(Customer, customer_code=customer_code)
        serializer = CustomerSerializer(customer, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class PublicServicesView(PublicView):
    def get(self, request):
        PublicCustomersView.initial_permission_check(
            type("X", (), {"required_api_permission": "services.read"})(), request)
        qs = Service.objects.select_related("customer", "device", "monitor").order_by("-created_at")
        if request.query_params.get("customer"):
            qs = qs.filter(customer__customer_code=request.query_params["customer"])
        if request.query_params.get("status"):
            qs = qs.filter(status=request.query_params["status"])
        else:
            qs = qs.exclude(status="deleted")
        return self.paginate(request, qs, ServiceSerializer)

    def post(self, request):
        PublicCustomersView.initial_permission_check(
            type("X", (), {"required_api_permission": "services.write"})(), request)
        serializer = ServiceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = serializer.save(period_start=jalali_month_start())
        execution = run_initial_or_delete(service)
        if execution.status == "failed":
            response = error_response(request, "initial_operation_failed", 400,
                                      diagnostic=execution.error or execution.log)
            response.data["initial_execution"] = ExecutionSerializer(execution).data
            return response
        data = ServiceSerializer(service).data
        data["initial_execution"] = ExecutionSerializer(execution).data
        return Response(data, status=status.HTTP_201_CREATED)


class PublicServiceDetailView(PublicView):
    required_api_permission = "services.write"

    def patch(self, request, service_code):
        service = get_object_or_404(Service, service_code=service_code)
        serializer = ServiceSerializer(service, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class PublicServiceUsageView(PublicView):
    """Focused read-only usage object for one service (services.read).

    Deleted services still return their last usage, consistent with
    PATCH detail lookup by service_code (get_object_or_404, no status
    filter); only an unknown code is 404.
    """
    required_api_permission = "services.read"

    def get(self, request, service_code):
        service = get_object_or_404(
            Service.objects.select_related("monitor"), service_code=service_code)
        data = ServiceSerializer(service).data
        extra = service.extra_traffic_bytes
        total = service.total_bytes
        return Response({
            "service_code": service.service_code,
            "status": service.status,
            "traffic_calc": service.traffic_calc,
            "monthly_traffic_bytes": service.monthly_traffic_bytes,
            "monthly_traffic_gb": data["monthly_traffic_gb"],
            "monthly_display": data["monthly_display"],
            "extra_traffic_bytes": extra,
            "extra_traffic_gb": bytes_to_gb(extra),
            "extra_display": traffic_display(extra),
            "total_bytes": total,
            "total_gb": bytes_to_gb(total),
            "total_display": traffic_display(total),
            "used_bytes": service.used_bytes,
            "used_gb": data["used_gb"],
            "used_display": data["used_display"],
            "remaining_bytes": service.remaining_bytes,
            "remaining_gb": data["remaining_gb"],
            "remaining_display": data["remaining_display"],
            "percent_used": service.percent_used,
            "reset_mode": service.reset_mode,
            "starts_at": data["starts_at"],
            "ends_at": data["ends_at"],
            "period_start": data["period_start"],
            "monitor_last_collected_at": (
                service.monitor.last_collected_at.isoformat()
                if service.monitor and service.monitor.last_collected_at else None),
            "updated_at": data["updated_at"],
            "period_archives": ServicePeriodArchiveSerializer(
                service.period_archives.all()[:60], many=True).data,
        })


class PublicAddTrafficView(PublicView):
    required_api_permission = "services.add_traffic"

    def post(self, request, service_code):
        service = get_object_or_404(Service, service_code=service_code)
        amount, error_field = parse_traffic_amount(request.data)
        if error_field:
            return error_response(request, "traffic_amount_invalid", 400, field=error_field)
        key, key_invalid = parse_idempotency_key(request)
        if key_invalid:
            return error_response(request, "idempotency_key_invalid", 400,
                                  field="idempotency_key")
        try:
            purchase, created, conflict = apply_add_traffic(
                service, amount, note=str(request.data.get("note", "")),
                added_by=request.api_key.name, source="api",
                idempotency_key=key)
        except ServiceBlockedError:
            return error_response(request, "service_blocked", 400)
        if conflict:
            return error_response(request, "idempotency_conflict", 409,
                                  field="idempotency_key")
        service.refresh_from_db()
        restore_service(service)
        return Response(TrafficPurchaseSerializer(purchase).data,
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class PublicChartsView(PublicView):
    required_api_permission = "charts.read"

    def get(self, request):
        p = request.query_params
        service_id = customer_id = None
        if p.get("service"):
            svc = Service.objects.filter(service_code=p["service"]).first()
            service_id = svc.id if svc else -1
        if p.get("customer"):
            cust = Customer.objects.filter(customer_code=p["customer"]).first()
            customer_id = cust.id if cust else -1
        return Response(chart_data(kind=p.get("kind", "total"), range_key=p.get("range", "30d"),
                                   service=service_id, customer=customer_id))


class PublicPurchasesView(PublicView):
    required_api_permission = "purchases.read"

    def get(self, request):
        qs = TrafficPurchase.objects.select_related("service", "customer").order_by("-created_at")
        if request.query_params.get("service"):
            qs = qs.filter(service__service_code=request.query_params["service"])
        if request.query_params.get("customer"):
            qs = qs.filter(customer__customer_code=request.query_params["customer"])
        return self.paginate(request, qs, TrafficPurchaseSerializer)


class _PublicControlView(PublicView):
    required_api_permission = "services.control"
    action = "limit"

    def post(self, request, service_code):
        service = get_object_or_404(Service, service_code=service_code)
        if self.action in ("limit", "block"):
            execution = control_service(service, self.action)
        else:
            # manual restore only when traffic is available, and only
            # from the matching state (unlimit must not clear a block)
            expected = "limited" if self.action == "unlimit" else "blocked"
            if service.status == "active":
                return Response({"service_code": service.service_code,
                                 "status": service.status,
                                 "execution_status": "skipped"})
            if service.status != expected:
                return error_response(request, "validation_error", 400)
            if service.total_bytes and service.used_bytes >= service.total_bytes:
                return error_response(request, "traffic_exhausted", 400)
            ops = getattr(service.device, "operations", None)
            shell = None
            if ops:
                shell = ops.unlimit_shell if self.action == "unlimit" else ops.unblock_shell
            execution = run_shell_execution(service.device, shell, self.action, service=service)
            if _shell_ok(execution):
                service.status = "active"
                service.expiry_blocked = False
                service.save(update_fields=["status", "expiry_blocked", "updated_at"])
        log("api", request.api_key.name, f"{self.action} {service.server_name}", execution.status, request)
        return Response({"service_code": service.service_code, "status": service.status,
                         "execution_status": execution.status})


class PublicLimitServiceView(_PublicControlView):
    action = "limit"


class PublicBlockServiceView(_PublicControlView):
    action = "block"


class PublicUnlimitServiceView(_PublicControlView):
    action = "unlimit"


class PublicUnblockServiceView(_PublicControlView):
    action = "unblock"


class PublicRenewServiceView(PublicView):
    """Register the next period (renewal) or apply it if already expired.

    Body: {next_starts_at, next_ends_at} ISO datetimes. Registering a
    renewal never moves the current due reset/block at ends_at.
    """
    required_api_permission = "services.write"

    def post(self, request, service_code):
        from django.utils.dateparse import parse_datetime
        service = get_object_or_404(Service, service_code=service_code)
        starts = parse_datetime(str(request.data.get("next_starts_at") or "")) \
            if request.data.get("next_starts_at") else None
        ends = parse_datetime(str(request.data.get("next_ends_at") or "")) \
            if request.data.get("next_ends_at") else None
        if request.data.get("next_starts_at") and starts is None:
            return error_response(request, "invalid_date", 400, field="next_starts_at")
        if request.data.get("next_ends_at") and ends is None:
            return error_response(request, "invalid_date", 400, field="next_ends_at")
        if starts is not None and timezone.is_naive(starts):
            starts = timezone.make_aware(starts, timezone.get_current_timezone())
        if ends is not None and timezone.is_naive(ends):
            ends = timezone.make_aware(ends, timezone.get_current_timezone())
        try:
            result, _ = renew_service(service, starts, ends)
        except ValueError as exc:
            return error_response(request, "validation_error", 400, field=str(exc))
        except SnapshotUnavailable as exc:
            return error_response(request, "collect_failed", 502, diagnostic=str(exc))
        log("api", request.api_key.name, f"renew {service.server_name}", result, request)
        data = ServiceSerializer(service).data
        data["renewal"] = result
        return Response(data)


class PublicPeriodServiceView(PublicView):
    """Admin correction of the current period end, effective immediately.

    Body: {ends_at} ISO datetime. Unlike renew, ends_at moves now
    (WHMCS next-due-date edits sync through here). A pending renewal
    ending at or before the new ends_at is cleared; an expiry-blocked
    service with a future ends_at is unblocked. Ended/deleted -> 400.
    """
    required_api_permission = "services.write"

    def patch(self, request, service_code):
        from django.utils.dateparse import parse_datetime
        service = get_object_or_404(Service, service_code=service_code)
        raw = request.data.get("ends_at")
        ends = parse_datetime(str(raw)) if raw else None
        if ends is None:
            return error_response(request, "invalid_date", 400, field="ends_at")
        if timezone.is_naive(ends):
            ends = timezone.make_aware(ends, timezone.get_current_timezone())
        try:
            result = update_service_period(service, ends)
        except ValueError as exc:
            return error_response(request, "validation_error", 400, field=str(exc))
        log("api", request.api_key.name,
            f"period {service.server_name}", str(ends), request)
        data = ServiceSerializer(service).data
        data["pending_renewal_cleared"] = result["pending_renewal_cleared"]
        data["unblocked"] = result["unblocked"]
        return Response(data)


class PublicEndServiceView(PublicView):
    """End a service: teardown shell runs, success -> status deleted."""
    required_api_permission = "services.control"

    def post(self, request, service_code):
        service = get_object_or_404(Service, service_code=service_code)
        try:
            execution = end_service(service)
        except ValueError:
            return error_response(request, "validation_error", 400, field="status")
        log("api", request.api_key.name, f"end {service.server_name}",
            execution.status, request)
        body = {"service_code": service.service_code, "status": service.status,
                "execution_status": execution.status}
        if execution.status == "failed":
            body["detail"] = execution.error or execution.log
            return Response(body, status=status.HTTP_400_BAD_REQUEST)
        return Response(body)
