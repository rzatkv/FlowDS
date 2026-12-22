"""Idempotent add-traffic application.

A client that times out after the server applied a purchase retries the
same request; without a dedupe key that retry would add the traffic a
second time. Callers may send a stable idempotency key (body field
``idempotency_key`` or the ``Idempotency-Key`` header): the first request
creates the purchase and increments the service, a retry with the same
key/service/amount returns the existing purchase without incrementing,
and the same key with a different service or amount is a conflict.
Requests without a key keep the legacy behaviour (every call adds).
"""
import re

from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import Service, TrafficPurchase

IDEMPOTENCY_KEY_RE = re.compile(r"[A-Za-z0-9._:-]{1,128}")


class ServiceBlockedError(Exception):
    """A new purchase cannot be applied to a blocked/ended/deleted service."""


def parse_idempotency_key(request):
    """Return (key, invalid). Body wins; both present and differing is invalid."""
    body_key = None
    data = getattr(request, "data", None)
    if isinstance(data, dict) and data.get("idempotency_key") is not None:
        body_key = data.get("idempotency_key")
    header_key = request.headers.get("Idempotency-Key") or None
    if body_key is not None and header_key is not None and body_key != header_key:
        return None, True
    key = body_key if body_key is not None else header_key
    if key is None:
        return None, False
    if not isinstance(key, str) or not IDEMPOTENCY_KEY_RE.fullmatch(key):
        return None, True
    return key, False


def _existing_result(existing, service, amount):
    if existing.service_id != service.id or existing.bytes != amount:
        return existing, False, True
    return existing, False, False


def apply_add_traffic(service, amount, note, added_by, source, idempotency_key=None):
    """Apply a traffic purchase exactly once per idempotency key.

    Returns (purchase, created, conflict). Raises ServiceBlockedError when
    a NEW purchase targets a blocked/ended/deleted service; a duplicate
    retry of an already-applied purchase returns it regardless of the
    service's current status, so a timed-out client can always confirm.
    """
    with transaction.atomic():
        locked = Service.objects.select_for_update().get(pk=service.pk)
        if idempotency_key:
            existing = TrafficPurchase.objects.filter(
                idempotency_key=idempotency_key).first()
            if existing is not None:
                return _existing_result(existing, locked, amount)
        if locked.status in ("blocked", "ended", "deleted"):
            raise ServiceBlockedError(locked.status)
        try:
            # Savepoint: a concurrent request with the same key can win the
            # unique constraint between our check and this insert.
            with transaction.atomic():
                purchase = TrafficPurchase.objects.create(
                    service=locked, customer=locked.customer, bytes=amount,
                    note=note, added_by=added_by, source=source,
                    idempotency_key=idempotency_key or None,
                    applied_at=timezone.now())
        except IntegrityError:
            # select_for_update = current read: sees the winner's row even
            # under REPEATABLE READ, where a plain select uses the snapshot.
            existing = TrafficPurchase.objects.select_for_update().filter(
                idempotency_key=idempotency_key).first()
            if existing is None:
                raise
            return _existing_result(existing, locked, amount)
        locked.extra_traffic_bytes += amount
        locked.save(update_fields=["extra_traffic_bytes", "updated_at"])
        # Keep the caller's instance in sync for restore_service/serializer.
        service.extra_traffic_bytes = locked.extra_traffic_bytes
        service.status = locked.status
        return purchase, True, False
