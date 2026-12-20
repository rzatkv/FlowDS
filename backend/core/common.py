import hashlib
import hmac
import secrets
from datetime import datetime, time, timedelta

from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import permissions
from rest_framework.response import Response

from . import sshutil
from .messages import error_response
from .models import Execution, LogEntry, OtpCode
from .shellrules import render_shell


def client_ip(request):
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    return (forwarded.split(",")[0].strip() if forwarded else request.META.get("REMOTE_ADDR", ""))[:64]


def log(kind, actor, action, detail="", request=None):
    return LogEntry.objects.create(kind=kind, actor=str(actor)[:255], action=str(action)[:512],
                                   detail=str(detail)[:4000],
                                   ip=client_ip(request) if request is not None else "")


class StaffPermission(permissions.BasePermission):
    """Fine-grained staff permission: view.permission_map[action] -> code."""
    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.is_superuser:
            return True
        code = getattr(view, "permission_map", {}).get(getattr(view, "action", None))
        if code is None:
            code = getattr(view, "required_permission", None)
        if code is None:
            return True
        profile = getattr(user, "profile", None)
        return bool(profile and code in profile.permission_codes())


def crud_map(prefix, extra=None):
    mapping = {"list": f"{prefix}.view", "retrieve": f"{prefix}.view", "create": f"{prefix}.create",
               "update": f"{prefix}.edit", "partial_update": f"{prefix}.edit", "destroy": f"{prefix}.delete"}
    if extra:
        mapping.update(extra)
    return mapping


class AdminLogMixin:
    def perform_create(self, serializer):
        super().perform_create(serializer)
        log("admin", self.request.user.username, f"create {self.__class__.__name__}",
            getattr(serializer.instance, "pk", ""), self.request)

    def perform_update(self, serializer):
        super().perform_update(serializer)
        log("admin", self.request.user.username, f"update {self.__class__.__name__}",
            getattr(serializer.instance, "pk", ""), self.request)

    def perform_destroy(self, instance):
        log("admin", self.request.user.username, f"delete {self.__class__.__name__}",
            getattr(instance, "pk", ""), self.request)
        super().perform_destroy(instance)


def confirm_delete(request, field, expected):
    value = (request.data or {}).get(field, "") if hasattr(request, "data") else ""
    if str(value) != str(expected):
        return error_response(request, "delete_confirm_mismatch", 400, field=field)
    return None


OTP_MAX_ATTEMPTS = 5


def _otp_hash(identifier, purpose, code):
    # Keyed hash bound to identifier+purpose: a leaked hash cannot be
    # brute-forced over the 1e6 code space without the server secret.
    msg = f"{identifier}\n{purpose}\n{code}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()


def make_otp(identifier, purpose):
    code = f"{secrets.randbelow(1000000):06d}"
    # Only the newest code is valid; older live codes would multiply the
    # guessing budget.
    OtpCode.objects.filter(identifier=identifier, purpose=purpose,
                           used=False).update(used=True)
    OtpCode.objects.create(identifier=identifier, purpose=purpose,
                           code_hash=_otp_hash(identifier, purpose, code),
                           expires_at=timezone.now() + timedelta(minutes=10))
    return code


def check_otp(identifier, purpose, code):
    otp = (OtpCode.objects.filter(identifier=identifier, purpose=purpose, used=False,
                                  expires_at__gt=timezone.now()).order_by("-created_at").first())
    if not otp:
        return False
    if not hmac.compare_digest(otp.code_hash,
                               _otp_hash(identifier, purpose, str(code))):
        otp.attempts += 1
        if otp.attempts >= OTP_MAX_ATTEMPTS:
            otp.used = True  # burned: even the right code no longer works
        otp.save(update_fields=["attempts", "used"])
        return False
    otp.used = True
    otp.save(update_fields=["used"])
    return True


def filter_created_between(qs, date_from=None, date_to=None, field="created_at"):
    """Inclusive local-date range on a datetime field, as aware bounds.

    Never ``__date`` lookups: on MySQL they compile to CONVERT_TZ, which
    returns NULL when the server has no timezone tables loaded, so the
    filter silently matched nothing in production. Raises ValueError on
    an unparseable date so callers can answer 400 instead of 500.
    """
    tz = timezone.get_current_timezone()
    if date_from:
        day = parse_date(str(date_from))
        if day is None:
            raise ValueError("date_from")
        start = timezone.make_aware(datetime.combine(day, time.min), tz)
        qs = qs.filter(**{f"{field}__gte": start})
    if date_to:
        day = parse_date(str(date_to))
        if day is None:
            raise ValueError("date_to")
        end = timezone.make_aware(datetime.combine(day, time.min), tz) + timedelta(days=1)
        qs = qs.filter(**{f"{field}__lt": end})
    return qs


