"""Traffic units: binary, exactly like NetFlow/NfSen (Reza, 2026-12-19).

Display thresholds (Reza, 2026-12-20): at least 1 GiB shows GiB
(1024 GiB = 1 TiB); below 1 GiB down to 1 MiB shows MiB; below
1 MiB shows exact whole bytes. Never a fraction of GiB, never KiB. NetFlow shows GiB, so the panel
shows GiB too: 7.74 GiB on NetFlow is 7.74 GiB here, never 8.3 GB.
Storage, NfSen collection and every calculation stay in exact raw
bytes with no rounding; only the displayed headline matches NetFlow's
two-decimal presentation. The *_gb API field names are kept for
compatibility, but their values are GiB.
"""
from decimal import Decimal

KIB = 1024
MIB = 1024 ** 2
GIB = 1024 ** 3
TIB = 1024 ** 4
# Compatibility aliases (values are binary now).
KB, MB, GB, TB = KIB, MIB, GIB, TIB
UNITS = [("TiB", TIB), ("GiB", GIB), ("MiB", MIB), ("B", 1)]


def bytes_to_gb(value):
    """Exact GiB value of raw bytes; no rounding."""
    return int(value or 0) / GIB


def bytes_to_mb(value):
    """Exact MiB value of raw bytes; no rounding."""
    return int(value or 0) / MIB


def display(value):
    """{value, unit} with binary thresholds, NetFlow-style two decimals.

    1024 GiB shows as 1 TiB. The underlying byte count is never
    rounded; this is presentation only, identical to NetFlow.
    """
    amount = int(value or 0)
    if abs(amount) < MIB:
        return {"value": amount, "unit": "B"}
    for unit, size in UNITS:
        if abs(amount) >= size:
            return {"value": round(amount / size, 2), "unit": unit}
    return {"value": amount, "unit": "B"}


def format_traffic(value, lang="fa"):
    shown = display(value)
    number = str(int(shown["value"])) if shown["unit"] == "B" else f"{shown['value']:g}"
    unit = shown["unit"]
    if lang == "fa":
        unit = {"MiB": "مگابایت", "B": "بایت"}.get(unit, unit)
    return f"{number} {unit}"


def gb_to_bytes(gb):
    """Validate a GiB amount (fractional allowed) and convert to bytes.

    Uses Decimal so the entered amount converts exactly; the result
    is whole bytes because storage is bytes.
    """
    if isinstance(gb, bool):
        raise ValueError("gb must be a number")
    try:
        number = Decimal(str(gb))
    except Exception:
        raise ValueError("gb must be a number") from None
    if not number.is_finite() or number < 0:
        raise ValueError("gb must be a non-negative number")
    return int((number * GIB).to_integral_value())


def parse_integer_bytes(raw):
    """Whole-byte amount or None: fractional values are rejected, never
    truncated (1.5 and "1.5" are invalid; 100, "100" and 100.0 pass)."""
    if isinstance(raw, bool) or raw is None:
        return None
    try:
        number = Decimal(str(raw).strip())
    except Exception:
        return None
    if not number.is_finite() or number != number.to_integral_value():
        return None
    return int(number)


def parse_traffic_amount(data):
    """Add-traffic input: `gb` (GiB, preferred) or legacy `bytes`.

    Returns (amount_bytes, error_field); error_field is None on success.
    """
    if isinstance(data, dict) and data.get("gb") is not None:
        try:
            amount = gb_to_bytes(data["gb"])
        except ValueError:
            return 0, "gb"
        return (amount, None) if amount > 0 else (0, "gb")
    raw = data.get("bytes", 0) if isinstance(data, dict) else 0
    amount = parse_integer_bytes(raw)
    if amount is None:
        return 0, "bytes"
    return (amount, None) if amount > 0 else (0, "bytes")
