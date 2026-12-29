import re

from django.contrib.auth import get_user_model
from rest_framework import serializers

from .crypto import decrypt, encrypt
from .models import (ApiKey, ApiRole, CalendarEvent, Customer, Device, EmailTemplate, Execution,
                     LogEntry,
                     Monitor, Service, ServicePeriodArchive, Shell, SystemSettings, StaffProfile, StaffRole, TerminalLog, TrafficAlert,
                     TrafficPurchase)
from .permissions_catalog import ALL_STAFF_CODES, API_PERMISSIONS
from .shellrules import parse_ip_addresses, validate_shell
from .units import bytes_to_gb, display as traffic_display, gb_to_bytes, parse_integer_bytes

User = get_user_model()
ENGLISH_RE = re.compile(r"[A-Za-z][A-Za-z0-9 _.\-]*")
CODE_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.\-]*")
HOST_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9.\-]*(:[0-9]{1,5})?")


def english_only(value, label="نام"):
    # fullmatch, not match+$: "$" also matches before a trailing newline,
    # and a newline in a value rendered into a device shell is injection.
    if not ENGLISH_RE.fullmatch(value or ""):
        raise serializers.ValidationError(f"{label} باید حتما به انگلیسی باشد")
    return value


def actor_of(serializer):
    request = serializer.context.get("request")
    return getattr(request, "user", None)


def actor_permissions(serializer):
    """Permission codes the acting staff member may grant: all for a
    superuser, otherwise only their own (no privilege escalation)."""
    actor = actor_of(serializer)
    if actor is not None and getattr(actor, "is_superuser", False):
        return set(ALL_STAFF_CODES)
    profile = getattr(actor, "profile", None) if actor is not None else None
    return profile.permission_codes() if profile else set()


def validate_permission_codes(value, allowed, serializer=None):
    if not isinstance(value, list) or any(not isinstance(c, str) for c in value):
        raise serializers.ValidationError("دسترسی‌ها باید فهرستی از کدها باشند")
    unknown = [c for c in value if c not in allowed]
    if unknown:
        raise serializers.ValidationError(f"کد دسترسی نامعتبر است: {unknown[0]}")
    if serializer is not None:
        actor = actor_of(serializer)
        if actor is not None and not actor.is_superuser:
            excess = [c for c in value if c not in actor_permissions(serializer)]
            if excess:
                raise serializers.ValidationError(
                    "نمی‌توانید دسترسی‌ای بیشتر از دسترسی خودتان بدهید")
    return list(dict.fromkeys(value))


def validate_host_value(value, label):
    """Device/NfSen address: IP, hostname[:port], or http(s) URL (path ok,
    e.g. https://netflow.example.ir/nfsen-api) — never credentials,
    whitespace or control characters."""
    value = (value or "").strip()
    if not value:
        return value
    if any(c.isspace() or ord(c) < 32 for c in value):
        raise serializers.ValidationError(f"{label} معتبر نیست")
    if "://" in value:
        from urllib.parse import urlparse
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or not parsed.hostname \
                or parsed.username or parsed.password or parsed.query or parsed.fragment:
            raise serializers.ValidationError(f"{label} معتبر نیست")
        return value
    if not HOST_RE.fullmatch(value):
        # bare IPv6 literal
        import ipaddress
        try:
            ipaddress.ip_address(value)
        except ValueError:
            raise serializers.ValidationError(f"{label} معتبر نیست") from None
    return value


AVATAR_MAGIC = [(b"\x89PNG\r\n\x1a\n",), (b"\xff\xd8\xff",), (b"RIFF",)]


def validate_avatar(file):
    """Profile photo: png/jpg/webp only, max 2MB, magic bytes checked."""
    if file is None:
        return None
    if file.size > 2 * 1024 * 1024:
        raise serializers.ValidationError("عکس کاربری باید حداکثر 2 مگابایت باشد")
    head = file.read(12)
    file.seek(0)
    ok = head.startswith(b"\x89PNG") or head.startswith(b"\xff\xd8\xff") or (
        head.startswith(b"RIFF") and head[8:12] == b"WEBP")
    if not ok:
        raise serializers.ValidationError("فقط عکس PNG یا JPG یا WebP مجاز است")
    return file


