"""Configuration registry mutation validation shared with the hosted contract."""

import copy, datetime as dt
import api
from contract import CONTRACT, fail
from model_rules import STORAGE, check_private, check_record, fields_of, find, invalid, same_json


def candidate(m, coll, rid, body, method):
    """The stored record a POST or PATCH would produce, or an APIError. Nothing is written."""
    definition = CONTRACT["mutations"].get(coll)
    if not definition:
        fail("method_not_allowed", "Resource is read-only.", "Only configuration resources accept POST or PATCH.", 405)
    if not isinstance(body, dict):
        invalid("Request must be a JSON object.")
    check_private(body)
    existing = find(m, coll, rid) if rid else None
    if method == "PATCH" and not existing:
        fail("not_found", "Resource not found.", "Retrieve the resource first.", 404)
    changes = {k: v for k, v in body.items() if not (k == "id" and method == "POST")}
    if unknown := changes.keys() - definition["fields"].keys():
        invalid("Unknown or read-only field: " + min(unknown))
    new_id = rid or body.get("id")
    if not new_id and coll == "connections":
        new_id = f"{body.get('from_port_id')}>{body.get('to_port_id')}"
    if method == "POST" and find(m, coll, new_id):
        fail("resource_exists", "A resource with this ID already exists.", "GET or PATCH the existing resource.", 409)
    current = fields_of(coll, existing) if existing else {}
    for key in definition["immutable"] if existing else ():
        if key in changes and not same_json(changes[key], current.get(key)):
            invalid(f"Immutable field: {key}; create a new resource to preserve history.")
    data = copy.deepcopy(definition["defaults"]) | current | changes
    check_record(m, coll, new_id, data)
    return (existing or {}) | {"id": new_id} | {STORAGE.get(k, k): v for k, v in data.items()}


def preview(coll, record):
    r = api.canonical(coll, record)
    return api.projection(
        "simulation_" + api.encode(coll + ":" + record["id"]),
        "configuration_simulation",
        live_mode=False,
        simulated=True,
        valid=True,
        resource=r,
        **({"connection": r} if coll == "connections" else {}),
        explanation="Valid configuration. No model or physical equipment was changed.",
    )


# SQL mirror only tables needed by telemetry FKs and Grafana; no deletion.
# In foreign-key order, which seeding relies on.
COLUMNS = {
    "sources": ("source", ["id", "label", "kind"]),
    "assets": ("asset", ["id", "name", "kind", "meta", "provisional"]),
    "ports": ("port", ["id", "asset_id", "name", "medium", "direction"]),
    "connections": ("connection", ["id", "from_port", "to_port", "kind", "provisional", "meta"]),
    "rooms": ("room", ["id", "name", "floor", "meta", "provisional"]),
    "zones": ("zone", ["id", "name", "room_id", "manifold_id", "thermostat_id", "valve_id", "meta", "provisional"]),
    "signals": (
        "signal",
        ["id", "asset_id", "zone_id", "label", "data_type", "unit", "expected_seconds", "source_id", "binding", "meta"],
    ),
}


def mirror(c, coll, r, on_conflict="update"):
    """Copy one configuration record into its table. Seeding keeps an existing row; a write updates it."""
    if coll not in COLUMNS:
        return
    from psycopg.types.json import Jsonb

    table, cols = COLUMNS[coll]
    values = [Jsonb(r.get(k, {})) if k in ("meta", "binding") else r.get(k) for k in cols]
    conflict = (
        " ON CONFLICT DO NOTHING"
        if on_conflict == "keep"
        else " ON CONFLICT(id) DO UPDATE SET " + ",".join(k + "=excluded." + k for k in cols if k != "id")
    )
    c.execute(
        "INSERT INTO " + table + "(" + ",".join(cols) + ") VALUES(" + ",".join(["%s"] * len(cols)) + ")" + conflict,
        values,
    )


def persist(c, m, coll, record, method):
    from psycopg.types.json import Jsonb

    existing = next((x for x in m[coll] if x["id"] == record["id"]), None)
    if existing and same_json(existing, record):
        return api.expand(coll, api.canonical(coll, record), {}, m)
    at = api.iso(dt.datetime.now(dt.timezone.utc))
    record["created_at"] = existing.get("created_at") if existing else at
    record["updated_at"] = at
    next_model = copy.deepcopy(m)
    next_model[coll] = [x for x in next_model[coll] if x["id"] != record["id"]] + [record]
    # Runtime status lives only in the normalized source table.
    for src in next_model["sources"]:
        for k in ("last_ok", "last_contact", "last_error"):
            src.pop(k, None)
    mirror(c, coll, record)
    c.execute(
        "INSERT INTO model_configuration(id,revision,document) VALUES(1,1,%s) ON CONFLICT(id) DO UPDATE SET revision=model_configuration.revision+1,document=excluded.document",
        (Jsonb(next_model),),
    )
    return api.expand(coll, api.canonical(coll, record), {}, next_model)
