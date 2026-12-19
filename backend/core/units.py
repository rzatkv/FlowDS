"""Traffic units: gigabytes are the working unit (Reza, 2026-12-19).

1 GB = 1024**3 bytes, 1 MB = 1024**2 bytes. Storage and NfSen collection
stay in bytes (source truth); conversion happens at the API/presentation
layer only. Values under 1 GB are displayed in MB.
"""
import math

GB = 1024 ** 3
MB = 1024 ** 2


def bytes_to_gb(value):
    return round(int(value or 0) / GB, 4)


def bytes_to_mb(value):
    return round(int(value or 0) / MB, 3)


def display(value):
    """{value, unit} choosing MB when under 1 GB."""
    amount = int(value or 0)
    if abs(amount) < GB:
        return {"value": bytes_to_mb(amount), "unit": "MB"}
    return {"value": round(amount / GB, 3), "unit": "GB"}


def format_traffic(value, lang="fa"):
    shown = display(value)
    number = f"{shown['value']:g}"
    if lang == "fa":
        unit = "گیگابایت" if shown["unit"] == "GB" else "مگابایت"
        return f"{number} {unit}"
    return f"{number} {shown['unit']}"


def gb_to_bytes(gb):
    """Validate a GB amount (fractional allowed) and convert to bytes."""
    if isinstance(gb, bool):
        raise ValueError("gb must be a number")
    try:
        number = float(gb)
    except (TypeError, ValueError):
        raise ValueError("gb must be a number") from None
    if not math.isfinite(number) or number < 0:
        raise ValueError("gb must be a non-negative number")
    return int(round(number * GB))


def parse_traffic_amount(data):
    """Add-traffic input: `gb` (preferred) or legacy `bytes`.

    Returns (amount_bytes, error_field); error_field is None on success.
    """
    if isinstance(data, dict) and data.get("gb") is not None:
        try:
            amount = gb_to_bytes(data["gb"])
        except ValueError:
            return 0, "gb"
        return (amount, None) if amount > 0 else (0, "gb")
    raw = data.get("bytes", 0) if isinstance(data, dict) else 0
    if isinstance(raw, bool):
        return 0, "bytes"
    try:
        amount = int(raw)
    except (TypeError, ValueError):
        return 0, "bytes"
    return (amount, None) if amount > 0 else (0, "bytes")
