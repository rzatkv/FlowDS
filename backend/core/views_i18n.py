"""Editable UI translations for the 8 supported languages.

Language list and overrides are readable by any authenticated staff member so
the UI can load them; editing overrides requires the i18n.write permission.
"""
import re

from django.db import transaction
from rest_framework import status
from rest_framework.response import Response
from rest_framework import permissions
from rest_framework.views import APIView

from .common import StaffPermission, log
from .languages import LANGUAGE_CODES, LANGUAGES
from .messages import error_response
from .models import TranslationOverride

KEY_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.\-]*$")
MAX_KEY_LENGTH = 255
MAX_VALUE_LENGTH = 5000
MAX_OVERRIDES_PER_REQUEST = 500


def _error(request, field, code="validation_error"):
    return error_response(request, code, status.HTTP_400_BAD_REQUEST, field=field)


def _overrides_payload(lang):
    rows = TranslationOverride.objects.filter(language=lang).order_by("key")
    return {"language": lang, "overrides": {row.key: row.value for row in rows}}


class LanguagesView(APIView):
    """GET /api/v1/i18n/languages/ — the 8 supported languages."""
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response(LANGUAGES)


class TranslationOverridesView(APIView):
    """GET/PATCH /api/v1/i18n/{lang}/ — read overrides / upsert (null deletes).
    Reads are public so the login page can load edited translations."""
    permission_classes = [permissions.AllowAny]

    def get(self, request, lang):
        if lang not in LANGUAGE_CODES:
            return _error(request, "language", "language_unsupported")
        return Response(_overrides_payload(lang))

    def patch(self, request, lang):
        self.required_permission = "i18n.write"
        if not StaffPermission().has_permission(request, self):
            return error_response(request, "permission_denied", status.HTTP_403_FORBIDDEN)
        if lang not in LANGUAGE_CODES:
            return _error(request, "language", "language_unsupported")
        overrides = request.data.get("overrides") if hasattr(request.data, "get") else None
        if not isinstance(overrides, dict):
            return _error(request, "overrides")
        if len(overrides) > MAX_OVERRIDES_PER_REQUEST:
            return _error(request, "overrides")
        for key, value in overrides.items():
            if (not isinstance(key, str) or len(key) > MAX_KEY_LENGTH
                    or not KEY_RE.match(key)):
                return _error(request, "overrides")
            if value is not None and (not isinstance(value, str)
                                      or len(value) > MAX_VALUE_LENGTH):
                return _error(request, "overrides")
        with transaction.atomic():
            for key, value in overrides.items():
                if value is None:
                    TranslationOverride.objects.filter(language=lang, key=key).delete()
                else:
                    TranslationOverride.objects.update_or_create(
                        language=lang, key=key,
                        defaults={"value": value, "updated_by": request.user})
        log("admin", request.user.username, "i18n overrides update",
            f"{lang}: {len(overrides)} keys", request)
        return Response(_overrides_payload(lang))