def avatar_url_of(user, request=None):
    profile = getattr(user, "profile", None)
    if profile and profile.avatar:
        return profile.avatar.url  # relative: same origin, no mixed-content
    return ""


def full_name_of(user):
    return f"{user.first_name} {user.last_name}".strip()

class StaffRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = StaffRole
        fields = ["id", "name", "permissions", "created_at", "updated_at"]

    def validate_permissions(self, value):
        return validate_permission_codes(value, ALL_STAFF_CODES, serializer=self)


class UserSerializer(serializers.ModelSerializer):
    phone = serializers.SerializerMethodField()
    roles = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    totp_enabled = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()
    full_name = serializers.SerializerMethodField()
    theme = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name", "is_active", "is_superuser",
                  "phone", "roles", "permissions", "totp_enabled", "avatar_url", "full_name", "theme"]

    def _profile(self, obj):
        return getattr(obj, "profile", None)

    def get_phone(self, obj):
        p = self._profile(obj)
        return p.phone if p else ""

    def get_roles(self, obj):
        p = self._profile(obj)
        return list(p.roles.values_list("id", flat=True)) if p else []

    def get_permissions(self, obj):
        if obj.is_superuser:
            from .permissions_catalog import ALL_STAFF_CODES
            return ALL_STAFF_CODES
        p = self._profile(obj)
        return sorted(p.permission_codes()) if p else []

    def get_totp_enabled(self, obj):
        p = self._profile(obj)
        return bool(p and p.totp_enabled)

    def get_avatar_url(self, obj):
        return avatar_url_of(obj, self.context.get("request"))

    def get_full_name(self, obj):
        return full_name_of(obj)

    def get_theme(self, obj):
        p = self._profile(obj)
        return p.theme if p and isinstance(p.theme, dict) else {}


