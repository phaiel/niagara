"""Pure data contracts, unit conversions and quality checks."""

import math
import datetime as dt

UTC = dt.timezone.utc


def coerce(data_type, value):
    if value is None:
        return None
    if data_type == "boolean":
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)) and not isinstance(value, bool) and value in (0, 1):
            return bool(value)
        if str(value).lower().strip() in ("on", "true", "1", "open", "heating"):
            return True
        if str(value).lower().strip() in ("off", "false", "0", "closed", "idle"):
            return False
        raise ValueError("boolean expected")
    if data_type == "number":
        if isinstance(value, bool):
            raise ValueError("number expected")
        n = float(value)
        if not math.isfinite(n):
            raise ValueError("finite number required")
        return n
    if data_type == "text":
        return str(value)[:512]
    raise ValueError("unsupported signal type")


def normalize_viessmann(feature, property_name, unit):
    props = feature.get("properties", {})
    if props.get("status", {}).get("value") in ("error", "notConnected"):
        return None
    prop = props.get(property_name, {})
    value = prop.get("value")
    if value is not None and prop.get("unit") == "celsius" and unit == "°F":
        return float(value) * 1.8 + 32
    return value


def water_heat_btu_per_hour(gpm, supply_f, return_f):
    if gpm is None or supply_f is None or return_f is None:
        return None
    gpm, supply_f, return_f = map(float, (gpm, supply_f, return_f))
    if not all(map(math.isfinite, (gpm, supply_f, return_f))) or gpm < 0:
        return None
    return 500 * gpm * (supply_f - return_f)


def counter_transition(previous_starts, current_starts, previous_active, current_active):
    if previous_starts is None or current_starts is None:
        return None
    delta = current_starts - previous_starts
    if delta < 0:
        return "counter_reset"
    if delta > 1 or delta == 1 and previous_active is not None and previous_active == current_active:
        return "unobserved_start"
    return None
