import hashlib
import hmac
import json
import secrets
import time
import urllib.parse
import urllib.request
from datetime import timedelta

import pyotp
from django.contrib.auth import authenticate, get_user_model
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .common import check_otp, log, make_otp
from .emailing import email_configured, send_email
from .crypto import decrypt, encrypt
from .languages import LANGUAGE_CODES
from .messages import error_response, ok_detail
from .models import CaptchaChallenge, StaffProfile, SystemSettings
from .serializers import UserSerializer
from .sms import send_sms
from .throttling import AuthRateThrottle

User = get_user_model()


def session_hours():
    """Staff session lifetime (hours, 1..720) from settings; default 168 (7 days)."""
    try:
        hours = int(SystemSettings.load().session_hours)
    except Exception:
        hours = 168
    return min(720, max(1, hours))


def tokens_for(user):
    """Issue tokens honoring the staff session setting.

    Refresh token lives ``session_hours``; access token lives
    min(session_hours, 12h). Changing the setting applies to new logins.
    """
    hours = session_hours()
    refresh = RefreshToken.for_user(user)
    refresh.set_exp(lifetime=timedelta(hours=hours))
    access = refresh.access_token
    access.set_exp(lifetime=timedelta(hours=min(hours, 12)))
    return {"access": str(access), "refresh": str(refresh), "session_hours": hours,
            "user": UserSerializer(user).data}


