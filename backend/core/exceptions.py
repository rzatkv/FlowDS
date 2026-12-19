"""Uniform error body {detail, code, fields} localized via Accept-Language."""
from django.db import IntegrityError
from django.db.models import ProtectedError
from rest_framework.response import Response
from rest_framework.views import exception_handler

from .messages import localize_text, request_language, translate

STATUS_CODES = {401: "not_authenticated", 403: "permission_denied", 404: "not_found",
                405: "method_not_allowed", 429: "throttled"}


def flowds_exception_handler(exc, context):
    # Deleting a row still referenced with PROTECT (device/monitor with
    # services) or violating a uniqueness constraint is a client-visible
    # conflict, never a 500.
    if isinstance(exc, ProtectedError):
        lang = request_language(context.get("request"))
        return Response({"detail": translate("resource_in_use", lang),
                         "code": "resource_in_use", "fields": {}}, status=409)
    if isinstance(exc, IntegrityError):
        lang = request_language(context.get("request"))
        return Response({"detail": translate("validation_error", lang),
                         "code": "validation_error", "fields": {}}, status=400)
    response = exception_handler(exc, context)
    if response is None:
        return None
    lang = request_language(context.get("request"))
    data = response.data
    if isinstance(data, dict) and "detail" in data and len(data) == 1:
        raw = str(data["detail"])
        detail, code = localize_text(raw, lang)
        if code is None:
            code = STATUS_CODES.get(response.status_code, "generic_error")
            detail = translate(code, lang)
        response.data = {"detail": detail, "code": code, "fields": {}}
    elif isinstance(data, dict):
        fields = {}
        first_code = None
        for key, value in data.items():
            messages = []
            for item in (value if isinstance(value, list) else [value]):
                text, code = localize_text(str(item), lang)
                messages.append(text)
                if code and (first_code is None or first_code == "validation_error"):
                    first_code = code
            fields[key] = messages
        first = next((msgs[0] for msgs in fields.values() if msgs),
                     translate("generic_error", lang))
        response.data = {"detail": first, "code": first_code or "validation_error",
                         "fields": fields}
    else:
        detail, code = localize_text(str(data), lang)
        response.data = {"detail": detail, "code": code or "generic_error", "fields": {}}
    return response
