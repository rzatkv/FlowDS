import hashlib
import secrets
from datetime import date

from django.contrib.auth import get_user_model
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from . import nfsen, sshutil
from .common import (AdminLogMixin, StaffPermission, confirm_delete, crud_map,
                     filter_created_between, log, run_initial_or_delete,
                     run_shell_execution, restore_service)
from .crypto import encrypt
from .docs_data import docs_payload, postman_collection
from .messages import error_response, localize_text, ok_detail, request_language, translate
from .names import normalize_customer_name
from .models import (ApiKey, ApiRole, Customer, Device, DeviceOperations, EmailTemplate, Execution,
                     LogEntry, Monitor, Service, Shell, StaffRole, SystemSettings, TerminalLog, TrafficAlert,
                     TrafficPurchase)
from .permissions_catalog import catalog
from .reports import make_api_docs_pdf, make_pdf, make_txt, make_xlsx
from .serializers import (ApiKeySerializer, ApiRoleSerializer, CustomerSerializer, DeviceSerializer,
                          EmailTemplateSerializer, ExecutionSerializer, LogEntrySerializer,
                          MonitorSerializer, ServicePeriodArchiveSerializer, ServiceSerializer, ShellSerializer, StaffRoleSerializer,
                          StaffSerializer, TerminalLogSerializer, TrafficAlertSerializer,
                          TrafficPurchaseSerializer)
from .periods import SnapshotUnavailable, end_service, manual_reset, renew_service
from .shellrules import terminal_blocked, validate_shell
from .stats import chart_data, stats_cards
from .tasks import collect_monitor, jalali_month_start
from .traffic_apply import (ServiceBlockedError, apply_add_traffic,
                            parse_idempotency_key)
from .calendar_fa import format_report_date
from .units import format_traffic, parse_traffic_amount

User = get_user_model()