class RefreshView(APIView):
    """Refresh access token, capped at min(session_hours, 12h); the refresh
    token itself keeps the expiry set at login (absolute session end)."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        from rest_framework_simplejwt.exceptions import TokenError
        raw = (request.data or {}).get("refresh")
        if not raw:
            return error_response(request, "refresh_required",
                                  status.HTTP_400_BAD_REQUEST, field="refresh")
        try:
            refresh = RefreshToken(raw)
        except TokenError:
            return error_response(request, "refresh_invalid", status.HTTP_401_UNAUTHORIZED)
        access = refresh.access_token
        access.set_exp(lifetime=timedelta(hours=min(session_hours(), 12)))
        return Response({"access": str(access)})


def profile_of(user):
    profile, _ = StaffProfile.objects.get_or_create(user=user)
    return profile


def verify_captcha(request):
    settings = SystemSettings.load()
    data = request.data or {}
    if settings.captcha_custom_enabled:
        cid, answer = data.get("captcha_id"), data.get("captcha_answer")
        legacy = data.get("captcha")
        if isinstance(legacy, dict):  # older frontend sent {id, code}
            cid = cid or legacy.get("id")
            answer = answer or legacy.get("code")
        elif answer is None and isinstance(legacy, str):
            answer = legacy
        # Accept Persian/Arabic digits and stray spaces; answer is upper-case.
        answer = str(answer or "").translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
        answer = "".join(answer.split()).upper()
        challenge = CaptchaChallenge.objects.filter(pk=cid, expires_at__gt=timezone.now()).first() if cid else None
        if not challenge or challenge.answer_hash != hashlib.sha256(answer.encode()).hexdigest():
            return "کپچا اشتباه است"
        challenge.delete()
    if settings.captcha_google_enabled:
        token = data.get("captcha_token") or data.get("recaptcha_token")
        if not token and isinstance(data.get("captcha"), str):
            token = data.get("captcha")
        secret = decrypt(settings.google_secret_enc)
        if not token:
            return "کپچا لازم است"
        payload = urllib.parse.urlencode({"secret": secret, "response": token}).encode()
        try:
            with urllib.request.urlopen("https://www.google.com/recaptcha/api/siteverify",
                                        data=payload, timeout=10) as resp:
                result = json.loads(resp.read().decode())
            if not result.get("success"):
                return "کپچا اشتباه است"
        except Exception:
            return "بررسی کپچا ناموفق بود"
    return None


class CaptchaView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def get(self, request):
        alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
        answer = "".join(secrets.choice(alphabet) for _ in range(5))
        challenge = CaptchaChallenge.objects.create(
            answer_hash=hashlib.sha256(answer.encode()).hexdigest(),
            expires_at=timezone.now() + timedelta(minutes=5))
        texts = "".join(
            f'<text x="{18 + i * 26}" y="{34 + (i % 2) * 6}" font-size="26" font-family="monospace" '
            f'fill="#1f3a5f" transform="rotate({(i - 2) * 7} {18 + i * 26} 32)">{c}</text>'
            for i, c in enumerate(answer))
        lines = "".join(f'<line x1="0" y1="{8 + i * 14}" x2="160" y2="{20 + i * 10}" stroke="#9db8d2"/>'
                        for i in range(4))
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="56">'
               f'<rect width="160" height="56" fill="#eef3f8"/>{lines}{texts}</svg>')
        return Response({"captcha_id": challenge.id, "image_svg": svg})


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        error = verify_captcha(request)
        if error:
            return error_response(request, "captcha_invalid", 400, field="captcha")
        user = authenticate(username=request.data.get("username"), password=request.data.get("password"))
        if not user or not user.is_active:
            return error_response(request, "invalid_credentials", 401)
        profile = profile_of(user)
        if profile.totp_enabled:
            challenge = secrets.token_urlsafe(32)
            from django.core.cache import cache
            cache.set(f"2fa:{challenge}", {"user_id": user.id, "attempts": 0}, timeout=300)
            return Response({"requires_2fa": True, "challenge": challenge})
        log("admin", user.username, "login", "", request)
        return Response(tokens_for(user))


TOTP_MAX_ATTEMPTS = 5


class Login2faView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        from django.core.cache import cache
        key = f"2fa:{request.data.get('challenge')}"
        state = cache.get(key)
        if isinstance(state, int):  # legacy challenge format
            state = {"user_id": state, "attempts": 0}
        if not state:
            return error_response(request, "two_factor_challenge_expired", 400)
        user = User.objects.filter(pk=state["user_id"], is_active=True).first()
        profile = profile_of(user) if user else None
        secret = decrypt(profile.totp_secret_enc) if profile else ""
        if not secret or not pyotp.TOTP(secret).verify(str(request.data.get("code", "")), valid_window=1):
            state["attempts"] = state.get("attempts", 0) + 1
            if state["attempts"] >= TOTP_MAX_ATTEMPTS:
                cache.delete(key)  # challenge burned; log in again
            else:
                cache.set(key, state, timeout=300)
            return error_response(request, "two_factor_code_invalid", 401)
        cache.delete(key)
        log("admin", user.username, "login 2fa", "", request)
        return Response(tokens_for(user))


class PhoneRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        phone = str(request.data.get("phone", "")).strip()
        # An empty phone must never match profiles with no phone set.
        profile = StaffProfile.objects.filter(phone=phone, user__is_active=True).first() if phone else None
        if profile:
            code = make_otp(phone, "phone_login")
            send_sms(phone, f"کد ورود FlowDS: {code}", source="phone_login")
        return Response(ok_detail(request, "code_sent_if_phone_registered"))


class PhoneVerifyView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        phone = str(request.data.get("phone", "")).strip()
        profile = StaffProfile.objects.filter(phone=phone, user__is_active=True).first() if phone else None
        if not profile or not check_otp(phone, "phone_login", request.data.get("code")):
            return error_response(request, "invalid_code", 401)
        log("admin", profile.user.username, "login phone", "", request)
        return Response(tokens_for(profile.user))


class GoogleLoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        credential = str(request.data.get("credential", "") or "")
        settings = SystemSettings.load()
        if not settings.google_login_enabled or not settings.google_client_id:
            return error_response(request, "google_not_configured", 403)
        if not credential:
            return error_response(request, "google_invalid", 401)
        try:
            url = "https://oauth2.googleapis.com/tokeninfo?id_token=" + urllib.parse.quote(credential)
            with urllib.request.urlopen(url, timeout=10) as resp:
                info = json.loads(resp.read().decode())
        except Exception:
            return error_response(request, "google_invalid", 401)
        if info.get("aud") != settings.google_client_id:
            return error_response(request, "google_invalid", 401)
        if info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
            return error_response(request, "google_invalid", 401)
        # An empty/unverified email must never match a staff profile with
        # no google_email set (that was an authentication bypass).
        email = str(info.get("email", "") or "").strip().lower()
        verified = info.get("email_verified")
        if not email or verified not in (True, "true", "True"):
            return error_response(request, "google_invalid", 401)
        profile = StaffProfile.objects.filter(google_email__iexact=email,
                                              user__is_active=True).first()
        user = profile.user if profile else User.objects.filter(
            email__iexact=email, is_active=True).first()
        if not user:
            return error_response(request, "google_not_linked", 403)
        log("admin", user.username, "login google", "", request)
        return Response(tokens_for(user))


class TelegramLoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        data = dict(request.data or {})
        received = str(data.pop("hash", ""))
        settings = SystemSettings.load()
        if not settings.telegram_login_enabled:
            return error_response(request, "telegram_not_configured", 403)
        bot_token = decrypt(settings.telegram_bot_token_enc)
        if not bot_token:
            return error_response(request, "telegram_not_configured", 403)
        check = "\n".join(f"{k}={data[k]}" for k in sorted(data) if data[k] not in (None, ""))
        secret = hashlib.sha256(bot_token.encode()).digest()
        expected = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, received):
            return error_response(request, "telegram_signature_invalid", 401)
        try:
            auth_date = int(data.get("auth_date", 0))
        except (TypeError, ValueError):
            return error_response(request, "telegram_expired", 401)
        if abs(time.time() - auth_date) > 86400:
            return error_response(request, "telegram_expired", 401)
        telegram_id = str(data.get("id", "") or "").strip()
        profile = StaffProfile.objects.filter(telegram_id=telegram_id,
                                              user__is_active=True).first() if telegram_id else None
        if not profile:
            return error_response(request, "telegram_not_linked", 403)
        log("admin", profile.user.username, "login telegram", "", request)
        return Response(tokens_for(profile.user))


def _find_user(identifier):
    if not identifier:
        return None  # empty must never match users/profiles with blank fields
    profile = StaffProfile.objects.filter(phone=identifier).first()
    return (User.objects.filter(username=identifier).first()
            or User.objects.filter(email__iexact=identifier).first()
            or (profile.user if profile else None))


class PasswordForgotView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        identifier = str(request.data.get("identifier", "")).strip()
        channel = request.data.get("channel", "email")
        user = _find_user(identifier)
        if user:
            code = make_otp(identifier, "password_reset")
            if channel == "sms":
                profile = profile_of(user)
                send_sms(profile.phone or identifier, f"کد بازیابی رمز FlowDS: {code}", source="password_recovery")
            elif user.email:
                send_email("بازیابی رمز عبور FlowDS", f"کد بازیابی رمز عبور شما: {code}",
                           [user.email], source="password_recovery")
        return Response(ok_detail(request, "code_sent_if_exists"))


class PasswordResetView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthRateThrottle]

    def post(self, request):
        identifier = str(request.data.get("identifier", "")).strip()
        new_password = str(request.data.get("new_password", ""))
        if len(new_password) < 8:
            # Validate before consuming the one-time code.
            return error_response(request, "password_too_short", 400, field="new_password")
        user = _find_user(identifier)
        if not user or not check_otp(identifier, "password_reset", request.data.get("code")):
            return error_response(request, "invalid_code", 400)
        user.set_password(new_password)
        user.save()
        log("admin", user.username, "password reset", "", request)
        return Response(ok_detail(request, "password_changed"))


class MeView(APIView):
    def get(self, request):
        return Response(UserSerializer(request.user, context={"request": request}).data)

    def patch(self, request):
        from django.core.exceptions import ValidationError as DjangoValidationError
        from django.core.validators import validate_email
        user = request.user
        profile = profile_of(user)
        # Login identifiers (phone / telegram / google email) must stay
        # unique across staff, or login lookups become ambiguous.
        for field in ("phone", "telegram_id", "google_email"):
            if field in request.data:
                value = str(request.data[field] or "").strip()
                if field == "google_email":
                    value = value.lower()
                    if value:
                        try:
                            validate_email(value)
                        except DjangoValidationError:
                            return error_response(request, "validation_error", 400,
                                                  field="google_email")
                if value and StaffProfile.objects.filter(**{field: value}) \
                        .exclude(pk=profile.pk).exists():
                    return error_response(request, "validation_error", 400, field=field)
                setattr(profile, field, value)
        if "theme" in request.data:
            theme = request.data.get("theme")
            if isinstance(theme, dict):
                mode = theme.get("mode")
                preset = str(theme.get("preset") or "")[:64]
                try:
                    updated_at = int(theme.get("updated_at") or 0)
                except (TypeError, ValueError):
                    updated_at = 0
                if mode in ("light", "dark", "auto"):
                    current = profile.theme if isinstance(profile.theme, dict) else {}
                    # Newest explicit choice wins; stale writes never flip it.
                    if updated_at >= int(current.get("updated_at") or 0):
                        profile.theme = {"mode": mode, "preset": preset, "updated_at": updated_at}
        if "email" in request.data:
            email = str(request.data["email"] or "").strip()
            if email:
                try:
                    validate_email(email)
                except DjangoValidationError:
                    return error_response(request, "validation_error", 400, field="email")
            user.email = email
        for field in ("first_name", "last_name"):
            if field in request.data:
                setattr(user, field, str(request.data[field] or "")[:150])
        user.save()
        avatar = request.FILES.get("avatar")
        if avatar:
            from .serializers import validate_avatar
            from rest_framework import serializers as drf_serializers
            try:
                validate_avatar(avatar)
            except drf_serializers.ValidationError as exc:
                return Response({"detail": str(exc.detail[0]), "fields": {"avatar": [str(exc.detail[0])]}},
                                status=400)
            profile.avatar = avatar
        profile.save()
        return Response(UserSerializer(user, context={"request": request}).data)


class MePasswordView(APIView):
    def post(self, request):
        if not request.user.check_password(request.data.get("current_password", "")):
            return error_response(request, "current_password_wrong", 400)
        new_password = str(request.data.get("new_password", ""))
        if len(new_password) < 8:
            return error_response(request, "password_too_short", 400, field="new_password")
        request.user.set_password(new_password)
        request.user.save()
        return Response(ok_detail(request, "password_changed"))


def _totp_attempts_exceeded(user):
    from django.core.cache import cache
    key = f"totp-attempts:{user.id}"
    attempts = cache.get(key, 0) + 1
    cache.set(key, attempts, timeout=300)
    return attempts > TOTP_MAX_ATTEMPTS


def _totp_attempts_reset(user):
    from django.core.cache import cache
    cache.delete(f"totp-attempts:{user.id}")


class TotpSetupView(APIView):
    def post(self, request):
        profile = profile_of(request.user)
        if profile.totp_enabled:
            # Replacing an active secret requires proving possession of
            # the current one (or the account password) — a hijacked
            # session alone must not be able to swap the second factor.
            current = decrypt(profile.totp_secret_enc)
            code = str(request.data.get("current_code", "") or "")
            password = str(request.data.get("current_password", "") or "")
            proven = (current and code
                      and pyotp.TOTP(current).verify(code, valid_window=1)) \
                or (password and request.user.check_password(password))
            if not proven:
                if _totp_attempts_exceeded(request.user):
                    return error_response(request, "throttled", 429)
                return error_response(request, "two_factor_code_invalid", 400,
                                      field="current_code")
            _totp_attempts_reset(request.user)
        secret = pyotp.random_base32()
        # Pending only: the active secret stays untouched until enable
        # verifies a code from the new authenticator, so abandoning
        # setup cannot lock the user out.
        from django.core.cache import cache
        cache.set(f"totp-pending:{request.user.id}", encrypt(secret), timeout=600)
        url = pyotp.TOTP(secret).provisioning_uri(name=request.user.username, issuer_name="FlowDS")
        return Response({"secret": secret, "otpauth_url": url})


class TotpEnableView(APIView):
    def post(self, request):
        from django.core.cache import cache
        profile = profile_of(request.user)
        pending = cache.get(f"totp-pending:{request.user.id}")
        secret = decrypt(pending) if pending else decrypt(profile.totp_secret_enc)
        if not secret or not pyotp.TOTP(secret).verify(str(request.data.get("code", "")), valid_window=1):
            if _totp_attempts_exceeded(request.user):
                return error_response(request, "throttled", 429)
            return error_response(request, "invalid_code", 400)
        _totp_attempts_reset(request.user)
        profile.totp_secret_enc = encrypt(secret)
        profile.totp_enabled = True
        profile.save(update_fields=["totp_secret_enc", "totp_enabled"])
        cache.delete(f"totp-pending:{request.user.id}")
        return Response(ok_detail(request, "two_factor_enabled"))


class TotpDisableView(APIView):
    def post(self, request):
        profile = profile_of(request.user)
        secret = decrypt(profile.totp_secret_enc)
        if secret and profile.totp_enabled and not pyotp.TOTP(secret).verify(
                str(request.data.get("code", "")), valid_window=1):
            if _totp_attempts_exceeded(request.user):
                return error_response(request, "throttled", 429)
            return error_response(request, "invalid_code", 400)
        _totp_attempts_reset(request.user)
        profile.totp_enabled = False
        profile.totp_secret_enc = ""
        profile.save(update_fields=["totp_enabled", "totp_secret_enc"])
        from django.core.cache import cache
        cache.delete(f"totp-pending:{request.user.id}")
        return Response(ok_detail(request, "two_factor_disabled"))


class SettingsView(APIView):
    permission_classes = [permissions.AllowAny]
    required_permission = "settings.view"

    def _data(self, settings):
        return {
            "captcha_google_enabled": settings.captcha_google_enabled,
            "captcha_custom_enabled": settings.captcha_custom_enabled,
            "google_site_key": settings.google_site_key,
            "has_google_secret": bool(settings.google_secret_enc),
            "google_client_id": settings.google_client_id,
            "google_login_enabled": settings.google_login_enabled,
            "telegram_bot_username": settings.telegram_bot_username,
            "telegram_login_enabled": settings.telegram_login_enabled,
            "has_telegram_bot_token": bool(settings.telegram_bot_token_enc),
            "sms_provider": settings.sms_provider,
            "sms_username": settings.sms_username,
            "has_sms_password": bool(settings.sms_password_enc),
            "has_sms_api_key": bool(settings.sms_api_key_enc),
            "sms_sender": settings.sms_sender,
            "sms_template": settings.sms_template,
            "email_host": settings.email_host,
            "email_port": settings.email_port,
            "email_username": settings.email_username,
            "has_email_password": bool(settings.email_password_enc),
            "email_from_address": settings.email_from_address,
            "email_from_name": settings.email_from_name,
            "email_security": settings.email_security,
            "email_timeout": settings.email_timeout,
            "language": settings.language,
            "panel_name_fa": settings.panel_name_fa,
            "panel_name_en": settings.panel_name_en,
            "session_hours": settings.session_hours,
            "terminal_enabled": settings.terminal_enabled,
            "terminal_device_ids": settings.terminal_device_ids or [],
        }

    def get(self, request):
        from .common import StaffPermission
        settings = SystemSettings.load()
        if not (request.user and request.user.is_authenticated):
            # Public subset the login page needs (captcha + language + names).
            data = self._data(settings)
            return Response({k: data[k] for k in (
                "captcha_google_enabled", "captcha_custom_enabled", "google_site_key",
                "google_client_id", "google_login_enabled", "telegram_bot_username",
                "telegram_login_enabled", "language", "panel_name_fa", "panel_name_en")})
        if not StaffPermission().has_permission(request, self):
            return error_response(request, "permission_denied", status.HTTP_403_FORBIDDEN)
        return Response(self._data(settings))

    def patch(self, request):
        self.required_permission = "settings.edit"
        from .common import StaffPermission
        if not StaffPermission().has_permission(request, self):
            return error_response(request, "permission_denied", status.HTTP_403_FORBIDDEN)
        settings = SystemSettings.load()
        if "session_hours" in request.data:
            value = request.data["session_hours"]
            if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= 720:
                return error_response(request, "session_hours_invalid", status.HTTP_400_BAD_REQUEST, field="session_hours")
            settings.session_hours = value
        if "language" in request.data and request.data["language"] not in LANGUAGE_CODES:
            return error_response(request, "language_unsupported", status.HTTP_400_BAD_REQUEST, field="language")
        if "terminal_enabled" in request.data:
            settings.terminal_enabled = bool(request.data["terminal_enabled"])
        if "terminal_device_ids" in request.data:
            from .models import Device
            raw = request.data["terminal_device_ids"]
            if not isinstance(raw, list) or any(isinstance(x, bool) or not isinstance(x, int) for x in raw):
                return error_response(request, "validation_error", status.HTTP_400_BAD_REQUEST,
                                      field="terminal_device_ids")
            settings.terminal_device_ids = list(
                Device.objects.filter(id__in=raw).values_list("id", flat=True))
        if "sms_provider" in request.data \
                and request.data["sms_provider"] not in ("melipayamak", "ippanel"):
            return error_response(request, "validation_error", 400, field="sms_provider")
        if "email_security" in request.data \
                and request.data["email_security"] not in ("tls", "ssl", "none"):
            return error_response(request, "validation_error", 400, field="email_security")
        for num_field, lo, hi in (("email_port", 1, 65535), ("email_timeout", 1, 120)):
            if num_field in request.data:
                value = request.data[num_field]
                if isinstance(value, bool) or not isinstance(value, int) or not lo <= value <= hi:
                    return error_response(request, "validation_error", 400, field=num_field)
                setattr(settings, num_field, value)
        if "email_from_address" in request.data and request.data["email_from_address"]:
            from django.core.validators import validate_email
            from django.core.exceptions import ValidationError
            try:
                validate_email(str(request.data["email_from_address"]))
            except ValidationError:
                return error_response(request, "validation_error", 400, field="email_from_address")
        bool_fields = ["captcha_google_enabled", "captcha_custom_enabled",
                       "google_login_enabled", "telegram_login_enabled"]
        for field in bool_fields:
            if field in request.data and not isinstance(request.data[field], bool):
                return error_response(request, "validation_error", 400, field=field)
        plain = bool_fields + ["google_site_key", "google_client_id",
                               "telegram_bot_username", "sms_provider", "sms_username",
                               "sms_sender", "sms_template", "language",
                               "email_host", "email_username", "email_from_address",
                               "email_from_name", "email_security",
                               "panel_name_fa", "panel_name_en"]
        for field in plain:
            if field in request.data:
                value = request.data[field]
                if field not in bool_fields and not isinstance(value, str):
                    return error_response(request, "validation_error", 400, field=field)
                setattr(settings, field, value)
        secrets_map = {"google_secret": "google_secret_enc", "telegram_bot_token": "telegram_bot_token_enc",
                       "sms_password": "sms_password_enc", "sms_api_key": "sms_api_key_enc",
                       "email_password": "email_password_enc"}
        for field, target in secrets_map.items():
            if request.data.get(field):
                setattr(settings, target, encrypt(str(request.data[field])))
        settings.save()
        log("admin", request.user.username, "settings update", "", request)
        return Response(self._data(settings))


class EmailTestView(APIView):
    """Send a test email through the saved SMTP settings (settings.edit)."""
    required_permission = "settings.edit"

    def post(self, request):
        from .common import StaffPermission
        if not StaffPermission().has_permission(request, self):
            return error_response(request, "permission_denied", status.HTTP_403_FORBIDDEN)
        recipient = str(request.data.get("to", "")).strip()
        from django.core.exceptions import ValidationError
        from django.core.validators import validate_email
        try:
            validate_email(recipient)
        except ValidationError:
            return error_response(request, "validation_error", 400, field="to")
        if not email_configured():
            return error_response(request, "email_not_configured", 400, field="email_host")
        try:
            send_email("FlowDS", "FlowDS test email.", [recipient], raise_on_error=True, source="test")
        except Exception as exc:
            return Response({"sent": False, "detail": str(exc)[:300], "error": str(exc)[:300]}, status=502)
        log("admin", request.user.username, "email test sent", recipient, request)
        return Response({"sent": True, **ok_detail(request, "email_test_sent")})
