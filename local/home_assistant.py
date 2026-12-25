"""Read-only HA adapter. Entity bindings deliberately configured per installation.
REST snapshot polling is a baseline, not an exact state-edge recorder.
"""

from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.parse import urlsplit
import json, math
from primitives import coerce


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


OPENER = build_opener(NoRedirect)


def fetch_states(base, token):
    u = urlsplit(base)
    if u.scheme not in ("http", "https") or not u.hostname or u.username or u.password or u.query or u.fragment:
        raise ValueError("Invalid Home Assistant base URL")
    url = base.rstrip("/") + "/api/states"
    with OPENER.open(
        Request(url, headers={"Authorization": "Bearer " + token, "Accept": "application/json"}, method="GET"),
        timeout=15,
    ) as r:
        raw = r.read(16 * 1024 * 1024 + 1)
        if len(raw) > 16 * 1024 * 1024:
            raise ValueError("HA response exceeds limit")
        data = json.loads(raw)
    if not isinstance(data, list):
        raise ValueError("Unexpected HA response")
    return {s["entity_id"]: s for s in data if isinstance(s, dict) and isinstance(s.get("entity_id"), str)}


def normalize(entity, spec):
    if not entity or entity.get("state") in ("unknown", "unavailable", None):
        return None
    b = spec["binding"]
    attrs = entity.get("attributes") or {}
    attribute = b.get("attribute")
    value = attrs.get(attribute) if attribute else entity.get("state")
    if value in (None, "unknown", "unavailable"):
        return None
    if "value_map" in b:
        value = b["value_map"].get(str(value))
        if value is None:
            return None
    if spec["data_type"] == "number":
        value = coerce("number", value)
        source_unit = b.get("unit") or attrs.get("unit_of_measurement")
        if spec.get("unit") == "°F":
            if source_unit in ("°C", "C", "celsius"):
                value = value * 1.8 + 32
            elif source_unit not in ("°F", "F", "fahrenheit"):
                return None  # unknown unit is not °F by assumption
        if b.get("scale") is not None:
            value = value * float(b["scale"]) + float(b.get("offset", 0))
        return value if math.isfinite(value) else None
    return coerce(spec["data_type"], value)