class StaffSerializer(serializers.ModelSerializer):
    phone = serializers.CharField(required=False, allow_blank=True, write_only=True)
    phone_display = serializers.SerializerMethodField()
    roles = serializers.ListField(child=serializers.IntegerField(), required=False, write_only=True)
    role_ids = serializers.SerializerMethodField()
    avatar = serializers.FileField(required=False, write_only=True)
    avatar_url = serializers.SerializerMethodField()
    full_name = serializers.SerializerMethodField()
    password = serializers.CharField(write_only=True, required=False)

    class Meta:
        model = User
        fields = ["id", "username", "email", "phone", "phone_display", "password", "roles", "role_ids",
                  "is_active", "is_superuser", "first_name", "last_name", "avatar", "avatar_url", "full_name"]

    def get_phone_display(self, obj):
        p = getattr(obj, "profile", None)
        return p.phone if p else ""

    def validate_avatar(self, value):
        return validate_avatar(value)

    def get_avatar_url(self, obj):
        return avatar_url_of(obj, self.context.get("request"))

    def get_full_name(self, obj):
        return full_name_of(obj)

    def get_role_ids(self, obj):
        p = getattr(obj, "profile", None)
        return list(p.roles.values_list("id", flat=True)) if p else []

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["phone"] = data.pop("phone_display")
        data["roles"] = data.pop("role_ids")
        return data

    def validate_password(self, value):
        if value and len(value) < 8:
            raise serializers.ValidationError("رمز عبور باید حداقل ۸ کاراکتر باشد")
        return value

    def validate(self, attrs):
        actor = actor_of(self)
        instance = self.instance
        # Privilege escalation guard: only a superuser may create/promote a
        # superuser or touch a superuser account; a non-superuser may only
        # assign roles whose permissions they already hold themselves.
        if actor is not None and not actor.is_superuser:
            if attrs.get("is_superuser"):
                raise serializers.ValidationError(
                    {"is_superuser": ["فقط مدیر ارشد می‌تواند مدیر ارشد بسازد"]})
            if instance is not None and instance.is_superuser:
                raise serializers.ValidationError(
                    "فقط مدیر ارشد می‌تواند حساب مدیر ارشد را ویرایش کند")
        role_ids = attrs.get("roles")
        if role_ids is not None:
            roles = list(StaffRole.objects.filter(id__in=role_ids))
            if len(roles) != len(set(role_ids)):
                raise serializers.ValidationError({"roles": ["نقش انتخاب‌شده وجود ندارد"]})
            if actor is not None and not actor.is_superuser:
                mine = actor_permissions(self)
                for role in roles:
                    if not set(role.permissions or []) <= mine:
                        raise serializers.ValidationError(
                            {"roles": ["نمی‌توانید نقشی با دسترسی بیشتر از خودتان بدهید"]})
        phone = attrs.get("phone")
        if phone:
            clash = StaffProfile.objects.filter(phone=phone)
            if instance is not None:
                clash = clash.exclude(user=instance)
            if clash.exists():
                raise serializers.ValidationError(
                    {"phone": ["این شماره همراه برای کارمند دیگری ثبت شده است"]})
        # The last active superuser must not be demoted or deactivated:
        # nobody could administer the panel afterwards.
        if instance is not None and instance.is_superuser and instance.is_active:
            demoted = attrs.get("is_superuser") is False
            deactivated = attrs.get("is_active") is False
            if demoted or deactivated:
                others = User.objects.filter(is_superuser=True, is_active=True) \
                    .exclude(pk=instance.pk).exists()
                if not others:
                    field = "is_superuser" if demoted else "is_active"
                    raise serializers.ValidationError(
                        {field: ["آخرین مدیر ارشد فعال را نمی‌توان حذف یا غیرفعال کرد"]})
        return attrs

    def create(self, validated):
        phone = validated.pop("phone", "")
        roles = validated.pop("roles", [])
        avatar = validated.pop("avatar", None)
        password = validated.pop("password", None)
        user = User(**validated)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save()
        profile, _ = StaffProfile.objects.get_or_create(user=user)
        profile.phone = phone
        if avatar:
            profile.avatar = avatar
        profile.save()
        if roles:
            profile.roles.set(StaffRole.objects.filter(id__in=roles))
        return user

    def update(self, instance, validated):
        phone = validated.pop("phone", None)
        roles = validated.pop("roles", None)
        avatar = validated.pop("avatar", None)
        password = validated.pop("password", None)
        for k, v in validated.items():
            setattr(instance, k, v)
        if password:
            instance.set_password(password)
        instance.save()
        profile, _ = StaffProfile.objects.get_or_create(user=instance)
        if phone is not None:
            profile.phone = phone
        if avatar:
            profile.avatar = avatar
        if phone is not None or avatar:
            profile.save()
        if roles is not None:
            profile.roles.set(StaffRole.objects.filter(id__in=roles))
        return instance


class DeviceSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    has_password = serializers.SerializerMethodField()
    terminal_enabled = serializers.SerializerMethodField()

    class Meta:
        model = Device
        fields = ["id", "name", "ip", "ssh_port", "username", "password", "has_password",
                  "model", "hostname", "os_version", "terminal_enabled", "created_at", "updated_at"]
        read_only_fields = ["model", "hostname", "os_version"]

    def validate_ip(self, value):
        return validate_host_value(value, "آدرس دستگاه")

    def validate_ssh_port(self, value):
        if not 1 <= value <= 65535:
            raise serializers.ValidationError("پورت SSH باید بین ۱ تا ۶۵۵۳۵ باشد")
        return value

    def get_has_password(self, obj):
        return bool(obj.password_enc)

    def get_terminal_enabled(self, obj):
        return SystemSettings.load().terminal_allowed(obj)

    def create(self, validated):
        password = validated.pop("password", "")
        return Device.objects.create(password_enc=encrypt(password), **validated)

    def update(self, instance, validated):
        password = validated.pop("password", None)
        for k, v in validated.items():
            setattr(instance, k, v)
        if password:
            instance.password_enc = encrypt(password)
        instance.save()
        return instance