def run_shell_execution(device, shell, operation, service=None):
    try:
        commands = render_shell(shell.body, service=service, device=device) if shell else []
    except ValueError as exc:
        # e.g. a legacy service row with an invalid IP: record a failed
        # execution instead of raising (500) or sending anything.
        execution = Execution.objects.create(
            device=device, shell=shell, shell_name=shell.name if shell else "",
            operation=operation, status="failed", log=str(exc), error=str(exc),
            finished_at=timezone.now())
        log("system", "system", f"shell {operation} on {device.name}", "failed")
        return execution
    skipped_notes = []
    if service is not None and not service.bandwidth_mbps:
        kept = []
        for cmd in commands:
            if cmd.strip().lower().startswith("service-policy"):
                skipped_notes.append(
                    f"service-policy skipped: shape is 0, not applied ({cmd.strip()})")
            else:
                kept.append(cmd)
        commands = kept
    execution = Execution.objects.create(device=device, shell=shell,
                                         shell_name=shell.name if shell else "",
                                         operation=operation, status="running")
    if not shell:
        execution.status = "skipped"
        execution.log = "no shell configured"
        execution.error = ""
        execution.finished_at = timezone.now()
        execution.save()
        return execution
    ok, full_log, error = sshutil.run_commands(device, commands, config_mode=True)
    execution.status = "success" if ok else "failed"
    if ok:
        execution.error = ""
    elif error:
        execution.error = error
    elif full_log.strip():
        execution.error = full_log.strip().splitlines()[-1]
    else:
        execution.error = ""
    execution.log = ("\n".join(skipped_notes) + "\n" + full_log) if skipped_notes else full_log
    execution.finished_at = timezone.now()
    execution.save()
    log("system", "system", f"shell {operation} on {device.name}", execution.status)
    return execution


def run_initial_or_delete(service):
    """Run the device initial shell for a just-created service.

    If it fails, the service must not exist at all: delete it (the
    Execution log survives, it only references the device) and return
    the failed execution so the caller can show the real device error.
    """
    ops = getattr(service.device, "operations", None)
    execution = run_shell_execution(service.device, ops.initial_shell if ops else None,
                                    "initial", service=service)
    if execution.status == "failed":
        service.delete()
    return execution


def _shell_ok(execution):
    """Status may follow the shell only when it succeeded — or when no
    shell is configured at all (skipped: nothing on the device to fail,
    the status is pure bookkeeping). A failed shell leaves the status
    exactly as it was, so panel and device never disagree."""
    return execution is not None and execution.status in ("success", "skipped")


def restore_service(service):
    """If limited/blocked, run that device's unlimit/unblock shell and
    reactivate only if that shell succeeded."""
    if service.status not in ("limited", "blocked"):
        return None
    if service.total_bytes and service.used_bytes >= service.total_bytes:
        return None  # traffic exhausted and not renewed: never restore
    ops = getattr(service.device, "operations", None)
    shell = None
    operation = "unlimit" if service.status == "limited" else "unblock"
    if ops:
        shell = ops.unlimit_shell if operation == "unlimit" else ops.unblock_shell
    execution = run_shell_execution(service.device, shell, operation, service=service)
    if _shell_ok(execution):
        service.status = "active"
        service.expiry_blocked = False
        service.save(update_fields=["status", "expiry_blocked", "updated_at"])
    return execution


def control_service(service, action):
    """Manual limit/block: run that device's shell; set the status only
    if the shell succeeded."""
    ops = getattr(service.device, "operations", None)
    shell = None
    if ops:
        shell = ops.limit_shell if action == "limit" else ops.block_shell
    execution = run_shell_execution(service.device, shell, action, service=service)
    if _shell_ok(execution):
        service.status = "limited" if action == "limit" else "blocked"
        if action == "block":
            service.expiry_blocked = False  # manual block: never auto-restored
        service.save(update_fields=["status", "expiry_blocked", "updated_at"])
    return execution


def enforce_traffic_limit(service):
    """At 100% usage the service is limited automatically, always.

    Independent of any TrafficAlert configuration: reaching the traffic
    cap runs the device limit shell and sets status=limited. Only an
    active service transitions, so the shell never re-runs on every
    collection; adding traffic restores it via restore_service.
    """
    if service.status != "active":
        return None
    if not service.total_bytes or service.used_bytes < service.total_bytes:
        return None
    try:
        execution = control_service(service, "limit")
    except Exception as exc:
        # Status stays active (device was not limited); the next
        # collection / alert evaluation retries instead of the panel
        # claiming "limited" while the device still passes traffic.
        log("system", "system", f"limit shell failed for {service.server_name}", str(exc))
        return None
    if service.status != "limited":
        log("system", "system", f"limit shell failed for {service.server_name}",
            execution.error if execution else "")
        return None
    log("system", "system", f"traffic exhausted, limited {service.server_name}",
        f"{service.used_bytes}/{service.total_bytes} bytes")
    return execution