def _int_param(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _apply_date_filter(request, qs, params):
    """(qs, error_response) — aware datetime bounds, never __date (MySQL
    CONVERT_TZ returns NULL without timezone tables)."""
    try:
        return filter_created_between(qs, params.get("date_from"),
                                      params.get("date_to")), None
    except ValueError as exc:
        return qs, error_response(request, "invalid_date", 400, field=str(exc))


class BaseViewSet(AdminLogMixin, viewsets.ModelViewSet):
    permission_classes = [StaffPermission]

    def get_queryset(self):
        qs = super().get_queryset()
        search = self.request.query_params.get("search", "").strip()
        if search and getattr(self, "search_fields", None):
            query = Q()
            for field in self.search_fields:
                query |= Q(**{f"{field}__icontains": search})
            qs = qs.filter(query)
        ordering = self.request.query_params.get("ordering", "")
        if ordering:
            allowed = {f.name for f in qs.model._meta.fields} | {"id"}
            fields = [f for f in ordering.split(",")
                      if f.lstrip("-") in allowed]
            if fields:
                qs = qs.order_by(*fields)
        return qs


class DashboardView(APIView):
    required_permission = "dashboard.view"
    permission_classes = [StaffPermission]

    def get(self, request):
        cards = stats_cards()
        cards.update({
            "devices": Device.objects.count(), "services": Service.objects.count(),
            "customers": Customer.objects.count(), "monitors": Monitor.objects.count(),
            "active_services": Service.objects.filter(status="active").count(),
        })
        profile = getattr(request.user, "profile", None)
        widgets = profile.dashboard_layout if profile and profile.dashboard_layout else [
            {"id": "cards", "x": 0, "y": 0, "w": 12, "h": 2, "visible": True},
            {"id": "total_chart", "x": 0, "y": 2, "w": 6, "h": 4, "visible": True},
            {"id": "daily_chart", "x": 6, "y": 2, "w": 6, "h": 4, "visible": True},
            {"id": "purchases", "x": 0, "y": 6, "w": 12, "h": 4, "visible": True},
        ]
        return Response({"cards": cards, "widgets": widgets,
                         "charts": {"total": chart_data("total"), "daily": chart_data("daily")}})


class DashboardLayoutView(APIView):
    required_permission = "dashboard.view"
    permission_classes = [StaffPermission]

    def get(self, request):
        profile = getattr(request.user, "profile", None)
        return Response({"widgets": profile.dashboard_layout if profile else []})

    def put(self, request):
        from .views_auth import profile_of
        widgets = request.data.get("widgets", [])
        if not isinstance(widgets, list) or len(widgets) > 100:
            return error_response(request, "validation_error", 400, field="widgets")
        profile = profile_of(request.user)
        profile.dashboard_layout = widgets
        profile.save(update_fields=["dashboard_layout"])
        return Response({"widgets": profile.dashboard_layout})


class DeviceViewSet(BaseViewSet):
    queryset = Device.objects.all().order_by("-created_at")
    serializer_class = DeviceSerializer
    search_fields = ["name", "ip", "hostname", "model"]
    permission_map = crud_map("devices", {"test_connection": "devices.test",
                                          "operations": "devices.manage",
                                          "terminal": "devices.manage"})

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        device = serializer.instance
        test = sshutil.test_and_show_version(device)
        if test["ok"]:
            device.model = test["model"] or device.model
            device.hostname = test["hostname"] or device.hostname
            device.os_version = test["os_version"] or device.os_version
            device.save()
        data = self.get_serializer(device).data
        data["test"] = test
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="test-connection")
    def test_connection(self, request, pk=None):
        device = self.get_object()
        test = sshutil.test_and_show_version(device)
        if test["ok"]:
            device.model = test["model"] or device.model
            device.hostname = test["hostname"] or device.hostname
            device.os_version = test["os_version"] or device.os_version
            device.save()
        log("admin", request.user.username, f"device test {device.name}", str(test["ok"]), request)
        return Response(test)

    @action(detail=True, methods=["get", "put"], url_path="operations")
    def operations(self, request, pk=None):
        device = self.get_object()
        ops, _ = DeviceOperations.objects.get_or_create(device=device)
        fields = ["initial_shell", "block_shell", "limit_shell", "unblock_shell",
                  "unlimit_shell", "ended_shell"]
        if request.method == "PUT":
            for field in fields:
                if field in request.data:
                    shell_id = request.data[field]
                    shell = Shell.objects.filter(pk=shell_id, device=device).first() if shell_id else None
                    if shell_id and not shell:
                        return error_response(request, "shell_wrong_device", 400, field=field)
                    setattr(ops, field, shell)
            ops.save()
            log("admin", request.user.username, f"device operations {device.name}", "", request)
        return Response({f: getattr(ops, f + "_id") for f in fields})

    @action(detail=True, methods=["post"], url_path="terminal")
    def terminal(self, request, pk=None):
        device = self.get_object()
        command = str(request.data.get("command", "")).strip()
        if not SystemSettings.load().terminal_allowed(device):
            TerminalLog.objects.create(device=device, actor=request.user.username, command=command,
                                       output="ترمینال برای این دستگاه غیرفعال است", blocked=True)
            log("terminal", request.user.username, f"terminal disabled {device.name}", command, request)
            detail = translate("terminal_disabled", request_language(request))
            return Response({"ok": False, "output": "", "error": detail, "detail": detail,
                             "code": "terminal_disabled", "blocked": True}, status=403)
        if terminal_blocked(command):
            TerminalLog.objects.create(device=device, actor=request.user.username, command=command,
                                       output="دستور reload مجاز نیست", blocked=True)
            log("terminal", request.user.username, f"terminal blocked {device.name}", command, request)
            detail = translate("terminal_reload_forbidden", request_language(request))
            return Response({"ok": False, "output": "", "error": detail, "detail": detail,
                             "code": "terminal_reload_forbidden", "blocked": True}, status=400)
        result = sshutil.run_terminal_command(device, command)
        TerminalLog.objects.create(device=device, actor=request.user.username, command=command,
                                   output=result["output"], blocked=False)
        log("terminal", request.user.username, f"terminal {device.name}", command, request)
        return Response({**result, "blocked": False})

    def destroy(self, request, *args, **kwargs):
        device = self.get_object()
        error = confirm_delete(request, "confirm_name", device.name)
        if error:
            return error
        if device.services.exists():
            return error_response(request, "resource_in_use", 409)
        return super().destroy(request, *args, **kwargs)


