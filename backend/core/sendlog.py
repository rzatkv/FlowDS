"""Send-attempt logging for email/SMS into the existing LogEntry history.

One row per attempt (kind="email"/"sms"): recipient in actor,
"<kind>_sent"/"<kind>_failed" in action, source/subject/provider/result
in detail. Bodies, OTP codes and credentials are NEVER stored.
Logging is fail-open: a log-write error never breaks the send.
Retention: newest 5000 rows per kind are kept.
"""
import logging

from .models import LogEntry

logger = logging.getLogger(__name__)
KEEP_PER_KIND = 5000


def log_send(kind, recipient, ok, detail=""):
    try:
        LogEntry.objects.create(
            kind=kind, actor=str(recipient)[:255],
            action=f"{kind}_{'sent' if ok else 'failed'}",
            detail=str(detail)[:1000])
        stale = list(LogEntry.objects.filter(kind=kind).order_by("-created_at", "-id")
                     .values_list("id", flat=True)[KEEP_PER_KIND:KEEP_PER_KIND + 200])
        if stale:
            LogEntry.objects.filter(id__in=stale).delete()
    except Exception as exc:  # logging must never break sending
        logger.warning("send log write failed: %s", exc)