class ShellSerializer(serializers.ModelSerializer):
    class Meta:
        model = Shell
        fields = ["id", "device", "name", "body", "created_at", "updated_at"]
        read_only_fields = ["device"]

    def validate_name(self, value):
        return english_only(value, "نام شل")

    def validate_body(self, value):
        result = validate_shell(value)
        if not result["ok"]:
            raise serializers.ValidationError(result["errors"][0]["reason"])
        return value


class ExecutionSerializer(serializers.ModelSerializer):
    error = serializers.SerializerMethodField()

    def get_error(self, obj):
        return getattr(obj, "error", "") or None

    class Meta:
        model = Execution
        fields = ["id", "device", "shell", "shell_name", "operation", "status", "log",
                  "error", "started_at", "finished_at"]


class MonitorSerializer(serializers.ModelSerializer):
    api_key = serializers.CharField(write_only=True, required=False, allow_blank=True)
    has_api_key = serializers.SerializerMethodField()

    class Meta:
        model = Monitor
        fields = ["id", "device_name", "nfsen_ip", "nfsen_domain", "api_key", "has_api_key",
                  "collect_interval_minutes", "last_test_ok", "last_test_at", "last_collected_at",
                  "last_collect_attempt_at", "collect_degraded", "degraded_since",
                  "degraded_reason", "last_gap_started_at", "last_gap_ended_at",
                  "last_health_at", "disk_used_percent", "disk_critical",
                  "created_at", "updated_at"]
        read_only_fields = ["last_test_ok", "last_test_at", "last_collected_at",
                            "last_collect_attempt_at", "collect_degraded",
                            "degraded_since", "degraded_reason",
                            "last_gap_started_at", "last_gap_ended_at",
                            "last_health_at", "disk_used_percent",
                            "disk_critical"]

    def validate_collect_interval_minutes(self, value):
        if not isinstance(value, int) or isinstance(value, bool) \
                or not 1 <= value <= 10080:
            raise serializers.ValidationError(
                "بازه جمع‌آوری باید بین ۱ تا ۱۰۰۸۰ دقیقه باشد")
        return value

    def validate_nfsen_ip(self, value):
        return validate_host_value(value, "آدرس سرور NfSen")

    def validate_nfsen_domain(self, value):
        return validate_host_value(value, "دامنه سرور NfSen")

    def get_has_api_key(self, obj):
        return bool(obj.api_key_enc)

    def create(self, validated):
        key = validated.pop("api_key", "")
        return Monitor.objects.create(api_key_enc=encrypt(key), **validated)

    def update(self, instance, validated):
        key = validated.pop("api_key", None)
        for k, v in validated.items():
            setattr(instance, k, v)
        if key:
            instance.api_key_enc = encrypt(key)
        instance.save()
        return instance


class PublicDeviceSerializer(serializers.ModelSerializer):
    """Web-service device list: id + safe descriptors only.

    Never expose the device IP, SSH port, username or password; the
    public list exists so API clients can discover the numeric device
    id that create-service requires.
    """
    class Meta:
        model = Device
        fields = ["id", "name", "model", "hostname", "os_version"]
        read_only_fields = fields


class PublicMonitorSerializer(serializers.ModelSerializer):
    """Web-service monitor list: id + safe descriptors only.

    Never expose the NfSen IP/domain or its API key; the public list
    exists so API clients can discover the numeric monitor id that
    create-service requires.
    """
    class Meta:
        model = Monitor
        fields = ["id", "device_name", "collect_interval_minutes",
                  "last_test_ok", "last_collected_at"]
        read_only_fields = fields


class CustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ["id", "customer_code", "full_name", "company_name", "email", "phone",
                  "created_at", "updated_at"]

    def validate_customer_code(self, value):
        if not CODE_RE.fullmatch(value or ""):
            raise serializers.ValidationError("شناسه مشتری معتبر نیست")
        if self.instance is not None and value != self.instance.customer_code:
            raise serializers.ValidationError("شناسه مشتری قابل تغییر نیست")
        return value