class ShellViewSet(BaseViewSet):
    serializer_class = ShellSerializer
    search_fields = ["name", "body"]
    permission_map = crud_map("shells", {"validate": "shells.view"})

    def get_queryset(self):
        return Shell.objects.filter(device_id=self.kwargs["device_pk"]).order_by("-created_at")

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "device_pk": self.kwargs["device_pk"]}

    def perform_create(self, serializer):
        device = get_object_or_404(Device, pk=self.kwargs["device_pk"])
        serializer.save(device=device)
        log("admin", self.request.user.username, f"create shell {serializer.instance.name}", "", self.request)

    @action(detail=False, methods=["post"], url_path="validate")
    def validate(self, request, device_pk=None):
        result = validate_shell(str(request.data.get("body", "")))
        lang = request_language(request)
        for error in result["errors"]:
            error["reason"], error["code"] = localize_text(error["reason"], lang)
        if result["errors"]:
            result["code"] = result["errors"][0].get("code") or "validation_error"
            result["detail"] = result["errors"][0]["reason"]
        return Response(result)


class ExecutionViewSet(BaseViewSet):
    serializer_class = ExecutionSerializer
    permission_map = {"list": "devices.view", "retrieve": "devices.view"}
    http_method_names = ["get"]

    def get_queryset(self):
        qs = Execution.objects.filter(device_id=self.kwargs["device_pk"]).order_by("-started_at")
        if self.request.query_params.get("status"):
            qs = qs.filter(status=self.request.query_params["status"])
        return qs


def _monitor_error(request, fields, detail, ok_flag=None):
    """Localized monitor field errors; original diagnostic kept for staff."""
    lang = request_language(request)
    localized = {field: [translate("monitor_field_invalid", lang)] for field in (fields or {})}
    body = {"detail": translate("monitor_connection_failed", lang),
            "code": "monitor_connection_failed", "fields": localized,
            "diagnostic": str(detail)[:500]}
    if ok_flag is not None:
        body["ok"] = ok_flag
    return Response(body, status=400)


