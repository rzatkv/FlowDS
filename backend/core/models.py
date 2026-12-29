from django.conf import settings
from django.db import models

from .languages import LANGUAGE_CHOICES
from .names import normalize_customer_name


class TimeStamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class StaffRole(TimeStamped):
    name = models.CharField(max_length=128, unique=True)
    permissions = models.JSONField(default=list)

    def __str__(self):
        return self.name


class StaffProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    phone = models.CharField(max_length=32, blank=True, db_index=True)
    telegram_id = models.CharField(max_length=64, blank=True, db_index=True)
    google_email = models.EmailField(blank=True)
    totp_secret_enc = models.TextField(blank=True)
    totp_enabled = models.BooleanField(default=False)
    roles = models.ManyToManyField(StaffRole, blank=True, related_name="staff")
    dashboard_layout = models.JSONField(default=list, blank=True)
    theme = models.JSONField(default=dict, blank=True)
    avatar = models.FileField(upload_to="avatars/", blank=True)

    def permission_codes(self):
        codes = set()
        for role in self.roles.all():
            codes.update(role.permissions or [])
        return codes


class SystemSettings(models.Model):
    captcha_google_enabled = models.BooleanField(default=False)
    captcha_custom_enabled = models.BooleanField(default=False)
    google_site_key = models.CharField(max_length=255, blank=True)
    google_secret_enc = models.TextField(blank=True)
    google_client_id = models.CharField(max_length=255, blank=True)
    google_login_enabled = models.BooleanField(default=False)
    telegram_bot_username = models.CharField(max_length=255, blank=True)
    telegram_bot_token_enc = models.TextField(blank=True)
    telegram_login_enabled = models.BooleanField(default=False)
    sms_provider = models.CharField(max_length=32, choices=[("melipayamak", "melipayamak"), ("ippanel", "ippanel")],
                                    default="melipayamak")
    sms_username = models.CharField(max_length=255, blank=True)
    sms_password_enc = models.TextField(blank=True)
    sms_api_key_enc = models.TextField(blank=True)
    sms_sender = models.CharField(max_length=64, blank=True)
    sms_template = models.TextField(blank=True)
    # Email (SMTP) settings; password encrypted at rest like SMS secrets.
    email_host = models.CharField(max_length=255, blank=True)
    email_port = models.PositiveIntegerField(default=587)
    email_username = models.CharField(max_length=255, blank=True)
    email_password_enc = models.TextField(blank=True)
    email_from_address = models.EmailField(blank=True)
    email_from_name = models.CharField(max_length=255, blank=True)
    email_security = models.CharField(max_length=8, choices=[("tls", "tls"), ("ssl", "ssl"), ("none", "none")],
                                      default="tls")
    email_timeout = models.PositiveSmallIntegerField(default=15)
    language = models.CharField(max_length=8, choices=LANGUAGE_CHOICES, default="fa")
    # Staff session lifetime in hours (1..720); refresh-token lifetime for new logins.
    session_hours = models.PositiveSmallIntegerField(default=168)
    panel_name_fa = models.CharField(max_length=255, default="FlowDS")
    panel_name_en = models.CharField(max_length=255, default="FlowDS")
    # Device terminal: global switch; empty device list = all devices,
    # non-empty = terminal only on those device ids.
    terminal_enabled = models.BooleanField(default=True)
    terminal_device_ids = models.JSONField(default=list, blank=True)

    def terminal_allowed(self, device):
        if not self.terminal_enabled:
            return False
        ids = self.terminal_device_ids or []
        return not ids or device.id in ids

    @classmethod
    def load(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class OtpCode(models.Model):
    identifier = models.CharField(max_length=255, db_index=True)
    purpose = models.CharField(max_length=32)
    code_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField()
    used = models.BooleanField(default=False)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)


class CaptchaChallenge(models.Model):
    answer_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)


class Device(TimeStamped):
    name = models.CharField(max_length=255, unique=True)
    ip = models.CharField(max_length=255)
    ssh_port = models.PositiveIntegerField(default=22)
    username = models.CharField(max_length=255)
    password_enc = models.TextField(blank=True)
    model = models.CharField(max_length=255, blank=True)
    hostname = models.CharField(max_length=255, blank=True)
    os_version = models.CharField(max_length=255, blank=True)

    def __str__(self):
        return self.name


class Shell(TimeStamped):
    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="shells")
    name = models.CharField(max_length=128)
    body = models.TextField()

    class Meta:
        unique_together = ("device", "name")