class ServiceSerializer(serializers.ModelSerializer):
    remaining_bytes = serializers.ReadOnlyField()
    percent_used = serializers.ReadOnlyField()
    total_bytes = serializers.ReadOnlyField()
    bandwidth_display = serializers.SerializerMethodField()
    # Traffic display is binary B/MiB/GiB/TiB like NetFlow; 1024 GiB = 1 TiB.
    # `monthly_traffic_gb` is also accepted as input (see to_internal_value).
    monthly_traffic_gb = serializers.SerializerMethodField()
    used_gb = serializers.SerializerMethodField()
    remaining_gb = serializers.SerializerMethodField()
    monthly_display = serializers.SerializerMethodField()
    used_display = serializers.SerializerMethodField()
    remaining_display = serializers.SerializerMethodField()

    class Meta:
        model = Service
        fields = ["id", "service_code", "server_name", "ip_addresses", "interface_type", "interface_name",
                  "bandwidth_mbps", "bandwidth_display", "monthly_traffic_bytes", "monthly_traffic_gb",
                  "extra_traffic_bytes", "used_bytes", "used_gb", "total_bytes", "remaining_bytes",
                  "remaining_gb", "monthly_display", "used_display", "remaining_display",
                  "percent_used", "traffic_calc",
                  "device", "monitor", "customer", "reset_monthly", "reset_mode",
                  "starts_at", "ends_at", "next_starts_at", "next_ends_at",
                  "expiry_blocked", "status", "period_start",
                  "created_at", "updated_at"]
        # status changes only through limit/block/restore/end (device
        # shell), never by writing the field directly. next_* is written
        # only by the renew action; reset_monthly is a synced alias.
        read_only_fields = ["extra_traffic_bytes", "used_bytes", "period_start",
                            "status", "next_starts_at", "next_ends_at",
                            "expiry_blocked", "reset_monthly"]

    def to_internal_value(self, data):
        if hasattr(data, "copy"):
            data = data.copy()
        if isinstance(data, dict):
            # Legacy clients send reset_monthly instead of reset_mode.
            if data.get("reset_mode") is None and data.get("reset_monthly") is not None:
                data["reset_mode"] = ("jalali_monthly" if data["reset_monthly"]
                                      in (True, "true", "True", 1) else "none")
            data.pop("reset_monthly", None)
        if (isinstance(data, dict) and data.get("monthly_traffic_gb") is None
                and data.get("monthly_traffic_bytes") is not None
                and parse_integer_bytes(data["monthly_traffic_bytes"]) is None):
            # DRF IntegerField would silently truncate 1.5 to 1.
            raise serializers.ValidationError(
                {"monthly_traffic_bytes": ["ترافیک ماهانه بر حسب بایت باید عدد صحیح باشد"]})
        if isinstance(data, dict) and data.get("monthly_traffic_gb") is not None:
            try:
                data["monthly_traffic_bytes"] = gb_to_bytes(data.pop("monthly_traffic_gb"))
            except ValueError:
                raise serializers.ValidationError(
                    {"monthly_traffic_gb": ["مقدار ترافیک بر حسب GiB باید عددی نامنفی باشد"]}) from None
        return super().to_internal_value(data)

    def get_bandwidth_display(self, obj):
        return f"{obj.bandwidth_mbps}m"

    def get_monthly_traffic_gb(self, obj):
        return bytes_to_gb(obj.monthly_traffic_bytes)

    def get_used_gb(self, obj):
        return bytes_to_gb(obj.used_bytes)

    def get_remaining_gb(self, obj):
        return bytes_to_gb(obj.remaining_bytes)

    def get_monthly_display(self, obj):
        return traffic_display(obj.monthly_traffic_bytes)

    def get_used_display(self, obj):
        return traffic_display(obj.used_bytes)

    def get_remaining_display(self, obj):
        return traffic_display(obj.remaining_bytes)

    def validate_server_name(self, value):
        return english_only(value, "نام سرور اختصاصی")

    def validate_interface_name(self, value):
        if not re.fullmatch(r"[0-9]+([./][0-9]+)*", value or ""):
            raise serializers.ValidationError("نام اینترفیس باید عددی با / یا . باشد")
        return value

    def validate_bandwidth_mbps(self, value):
        if not isinstance(value, int) or isinstance(value, bool) or value <= 0:
            raise serializers.ValidationError("پهنای باند باید عددی و بر حسب مگابیت باشد")
        return value

    def validate_monthly_traffic_bytes(self, value):
        if not isinstance(value, int) or isinstance(value, bool) or value < 0:
            raise serializers.ValidationError("ترافیک ماهانه نمی‌تواند منفی باشد")
        return value

    def validate_ip_addresses(self, value):
        # Rendered into `ip address <ip> <netmask>` on the device: only real
        # CIDRs may pass, never free text (command injection).
        try:
            ips = parse_ip_addresses(value)
        except ValueError as exc:
            raise serializers.ValidationError(
                f"آدرس‌های IP باید با پیشوند CIDR و با کاما جدا شده باشند (مثل 172.16.1.29/30)؛ ورودی نامعتبر: {exc}") from None
        return ", ".join(ips)

    def validate_service_code(self, value):
        if not CODE_RE.fullmatch(value or ""):
            raise serializers.ValidationError("شناسه سرویس معتبر نیست")
        if self.instance is not None and value != self.instance.service_code:
            raise serializers.ValidationError("شناسه سرویس قابل تغییر نیست")
        return value

    def validate(self, attrs):
        def current(field):
            if field in attrs:
                return attrs[field]
            return getattr(self.instance, field, None) if self.instance else None
        mode = current("reset_mode") or "jalali_monthly"
        starts_at, ends_at = current("starts_at"), current("ends_at")
        if mode == "billing" and (starts_at is None or ends_at is None):
            raise serializers.ValidationError(
                {"ends_at": ["در دوره پرداخت مشتری، تاریخ و ساعت شروع و پایان الزامی است"]})
        if starts_at is not None and ends_at is not None and ends_at <= starts_at:
            raise serializers.ValidationError(
                {"ends_at": ["تاریخ و ساعت پایان باید بعد از تاریخ و ساعت شروع باشد"]})
        return attrs

    def save(self, **kwargs):
        service = super().save(**kwargs)
        # Keep the legacy alias and the collection anchor in sync.
        updates = {}
        alias = service.reset_mode == "jalali_monthly"
        if service.reset_monthly != alias:
            updates["reset_monthly"] = alias
        if service.period_anchor_at is None:
            updates["period_anchor_at"] = service.starts_at or service.created_at
        if service.starts_at is None:
            updates["starts_at"] = service.created_at
        if updates:
            for field, value in updates.items():
                setattr(service, field, value)
            service.save(update_fields=list(updates) + ["updated_at"])
        return service


