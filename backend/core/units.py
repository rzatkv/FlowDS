"""Traffic units: decimal display (Reza, 2026-12-19).

B, KB, MB, GB, TB with decimal thresholds: exactly 1000 GB = 1 TB
(and 1000 B = 1 KB, 1000 KB = 1 MB, 1000 MB = 1 GB). Storage and
NfSen collection stay in bytes; only presentation/conversion is decimal.
"""
import math

KB = 1000
MB = 1000 ** 2
GB = 1000 ** 3
TB = 1000 ** 4
UNITS = [("TB", TB), ("GB", GB), ("MB", MB), ("KB", KB), ("B", 1)]


def bytes_to_gb(value):
    return round(int(value or 0) / GB, 4)


def bytes_to_mb(value):
    return round(int(value or 0) / MB, 3)


def display(value):
    """{value, unit} with decimal thresholds; 1000 GB shows as 1 TB."""
    amount = int(value or 0)
    for unit, size in UNITS:
        if abs(amount) >= size:
            return {"value": round(amount / size, 3), "unit": unit}
    return {"value": 0, "unit": "B"}


def format_traffic(value, lang="fa"):
    shown = display(value)
    number = f"{shown['value']:g}"
    if lang == "fa":
        unit = {"B": "بایت", "KB": "کیلوبایت", "MB": "مگابایت",
                "GB": "گیگابایت", "TB": "ترابایت"}[shown["unit"]]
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