class DeviceOperations(models.Model):
    device = models.OneToOneField(Device, on_delete=models.CASCADE, related_name="operations")
    initial_shell = models.ForeignKey(Shell, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    block_shell = models.ForeignKey(Shell, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    limit_shell = models.ForeignKey(Shell, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    unblock_shell = models.ForeignKey(Shell, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    unlimit_shell = models.ForeignKey(Shell, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    # Teardown shell run when a service is ended (جمع‌آوری سرویس از دستگاه).
    ended_shell = models.ForeignKey(Shell, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")


class Execution(models.Model):
    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="executions")
    shell = models.ForeignKey(Shell, null=True, blank=True, on_delete=models.SET_NULL)
    shell_name = models.CharField(max_length=128, blank=True)
    operation = models.CharField(max_length=64, blank=True)
    status = models.CharField(max_length=32, default="running")
    log = models.TextField(blank=True)
    error = models.TextField(blank=True, default="")
    started_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)


class TerminalLog(models.Model):
    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="terminal_logs")
    actor = models.CharField(max_length=255, blank=True)
    command = models.TextField()
    output = models.TextField(blank=True)
    blocked = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)


class Monitor(TimeStamped):
    device_name = models.CharField(max_length=255)
    nfsen_ip = models.CharField(max_length=255, blank=True)
    nfsen_domain = models.CharField(max_length=255, blank=True)
    api_key_enc = models.TextField(blank=True)
    collect_interval_minutes = models.PositiveIntegerField(default=5)
    last_test_ok = models.BooleanField(null=True, blank=True)
    last_test_at = models.DateTimeField(null=True, blank=True)
    # Anchor of the last SUCCESSFUL collection; the healthy schedule is
    # due exactly one interval after it. A failed/degraded round never
    # advances it, so usage is never silently counted as zero.
    last_collected_at = models.DateTimeField(null=True, blank=True)
    # Scheduler claim / last attempt (success or failure). A degraded
    # monitor retries one minute after its last attempt instead of
    # waiting the full collect interval.
    last_collect_attempt_at = models.DateTimeField(null=True, blank=True)
    # Degraded = NfSen health gap / disk critical / nfcapd down, or the
    # collect itself failed or returned regressed/missing rows. The
    # admin is notified (LogEntry) only on the transition into and out
    # of this state, never every retry tick.
    collect_degraded = models.BooleanField(default=False)
    degraded_since = models.DateTimeField(null=True, blank=True)
    degraded_reason = models.TextField(blank=True)
    # Most recent degraded window, kept after recovery so the admin can
    # see exactly which period may be uncounted.
    last_gap_started_at = models.DateTimeField(null=True, blank=True)
    last_gap_ended_at = models.DateTimeField(null=True, blank=True)
    last_health_at = models.DateTimeField(null=True, blank=True)
    disk_used_percent = models.FloatField(null=True, blank=True)
    disk_critical = models.BooleanField(default=False)


class Customer(TimeStamped):
    customer_code = models.CharField(max_length=128, unique=True)
    full_name = models.CharField(max_length=255)
    company_name = models.CharField(max_length=255, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=32, blank=True)

    def save(self, *args, **kwargs):
        # Customer names are English everywhere: a Persian name is
        # transliterated and each word capitalised (رضا کریمی -> Reza Karimi).
        self.full_name = normalize_customer_name(self.full_name)
        super().save(*args, **kwargs)


class Service(TimeStamped):
    INTERFACE_TYPES = [("Port-channel", "Port-channel"), ("vlan", "vlan"), ("Ethernet", "Ethernet")]
    CALC = [("download", "download"), ("upload", "upload"), ("both", "both")]
    STATUS = [("active", "active"), ("limited", "limited"), ("blocked", "blocked"),
              ("inactive", "inactive"), ("ended", "ended"), ("deleted", "deleted")]
    RESET_MODES = [("jalali_monthly", "jalali_monthly"), ("billing", "billing"), ("none", "none")]
    service_code = models.CharField(max_length=128, unique=True)
    server_name = models.CharField(max_length=255)
    ip_addresses = models.TextField(blank=True)
    interface_type = models.CharField(max_length=32, choices=INTERFACE_TYPES)
    interface_name = models.CharField(max_length=64)
    bandwidth_mbps = models.PositiveIntegerField()
    monthly_traffic_bytes = models.BigIntegerField(default=0)
    extra_traffic_bytes = models.BigIntegerField(default=0)
    used_bytes = models.BigIntegerField(default=0)
    traffic_calc = models.CharField(max_length=16, choices=CALC, default="both")
    device = models.ForeignKey(Device, on_delete=models.PROTECT, related_name="services")
    monitor = models.ForeignKey(Monitor, on_delete=models.PROTECT, related_name="services")
    customer = models.ForeignKey(Customer, null=True, blank=True, on_delete=models.SET_NULL, related_name="services")
    reset_monthly = models.BooleanField(default=True)
    # Traffic reset period: Jalali calendar month, the customer's billing
    # period (starts_at..ends_at), or never. reset_monthly stays as a
    # synced compatibility alias (True only for jalali_monthly).
    reset_mode = models.CharField(max_length=16, choices=RESET_MODES, default="jalali_monthly")
    status = models.CharField(max_length=16, choices=STATUS, default="active")
    period_start = models.DateField(null=True, blank=True)
    # Current service period. ends_at null = no expiry auto-block.
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    # Pending renewal: next period registered ahead of time. Registering it
    # never moves the current due moment; it is applied AT ends_at.
    next_starts_at = models.DateTimeField(null=True, blank=True)
    next_ends_at = models.DateTimeField(null=True, blank=True)
    # True only when the system itself blocked the service at ends_at
    # (a manual block is never auto-restored by a renewal).
    expiry_blocked = models.BooleanField(default=False)
    # Collection accounting anchor: usage counts from this moment. NfSen is
    # date-granular, so baseline_bytes is the cumulative counter (from the
    # anchor's local date) snapshot taken when the anchor moved mid-period;
    # used = cumulative - baseline, floored at 0. last_cumulative_bytes is
    # the newest cumulative seen, the fallback snapshot source.
    period_anchor_at = models.DateTimeField(null=True, blank=True)
    baseline_bytes = models.BigIntegerField(default=0)
    last_cumulative_bytes = models.BigIntegerField(default=0)

    @property
    def total_bytes(self):
        return self.monthly_traffic_bytes + self.extra_traffic_bytes

    @property
    def remaining_bytes(self):
        return max(self.total_bytes - self.used_bytes, 0)

    @property
    def percent_used(self):
        return self.used_bytes * 100.0 / self.total_bytes if self.total_bytes else 0.0

    @property
    def full_interface(self):
        return f"{self.interface_type}{self.interface_name}"


class TrafficSample(models.Model):
    service = models.ForeignKey(Service, on_delete=models.CASCADE, related_name="samples")
    upload_bytes = models.BigIntegerField(default=0)
    download_bytes = models.BigIntegerField(default=0)
    total_bytes = models.BigIntegerField(default=0)
    # Accumulated period usage in the FlowDS DB after this collect.
    # ریز مصرف aggregates THIS, not the raw NfSen cumulative, so raw
    # file deletion/gap can never distort daily/monthly/yearly detail.
    # 0 = legacy sample written before accumulation existed.
    used_bytes = models.BigIntegerField(default=0)
    sampled_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        indexes = [models.Index(fields=["service", "sampled_at"],
                                name="sample_service_time_idx")]


class TrafficHourlyUsage(models.Model):
    """One hour of consumed bytes per service (rollup of raw samples).

    Retention: hourly rows are kept 400 days, then pruned ONLY after the
    daily row for that day is verified. Consumption totals are never
    lost — only granularity compacts (raw -> hourly -> daily forever;
    monthly/yearly are derived from daily)."""
    service = models.ForeignKey(Service, on_delete=models.CASCADE,
                                related_name="hourly_usage")
    hour_start = models.DateTimeField(db_index=True)
    delta_bytes = models.BigIntegerField(default=0)
    end_used_bytes = models.BigIntegerField(default=0)
    samples_count = models.IntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(
            fields=["service", "hour_start"], name="hourly_service_hour_uniq")]
        indexes = [models.Index(fields=["service", "hour_start"],
                                name="hourly_service_hour_idx")]


class TrafficDailyUsage(models.Model):
    """One day of consumed bytes per service. Kept FOREVER.

    Raw samples for a day may be pruned only after this row exists with
    verified=True and its delta equals the sample-derived daily delta
    exactly (byte for byte, no rounding)."""
    service = models.ForeignKey(Service, on_delete=models.CASCADE,
                                related_name="daily_usage")
    day = models.DateField(db_index=True)
    delta_bytes = models.BigIntegerField(default=0)
    end_used_bytes = models.BigIntegerField(default=0)
    samples_count = models.IntegerField(default=0)
    verified = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(
            fields=["service", "day"], name="daily_service_day_uniq")]
        indexes = [models.Index(fields=["service", "day"],
                                name="daily_service_day_idx")]


