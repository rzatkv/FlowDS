import re

from django.contrib.auth import get_user_model
from rest_framework import serializers

from .crypto import decrypt, encrypt
from .models import (ApiKey, ApiRole, CalendarEvent, Customer, Device, EmailTemplate, Execution,
                     LogEntry,
                     Monitor, Service, Shell, SystemSettings, StaffProfile, StaffRole, TerminalLog, TrafficAlert,
                     TrafficPurchase)
from .shellrules import validate_shell
from .units import bytes_to_gb, display as traffic_display, gb_to_bytes

User = get_user_model()
ENGLISH_RE = re.compile(r"^[A-Za-z][A-Za-z0-9 _.\-]*$")


def english_only(value, label="نام"):
    if not ENGLISH_RE.match(value or ""):
        raise serializers.ValidationError(f"{label} باید حتما به انگلیسی باشد")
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


class UserSerializer(serializers.ModelSerializer):
    phone = serializers.SerializerMethodField()
    roles = serializers.SerializerMethodField()
    permissions = serializers.SerializerMethodField()
    totp_enabled = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()
    full_name = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name", "is_active", "is_superuser",
                  "phone", "roles", "permissions", "totp_enabled", "avatar_url", "full_name"]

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
                  "created_at", "updated_at"]
        read_only_fields = ["last_test_ok", "last_test_at", "last_collected_at"]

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


class CustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ["id", "customer_code", "full_name", "company_name", "email", "phone",
                  "created_at", "updated_at"]


class ServiceSerializer(serializers.ModelSerializer):
    remaining_bytes = serializers.ReadOnlyField()
    percent_used = serializers.ReadOnlyField()
    total_bytes = serializers.ReadOnlyField()
    bandwidth_display = serializers.SerializerMethodField()
    # Traffic display is binary B/KiB/MiB/GiB/TiB like NetFlow; 1024 GiB = 1 TiB.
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
                  "device", "monitor", "customer", "reset_monthly", "status", "period_start",
                  "created_at", "updated_at"]
        read_only_fields = ["extra_traffic_bytes", "used_bytes", "period_start"]

    def to_internal_value(self, data):
        if hasattr(data, "copy"):
            data = data.copy()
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
        if not isinstance(value, int) or value <= 0:
            raise serializers.ValidationError("پهنای باند باید عددی و بر حسب مگابیت باشد")
        return value


class TrafficPurchaseSerializer(serializers.ModelSerializer):
    service_code = serializers.CharField(source="service.service_code", read_only=True)
    server_name = serializers.CharField(source="service.server_name", read_only=True)
    gb = serializers.SerializerMethodField()
    display = serializers.SerializerMethodField()

    class Meta:
        model = TrafficPurchase
        fields = ["id", "service", "service_code", "server_name", "customer", "bytes", "gb",
                  "display", "note", "added_by", "source", "created_at", "applied_at"]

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


class ApiRoleSerializer(serializers.ModelSerializer):
    class Meta:
        model = ApiRole
        fields = ["id", "name", "permissions", "created_at", "updated_at"]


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
    class Meta:
        model = LogEntry
        fields = ["id", "kind", "actor", "action", "detail", "ip", "created_at"]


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