class ServicePeriodArchiveSerializer(serializers.ModelSerializer):
    used_display = serializers.SerializerMethodField()
    total_bytes = serializers.SerializerMethodField()

    class Meta:
        model = ServicePeriodArchive
        fields = ["id", "service", "period_started_at", "period_ended_at",
                  "reset_mode", "reason", "monthly_traffic_bytes",
                  "extra_traffic_bytes", "total_bytes", "used_bytes",
                  "used_display", "has_gap", "gap_started_at",
                  "gap_ended_at", "created_at"]
        read_only_fields = fields

    def get_used_display(self, obj):
        return traffic_display(obj.used_bytes)

    def get_total_bytes(self, obj):
        return obj.monthly_traffic_bytes + obj.extra_traffic_bytes


class TrafficPurchaseSerializer(serializers.ModelSerializer):
    service_code = serializers.CharField(source="service.service_code", read_only=True)
    server_name = serializers.CharField(source="service.server_name", read_only=True)
    gb = serializers.SerializerMethodField()
    display = serializers.SerializerMethodField()

    class Meta:
        model = TrafficPurchase
        fields = ["id", "service", "service_code", "server_name", "customer", "bytes", "gb",
                  "display", "note", "added_by", "source", "idempotency_key",
                  "created_at", "applied_at"]

    def get_gb(self, obj):
        return bytes_to_gb(obj.bytes)

    def get_display(self, obj):
        return traffic_display(obj.bytes)


class EmailTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmailTemplate
        fields = ["id", "name", "subject", "body_html", "created_at", "updated_at"]

    def validate_name(self, value):
        return english_only(value, "نام قالب")


class TrafficAlertSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrafficAlert
        fields = ["id", "percent", "action", "device_operation", "email_template", "send_email",
                  "send_sms", "enabled", "created_at", "updated_at"]

    def validate_percent(self, value):
        if not isinstance(value, int) or isinstance(value, bool) \
                or not 1 <= value <= 100:
            raise serializers.ValidationError("درصد هشدار باید بین ۱ تا ۱۰۰ باشد")
        return value


class ApiRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = ApiRole
        fields = ["id", "name", "permissions", "created_at", "updated_at"]

    def validate_permissions(self, value):
        return validate_permission_codes(value, API_PERMISSIONS)


class ApiKeySerializer(serializers.ModelSerializer):
    key = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()
    role_name = serializers.CharField(source="role.name", read_only=True)

    class Meta:
        model = ApiKey
        fields = ["id", "name", "key", "status", "expires_at", "role", "role_name", "last_used_at",
                  "created_at", "updated_at"]
        read_only_fields = ["last_used_at"]

    def get_key(self, obj):
        return decrypt(obj.key_enc)

    def get_status(self, obj):
        return "expires" if obj.expires_at else "forever"

    def validate_name(self, value):
        return english_only(value, "نام کلید")


class LogEntrySerializer(serializers.ModelSerializer):
    recipient = serializers.SerializerMethodField()
    result = serializers.SerializerMethodField()

    class Meta:
        model = LogEntry
        fields = ["id", "kind", "actor", "action", "detail", "ip", "created_at",
                  "recipient", "result"]

    def get_recipient(self, obj):
        return obj.actor if obj.kind in ("email", "sms") else ""

    def get_result(self, obj):
        if obj.kind in ("email", "sms"):
            return "success" if obj.action.endswith("_sent") else "failure"
        return ""

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.kind not in ("email", "sms"):
            data.pop("recipient", None)
            data.pop("result", None)
        return data


class TerminalLogSerializer(serializers.ModelSerializer):
    device_name = serializers.CharField(source="device.name", read_only=True)

    class Meta:
        model = TerminalLog
        fields = ["id", "device", "device_name", "actor", "command", "output", "blocked", "created_at"]


class CalendarEventSerializer(serializers.ModelSerializer):
    jalali_date = serializers.CharField(required=False)
    created_by = serializers.CharField(source="created_by.username", read_only=True, default="")

    class Meta:
        model = CalendarEvent
        fields = ["id", "title_fa", "title_en", "jalali_date", "date", "description",
                  "is_holiday", "repeat_yearly", "created_by", "created_at", "updated_at"]
        extra_kwargs = {"date": {"required": False}}

    def to_representation(self, instance):
        data = super().to_representation(instance)
        import jdatetime
        jd = jdatetime.date.fromgregorian(date=instance.date)
        data["jalali_date"] = f"{jd.year:04d}/{jd.month:02d}/{jd.day:02d}"
        return data

    def validate(self, attrs):
        jalali = attrs.pop("jalali_date", None)
        if jalali:
            import jdatetime
            parts = str(jalali).replace("-", "/").split("/")
            try:
                if len(parts) != 3:
                    raise ValueError
                attrs["date"] = jdatetime.date(int(parts[0]), int(parts[1]),
                                               int(parts[2])).togregorian()
            except (ValueError, TypeError):
                raise serializers.ValidationError(
                    {"jalali_date": ["تاریخ شمسی درست نیست (YYYY/MM/DD)"]})
        if not attrs.get("date") and not self.instance:
            raise serializers.ValidationError(
                {"jalali_date": ["تاریخ شمسی لازم است (YYYY/MM/DD)"]})
        return attrs