class ServicePeriodArchive(models.Model):
    """One closed traffic period, archived at reset BEFORE counters reset.

    A period reset must never destroy history: the previous period's
    quota/extra/used (and whether a collection gap overlapped it, so a
    low number is flagged as possibly uncounted instead of looking
    like real zero usage) stays readable forever.
    """
    service = models.ForeignKey(Service, on_delete=models.CASCADE,
                                related_name="period_archives")
    period_started_at = models.DateTimeField(null=True, blank=True)
    period_ended_at = models.DateTimeField()
    reset_mode = models.CharField(max_length=16, blank=True)
    reason = models.CharField(max_length=32, blank=True)
    monthly_traffic_bytes = models.BigIntegerField(default=0)
    extra_traffic_bytes = models.BigIntegerField(default=0)
    used_bytes = models.BigIntegerField(default=0)
    baseline_bytes = models.BigIntegerField(default=0)
    last_cumulative_bytes = models.BigIntegerField(default=0)
    has_gap = models.BooleanField(default=False)
    gap_started_at = models.DateTimeField(null=True, blank=True)
    gap_ended_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-period_ended_at", "-id"]


class TrafficPurchase(models.Model):
    service = models.ForeignKey(Service, on_delete=models.CASCADE, related_name="purchases")
    customer = models.ForeignKey(Customer, null=True, blank=True, on_delete=models.SET_NULL, related_name="purchases")
    bytes = models.BigIntegerField()
    note = models.CharField(max_length=512, blank=True)
    added_by = models.CharField(max_length=255, blank=True)
    source = models.CharField(max_length=16, choices=[("admin", "admin"), ("api", "api")], default="admin")
    # Stable client key for retry-safe add-traffic; NULL = legacy no-key call
    # (unique index still allows many NULLs on MySQL/SQLite).
    idempotency_key = models.CharField(max_length=128, null=True, blank=True, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    applied_at = models.DateTimeField(null=True, blank=True)


class EmailTemplate(TimeStamped):
    name = models.CharField(max_length=128, unique=True)
    subject = models.CharField(max_length=512, blank=True)
    body_html = models.TextField(blank=True)


class TrafficAlert(TimeStamped):
    percent = models.PositiveIntegerField()
    action = models.CharField(max_length=16, choices=[("limit", "limit"), ("block", "block"), ("none", "none")],
                              default="none")
    device_operation = models.BooleanField(default=False)
    email_template = models.ForeignKey(EmailTemplate, null=True, blank=True, on_delete=models.SET_NULL)
    send_email = models.BooleanField(default=False)
    send_sms = models.BooleanField(default=False)
    enabled = models.BooleanField(default=True)


class AlertFiring(models.Model):
    alert = models.ForeignKey(TrafficAlert, on_delete=models.CASCADE, related_name="firings")
    service = models.ForeignKey(Service, on_delete=models.CASCADE, related_name="alert_firings")
    period_key = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("alert", "service", "period_key")


class ApiRole(TimeStamped):
    name = models.CharField(max_length=128, unique=True)
    permissions = models.JSONField(default=list)


class ApiKey(TimeStamped):
    name = models.CharField(max_length=128)
    key_hash = models.CharField(max_length=128, unique=True)
    key_enc = models.TextField()
    expires_at = models.DateTimeField(null=True, blank=True)
    role = models.ForeignKey(ApiRole, on_delete=models.CASCADE, related_name="keys")
    last_used_at = models.DateTimeField(null=True, blank=True)


class CalendarEvent(TimeStamped):
    """Custom calendar event (Events page); date stored Gregorian, entered/displayed Jalali."""
    title_fa = models.CharField(max_length=255)
    title_en = models.CharField(max_length=255, blank=True)
    date = models.DateField(db_index=True)
    description = models.TextField(blank=True)
    is_holiday = models.BooleanField(default=False)
    repeat_yearly = models.BooleanField(default=False)  # repeats on same Jalali month/day
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name="calendar_events")

    class Meta:
        ordering = ["date", "id"]


class TranslationOverride(models.Model):
    """Editable UI translation override per language/key (frontend bundles defaults)."""
    language = models.CharField(max_length=8, choices=LANGUAGE_CHOICES, db_index=True)
    key = models.CharField(max_length=255)
    value = models.TextField()
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name="translation_overrides")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("language", "key")
        ordering = ["language", "key"]


class LogEntry(models.Model):
    KINDS = [("system", "system"), ("terminal", "terminal"), ("api", "api"), ("admin", "admin"),
             ("email", "email"), ("sms", "sms")]
    kind = models.CharField(max_length=16, choices=KINDS, db_index=True)
    actor = models.CharField(max_length=255, blank=True)
    action = models.CharField(max_length=512, blank=True)
    detail = models.TextField(blank=True)
    ip = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