class MonitorViewSet(BaseViewSet):
    queryset = Monitor.objects.all().order_by("-created_at")
    serializer_class = MonitorSerializer
    search_fields = ["device_name", "nfsen_ip", "nfsen_domain"]
    permission_map = crud_map("monitors", {"test_connection": "monitors.test",
                                           "collect": "monitors.test",
                                           "interfaces": "monitors.view",
                                           "interface_create": "monitors.create",
                                           "interface_update": "monitors.edit",
                                           "interface_delete": "monitors.delete"})

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        monitor = Monitor(**{k: v for k, v in serializer.validated_data.items() if k != "api_key"})
        api_key = serializer.validated_data.get("api_key", "")
        ok, fields, detail = nfsen.test_monitor(monitor, api_key=api_key)
        if not ok:
            return _monitor_error(request, fields, detail)
        monitor.api_key_enc = encrypt(api_key)
        monitor.last_test_ok = True
        monitor.last_test_at = timezone.now()
        monitor.save()
        log("admin", request.user.username, f"create monitor {monitor.device_name}", "", request)
        data = self.get_serializer(monitor).data
        data.update(ok_detail(request, "connection_success"))
        return Response(data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        # Editing connection fields re-tests the NfSen server exactly
        # like create does; a failed test saves nothing.
        partial = kwargs.pop("partial", False)
        monitor = self.get_object()
        serializer = self.get_serializer(monitor, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        connection_changed = bool(data.get("api_key")) or any(
            field in data and data[field] != getattr(monitor, field)
            for field in ("device_name", "nfsen_ip", "nfsen_domain"))
        if connection_changed:
            candidate = Monitor(
                device_name=data.get("device_name", monitor.device_name),
                nfsen_ip=data.get("nfsen_ip", monitor.nfsen_ip),
                nfsen_domain=data.get("nfsen_domain", monitor.nfsen_domain),
                api_key_enc=monitor.api_key_enc)
            ok, fields, detail = nfsen.test_monitor(
                candidate, api_key=data.get("api_key") or None)
            if not ok:
                return _monitor_error(request, fields, detail)
            serializer.save(last_test_ok=True, last_test_at=timezone.now())
        else:
            serializer.save()
        log("admin", request.user.username, f"update monitor {monitor.device_name}", "", request)
        return Response(self.get_serializer(monitor).data)

    @action(detail=True, methods=["post"], url_path="test-connection")
    def test_connection(self, request, pk=None):
        monitor = self.get_object()
        ok, fields, detail = nfsen.test_monitor(monitor)
        monitor.last_test_ok = ok
        monitor.last_test_at = timezone.now()
        monitor.save(update_fields=["last_test_ok", "last_test_at", "updated_at"])
        if ok:
            return Response({"ok": True, **ok_detail(request, "connection_success"),
                             "fields": {}})
        return _monitor_error(request, fields, detail, ok_flag=False)

    @action(detail=True, methods=["post"], url_path="collect")
    def collect(self, request, pk=None):
        """Force collection now, ignoring the collect interval."""
        monitor = self.get_object()
        try:
            result = collect_monitor(monitor)
        except Exception as exc:
            log("admin", request.user.username,
                f"force collect monitor {monitor.device_name} failed", str(exc)[:500], request)
            return error_response(request, "collect_failed", 400, diagnostic=str(exc))
        if not result.get("ok", True):
            # Health gap / failed collect: last good readings were kept
            # and the monitor is degraded; say so instead of success.
            log("admin", request.user.username,
                f"force collect monitor {monitor.device_name} degraded",
                str(result.get("error") or "")[:500], request)
            return error_response(request, "collect_failed", 400,
                                  diagnostic=result.get("error"))
        log("admin", request.user.username,
            f"force collect monitor {monitor.device_name}",
            f"{result.get('updated', 0)}/{result.get('services', 0)} services", request)
        return Response({"ok": True, **ok_detail(request, "collect_success"), **result})

    # --- Monitor control: proxy the NfSen server interface list/CRUD ---
    # The NfSen API key stays server-side; staff JWT + monitors.*
    # permissions gate every call, and each change (or failure) is
    # written to the admin history (LogEntry kind="admin").

    def _interface_proxy(self, request, monitor, action_name, label,
                         status_code, data, success_statuses=(200, 201)):
        if status_code in success_statuses:
            log("admin", request.user.username,
                f"monitor interface {action_name} {monitor.device_name} {label}",
                "", request)
            return Response(data, status=status_code)
        detail = nfsen._server_detail(status_code, data)
        log("admin", request.user.username,
            f"monitor interface {action_name} {monitor.device_name} {label} failed",
            detail, request)
        return Response(
            {"detail": detail, "code": "nfsen_interface_error",
             "fields": {}, "diagnostic": detail},
            status=status_code if 400 <= status_code < 600 else 502)

    @staticmethod
    def _interface_payload(request, fields):
        data = request.data if isinstance(request.data, dict) else {}
        return {field: data[field] for field in fields if field in data}

    def interfaces(self, request, pk=None):
        monitor = self.get_object()
        status_code, data = nfsen.list_interfaces(monitor)
        if status_code != 200:
            detail = nfsen._server_detail(status_code, data)
            return Response(
                {"detail": detail, "code": "nfsen_interface_error",
                 "fields": {}, "diagnostic": detail},
                status=status_code if 400 <= status_code < 600 else 502)
        body = dict(data) if isinstance(data, dict) else {"interfaces": data}
        body.setdefault("interfaces", [])
        body["monitor"] = {"id": monitor.id, "device_name": monitor.device_name}
        return Response(body)

    def interface_create(self, request, pk=None):
        monitor = self.get_object()
        payload = self._interface_payload(
            request, ("ifindex", "interface_name", "router_name", "description"))
        label = (f"{payload.get('interface_name', '')} "
                 f"ifindex={payload.get('ifindex', '')}").strip()
        status_code, data = nfsen.create_interface(monitor, payload)
        return self._interface_proxy(request, monitor, "create", label,
                                     status_code, data)

    def interface_update(self, request, pk=None, ifindex=None):
        monitor = self.get_object()
        payload = self._interface_payload(
            request, ("interface_name", "description", "new_ifindex",
                      "new_router_name", "router_name"))
        changes = ", ".join(f"{k}={v}" for k, v in payload.items())
        label = f"ifindex={ifindex}" + (f" ({changes})" if changes else "")
        status_code, data = nfsen.update_interface(monitor, ifindex, payload)
        return self._interface_proxy(request, monitor, "update", label,
                                     status_code, data)

    def interface_delete(self, request, pk=None, ifindex=None):
        monitor = self.get_object()
        data_in = request.data if isinstance(request.data, dict) else {}
        router_name = (data_in.get("router_name")
                       or request.query_params.get("router_name") or None)
        name = data_in.get("interface_name") or ""
        label = (f"{name} ifindex={ifindex}").strip()
        status_code, data = nfsen.delete_interface(monitor, ifindex, router_name)
        return self._interface_proxy(request, monitor, "delete", label,
                                     status_code, data)

    def destroy(self, request, *args, **kwargs):
        monitor = self.get_object()
        error = confirm_delete(request, "confirm_name", monitor.device_name)
        if error:
            return error
        if monitor.services.exists():
            return error_response(request, "resource_in_use", 409)
        return super().destroy(request, *args, **kwargs)


class CustomerViewSet(BaseViewSet):
    queryset = Customer.objects.all().order_by("-created_at")
    serializer_class = CustomerSerializer
    search_fields = ["customer_code", "full_name", "company_name", "email", "phone"]
    permission_map = crud_map("customers", {"preview_name": "customers.view"})

    @action(detail=False, methods=["post"], url_path="preview-name")
    def preview_name(self, request):
        """English spelling preview for the customer form (no save)."""
        return Response({"full_name": normalize_customer_name(request.data.get("full_name", ""))})

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("active_only") in ("1", "true"):
            qs = qs.filter(services__status="active").distinct()
        has_company = self.request.query_params.get("has_company")
        if has_company in ("1", "true"):
            qs = qs.exclude(company_name="")
        elif has_company in ("0", "false"):
            qs = qs.filter(company_name="")
        return qs

    def destroy(self, request, *args, **kwargs):
        customer = self.get_object()
        error = confirm_delete(request, "confirm_code", customer.customer_code)
        if error:
            return error
        return super().destroy(request, *args, **kwargs)


class ServiceViewSet(BaseViewSet):
    queryset = Service.objects.select_related("device", "monitor", "customer").order_by("-created_at")
    serializer_class = ServiceSerializer
    search_fields = ["service_code", "server_name", "ip_addresses", "interface_name"]
    permission_map = crud_map("services", {"add_traffic": "services.add_traffic",
                                           "renew": "services.edit",
                                           "reset_traffic": "services.control",
                                           "period_archives": "services.view",
                                           "end": "services.control"})

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.query_params.get("status"):
            qs = qs.filter(status=self.request.query_params["status"])
        elif self.action == "list":
            # Deleted services leave the default list; the status filter
            # still reaches them.
            qs = qs.exclude(status="deleted")
        for param, field in (("device", "device_id"), ("monitor", "monitor_id"),
                             ("customer", "customer_id")):
            if self.request.query_params.get(param):
                value = _int_param(self.request.query_params[param])
                qs = qs.filter(**{field: value}) if value is not None else qs.none()
        return qs

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        service = serializer.save(period_start=jalali_month_start())
        server_name = service.server_name
        execution = run_initial_or_delete(service)
        if execution.status == "failed":
            log("admin", request.user.username, f"create service {server_name} failed",
                execution.error, request)
            response = error_response(request, "initial_operation_failed", 400,
                                      diagnostic=execution.error or execution.log)
            response.data["initial_execution"] = ExecutionSerializer(execution).data
            return response
        log("admin", request.user.username, f"create service {server_name}", "", request)
        data = self.get_serializer(service).data
        data["initial_execution"] = ExecutionSerializer(execution).data
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="renew")
    def renew(self, request, pk=None):
        from django.utils.dateparse import parse_datetime
        service = self.get_object()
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
        log("admin", request.user.username, f"renew service {service.server_name}",
            result, request)
        data = self.get_serializer(service).data
        data["renewal"] = result
        return Response(data)

    @action(detail=True, methods=["get"], url_path="period-archives")
    def period_archives(self, request, pk=None):
        """Closed traffic periods of this service, newest first.

        Reset archives the previous period instead of destroying it,
        so prior consumption (and any gap flag) stays visible.
        """
        service = self.get_object()
        rows = service.period_archives.all()[:60]
        return Response({"results": ServicePeriodArchiveSerializer(rows, many=True).data})

    @action(detail=True, methods=["post"], url_path="reset-traffic")
    def reset_traffic(self, request, pk=None):
        service = self.get_object()
        try:
            manual_reset(service)
        except ValueError:
            return error_response(request, "validation_error", 400, field="status")
        except SnapshotUnavailable as exc:
            return error_response(request, "collect_failed", 502, diagnostic=str(exc))
        log("admin", request.user.username,
            f"manual reset {service.server_name}", "", request)
        return Response(self.get_serializer(service).data)

    @action(detail=True, methods=["post"], url_path="end")
    def end(self, request, pk=None):
        service = self.get_object()
        try:
            execution = end_service(service)
        except ValueError:
            return error_response(request, "validation_error", 400, field="status")
        log("admin", request.user.username, f"end service {service.server_name}",
            execution.status, request)
        data = self.get_serializer(service).data
        data["execution"] = ExecutionSerializer(execution).data
        if execution.status == "failed":
            data["detail"] = execution.error or execution.log
            return Response(data, status=status.HTTP_400_BAD_REQUEST)
        return Response(data)

    @action(detail=True, methods=["post"], url_path="add-traffic")
    def add_traffic(self, request, pk=None):
        service = self.get_object()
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
                added_by=request.user.username, source="admin",
                idempotency_key=key)
        except ServiceBlockedError:
            return error_response(request, "service_blocked", 400)
        if conflict:
            return error_response(request, "idempotency_conflict", 409,
                                  field="idempotency_key")
        service.refresh_from_db()
        restore_service(service)
        if created:
            log("admin", request.user.username, f"add traffic {service.server_name}", str(amount), request)
        return Response(TrafficPurchaseSerializer(purchase).data,
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    def destroy(self, request, *args, **kwargs):
        service = self.get_object()
        error = confirm_delete(request, "confirm_server_name", service.server_name)
        if error:
            return error
        return super().destroy(request, *args, **kwargs)


class TrafficPurchaseViewSet(BaseViewSet):
    queryset = TrafficPurchase.objects.select_related("service", "customer").order_by("-created_at")
    serializer_class = TrafficPurchaseSerializer
    search_fields = ["service__server_name", "service__service_code", "added_by"]
    permission_map = {"list": "purchases.view", "retrieve": "purchases.view"}
    http_method_names = ["get"]

    def get_queryset(self):
        qs = super().get_queryset()
        p = self.request.query_params
        for param, field in (("service", "service_id"), ("customer", "customer_id")):
            if p.get(param):
                value = _int_param(p[param])
                qs = qs.filter(**{field: value}) if value is not None else qs.none()
        try:
            qs = filter_created_between(qs, p.get("date_from"), p.get("date_to"))
        except ValueError as exc:
            from rest_framework.exceptions import ValidationError
            raise ValidationError({str(exc): ["invalid_date"]}) from None
        return qs


class TrafficAlertViewSet(BaseViewSet):
    queryset = TrafficAlert.objects.all().order_by("percent")
    serializer_class = TrafficAlertSerializer
    search_fields = ["action"]
    permission_map = crud_map("alerts")


class EmailTemplateViewSet(BaseViewSet):
    queryset = EmailTemplate.objects.all().order_by("-created_at")
    serializer_class = EmailTemplateSerializer
    search_fields = ["name", "subject"]
    permission_map = crud_map("email_templates")

    def destroy(self, request, *args, **kwargs):
        template = self.get_object()
        error = confirm_delete(request, "confirm_name", template.name)
        if error:
            return error
        return super().destroy(request, *args, **kwargs)


class ApiRoleViewSet(BaseViewSet):
    queryset = ApiRole.objects.all().order_by("-created_at")
    serializer_class = ApiRoleSerializer
    search_fields = ["name"]
    permission_map = crud_map("api_roles")

    def destroy(self, request, *args, **kwargs):
        role = self.get_object()
        error = confirm_delete(request, "confirm_name", role.name)
        if error:
            return error
        return super().destroy(request, *args, **kwargs)


class ApiKeyViewSet(BaseViewSet):
    queryset = ApiKey.objects.select_related("role").order_by("-created_at")
    serializer_class = ApiKeySerializer
    search_fields = ["name", "role__name"]
    permission_map = crud_map("api_keys")

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        raw_key = "flowds_" + secrets.token_urlsafe(32)
        instance = ApiKey.objects.create(
            name=serializer.validated_data["name"], role=serializer.validated_data["role"],
            expires_at=serializer.validated_data.get("expires_at"),
            key_hash=hashlib.sha256(raw_key.encode()).hexdigest(), key_enc=encrypt(raw_key))
        log("admin", request.user.username, f"create api key {instance.name}", "", request)
        return Response(self.get_serializer(instance).data, status=status.HTTP_201_CREATED)

    def destroy(self, request, *args, **kwargs):
        key = self.get_object()
        error = confirm_delete(request, "confirm_name", key.name)
        if error:
            return error
        return super().destroy(request, *args, **kwargs)


class StaffViewSet(BaseViewSet):
    queryset = User.objects.all().order_by("-date_joined")
    serializer_class = StaffSerializer
    search_fields = ["username", "email"]
    permission_map = crud_map("staff")

    def destroy(self, request, *args, **kwargs):
        user = self.get_object()
        error = confirm_delete(request, "confirm_username", user.username)
        if error:
            return error
        if user.is_superuser and not request.user.is_superuser:
            return error_response(request, "permission_denied", 403)
        if user.is_superuser and user.is_active and not User.objects.filter(
                is_superuser=True, is_active=True).exclude(pk=user.pk).exists():
            return error_response(request, "last_superuser", 409)
        return super().destroy(request, *args, **kwargs)


class StaffRoleViewSet(BaseViewSet):
    queryset = StaffRole.objects.all().order_by("-created_at")
    serializer_class = StaffRoleSerializer
    search_fields = ["name"]
    permission_map = crud_map("staff_roles")

    def destroy(self, request, *args, **kwargs):
        role = self.get_object()
        error = confirm_delete(request, "confirm_name", role.name)
        if error:
            return error
        return super().destroy(request, *args, **kwargs)


class StatsCardsView(APIView):
    required_permission = "stats.view"
    permission_classes = [StaffPermission]

    def get(self, request):
        return Response(stats_cards())


class StatsChartsView(APIView):
    required_permission = "stats.view"
    permission_classes = [StaffPermission]

    def get(self, request):
        p = request.query_params
        return Response(chart_data(kind=p.get("kind", "total"), range_key=p.get("range", "30d"),
                                   monitor=p.get("monitor"), customer=p.get("customer"),
                                   service=p.get("service")))


class PermissionsCatalogView(APIView):
    permission_classes = [StaffPermission]

    def get(self, request):
        return Response(catalog())


class LogsView(APIView):
    required_permission = "logs.view"
    permission_classes = [StaffPermission]
    kind = "system"

    def get(self, request):
        from .pagination import StandardPagination
        search = request.query_params.get("search", "")
        if self.kind == "terminal":
            qs = TerminalLog.objects.select_related("device").order_by("-created_at")
            if search:
                qs = qs.filter(Q(command__icontains=search) | Q(actor__icontains=search)
                               | Q(device__name__icontains=search))
            serializer_cls = TerminalLogSerializer
        else:
            qs = LogEntry.objects.filter(kind=self.kind).order_by("-created_at")
            if search:
                qs = qs.filter(Q(action__icontains=search) | Q(actor__icontains=search)
                               | Q(detail__icontains=search))
            serializer_cls = LogEntrySerializer
        qs, error = _apply_date_filter(request, qs, request.query_params)
        if error:
            return error
        paginator = StandardPagination()
        page = paginator.paginate_queryset(qs, request)
        return paginator.get_paginated_response(serializer_cls(page, many=True).data)


def _report_lang(value):
    """Reports/docs PDF exist in fa/en; the other 6 UI languages fall back to en."""
    return "fa" if value == "fa" else "en"


def _report_response(fmt, lang, title_fa, title_en, headers_fa, headers_en, rows):
    title = title_fa if lang == "fa" else title_en
    headers = headers_fa if lang == "fa" else headers_en
    if fmt == "xlsx":
        content, ctype, ext = make_xlsx(title_en, headers, rows), \
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"
    elif fmt == "txt":
        content, ctype, ext = make_txt(title, headers, rows), "text/plain; charset=utf-8", "txt"
    else:
        content, ctype, ext = make_pdf(title, headers, rows, lang), "application/pdf", "pdf"
    response = HttpResponse(content, content_type=ctype)
    response["Content-Disposition"] = f'attachment; filename="{title_en.replace(" ", "-")}.{ext}"'
    return response


class CustomersReportView(APIView):
    required_permission = "reports.view"
    permission_classes = [StaffPermission]

    def get(self, request):
        p = request.query_params
        qs = Customer.objects.all().order_by("customer_code")
        if p.get("active_only") in ("1", "true"):
            qs = qs.filter(services__status="active").distinct()
        qs, error = _apply_date_filter(request, qs, p)
        if error:
            return error
        lang = _report_lang(p.get("lang", "fa"))
        rows = [[c.customer_code, c.full_name, c.company_name, c.email, c.phone,
                 c.services.count(),
                 format_traffic(sum(s.used_bytes for s in c.services.all()), lang),
                 format_report_date(c.created_at, lang)] for c in qs]
        return _report_response(p.get("format", "pdf"), lang,
                                "گزارش مشتریان", "Customers Report",
                                ["شناسه مشتری", "نام و نام خانوادگی", "نام شرکت", "ایمیل", "شماره همراه",
                                 "تعداد سرویس", "مصرف ترافیک (GiB)", "تاریخ ثبت (شمسی)"],
                                ["Customer Code", "Full Name", "Company", "Email", "Phone", "Services",
                                 "Used Traffic (B/MiB/GiB/TiB)", "Created (Gregorian)"], rows)


class ServicesReportView(APIView):
    required_permission = "reports.view"
    permission_classes = [StaffPermission]

    def get(self, request):
        p = request.query_params
        qs = Service.objects.select_related("customer", "device", "monitor").order_by("service_code")
        if p.get("active_only") in ("1", "true"):
            qs = qs.filter(status="active")
        qs, error = _apply_date_filter(request, qs, p)
        if error:
            return error
        lang = _report_lang(p.get("lang", "fa"))
        rows = [[s.service_code, s.server_name, s.customer.full_name if s.customer else "",
                 s.full_interface, f"{s.bandwidth_mbps}m", format_traffic(s.total_bytes, lang),
                 format_traffic(s.used_bytes, lang), format_traffic(s.remaining_bytes, lang),
                 s.percent_used, s.status, format_report_date(s.created_at, lang)] for s in qs]
        return _report_response(p.get("format", "pdf"), lang,
                                "گزارش سرویس‌ها", "Services Report",
                                ["شناسه سرویس", "نام سرور", "مشتری", "اینترفیس", "پهنای باند",
                                 "کل ترافیک (GiB)", "مصرف (GiB)",
                                 "باقی‌مانده (GiB)", "درصد مصرف", "وضعیت", "تاریخ ثبت (شمسی)"],
                                ["Service Code", "Server", "Customer", "Interface", "Bandwidth",
                                 "Total Traffic (B/MiB/GiB/TiB)", "Used (B/MiB/GiB/TiB)", "Remaining (B/MiB/GiB/TiB)",
                                 "Percent", "Status", "Created (Gregorian)"], rows)


class ApiDocsView(APIView):
    permission_classes = [StaffPermission]

    def get(self, request):
        return Response(docs_payload())


class ApiDocsPostmanView(APIView):
    permission_classes = [StaffPermission]

    def get(self, request):
        import json
        response = HttpResponse(json.dumps(postman_collection(), ensure_ascii=False, indent=2),
                                content_type="application/json")
        response["Content-Disposition"] = 'attachment; filename="flowds-postman.json"'
        return response


class ApiDocsPdfView(APIView):
    required_permission = "reports.view"
    permission_classes = [StaffPermission]

    def get(self, request):
        lang = _report_lang(request.query_params.get("lang", "fa"))
        content = make_api_docs_pdf(docs_payload(), lang)
        response = HttpResponse(content, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="FlowDS-api-docs-{lang}.pdf"'
        return response
