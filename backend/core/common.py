import hashlib
import secrets
from datetime import timedelta

from django.utils import timezone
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


def make_otp(identifier, purpose):
    code = f"{secrets.randbelow(1000000):06d}"
    OtpCode.objects.create(identifier=identifier, purpose=purpose,
                           code_hash=hashlib.sha256(code.encode()).hexdigest(),
                           expires_at=timezone.now() + timedelta(minutes=10))
    return code


def check_otp(identifier, purpose, code):
    otp = (OtpCode.objects.filter(identifier=identifier, purpose=purpose, used=False,
                                  expires_at__gt=timezone.now()).order_by("-created_at").first())
    if not otp or otp.code_hash != hashlib.sha256(str(code).encode()).hexdigest():
        return False
    otp.used = True
    otp.save(update_fields=["used"])
    return True


def run_shell_execution(device, shell, operation, service=None):
    commands = render_shell(shell.body, service=service, device=device) if shell else []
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
    execution.error = "" if ok else (error or full_log.strip().splitlines()[-1] if full_log.strip() else "")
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


def restore_service(service):
    """If limited/blocked, run that device's unlimit/unblock shell and reactivate."""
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
    service.status = "active"
    service.save(update_fields=["status", "updated_at"])
    return execution


def control_service(service, action):
    """Manual limit/block: run that device's shell and set status."""
    ops = getattr(service.device, "operations", None)
    shell = None
    if ops:
        shell = ops.limit_shell if action == "limit" else ops.block_shell
    execution = run_shell_execution(service.device, shell, action, service=service)
    service.status = "limited" if action == "limit" else "blocked"
    service.save(update_fields=["status", "updated_at"])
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
    except Exception as exc:  # shell trouble must never leave it active
        service.status = "limited"
        service.save(update_fields=["status", "updated_at"])
        log("system", "system", f"limit shell failed for {service.server_name}", str(exc))
        execution = None
    log("system", "system", f"traffic exhausted, limited {service.server_name}",
        f"{service.used_bytes}/{service.total_bytes} bytes")
    return execution
