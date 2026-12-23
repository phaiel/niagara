"""What makes a configuration record, and a whole model, valid.

One set of rules with three callers: API writes (mutations.py), collector start-up (server.py) and the
model lint (scripts/lint_model.py). worker/rules.js is the same module for the hosted engine; the vectors
in tests/contract-vectors.json hold the two together. Constants come from the contract.
"""

import math
import re

from contract import CONTRACT, MODEL, APIError, fail

STORAGE = MODEL["storage_names"]
MEDIA = MODEL["connection_media"]
ID_PATTERN = re.compile(MODEL["id_pattern"])
FORBIDDEN = {*MODEL["private_fields"], *MODEL["reserved_fields"]}
MAX_STRING = 512
RECORD_KEYS = {"id", "created_at", "updated_at"}


def invalid(message):
    fail("invalid_body", message, "Use the documented request schema and existing resource IDs.", 422)


def find(model, collection, rid):
    return next((r for r in model.get(collection, []) if r["id"] == rid), None)


def same_json(a, b):
    """JSON equality: key order is irrelevant, 1 equals 1.0, and true is not 1."""
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same_json(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(same_json(x, y) for x, y in zip(a, b))
    return a == b


def check_private(value):
    if isinstance(value, dict):
        for key, child in value.items():
            if key.lower() in FORBIDDEN:
                invalid("Secret or reserved field: " + key)
            check_private(child)
    elif isinstance(value, list):
        for child in value:
            check_private(child)


def _is_number(value):
    return type(value) in (int, float) and math.isfinite(value)


TYPES = {
    "string": lambda v, s: isinstance(v, str) and s.get("minLength", 0) <= len(v) <= MAX_STRING,
    "boolean": lambda v, s: isinstance(v, bool),
    "integer": lambda v, s: type(v) is int and s["minimum"] <= v <= s["maximum"],
    "object": lambda v, s: isinstance(v, dict),
    "array": lambda v, s: isinstance(v, list) and s.get("minItems", 0) <= len(v) <= s.get("maxItems", 100),
}


def check_field(value, spec, model, key):
    if value is None and spec.get("nullable"):
        return
    if not TYPES[spec["type"]](value, spec) or ("enum" in spec and value not in spec["enum"]):
        invalid("Invalid " + key)
    if "x-reference" in spec and not find(model, spec["x-reference"], value):
        invalid(f"Unknown {key}: {value}")
    for item in value if "items" in spec else ():
        check_field(item, spec["items"], model, key)
    if isinstance(spec.get("additionalProperties"), dict):
        for item in value.values():
            check_field(item, spec["additionalProperties"], model, key)


def check_connection(model, rid, data):
    start, end = (find(model, "ports", data[k]) for k in ("from_port_id", "to_port_id"))
    medium = MEDIA[data["kind"]]
    compatible = (
        start["asset_id"] != end["asset_id"]
        and start["medium"] == end["medium"] == medium
        and start["direction"] != "in"
        and end["direction"] != "out"
    )
    if not compatible:
        fail(
            "incompatible_ports",
            "Connection endpoints are incompatible.",
            "Join an output port to an input port of the same medium on another asset.",
            422,
        )
    edge = (data["from_port_id"], data["to_port_id"], data["kind"])
    if any(c["id"] != rid and (c["from_port"], c["to_port"], c["kind"]) == edge for c in model["connections"]):
        fail("resource_exists", "Connection already exists.", "Use the existing connection ID.", 409)


def check_zone(model, rid, data):
    emitter = data["metadata"].get("emitter_id")
    if emitter and not find(model, "assets", emitter):
        invalid("Unknown emitter_id.")


def check_signal(model, rid, data):
    binding, feature = data["binding"], data["metadata"].get("feature")
    if set(binding) - set(MODEL["binding_fields"]):
        invalid("Unsupported signal binding field.")
    if data["source_id"] == "viessmann" and not (isinstance(feature, str) and re.fullmatch(r"[^|]+\|[^|]+", feature)):
        invalid("Viessmann signals require metadata.feature in feature|property format.")
    topic = binding.get("topic", "")
    if data["source_id"] == "mqtt" and (not isinstance(topic, str) or re.search(r"[+#]", topic)):
        invalid("MQTT topic must be exact.")
    if any(k in binding and not _is_number(binding[k]) for k in ("scale", "offset")):
        invalid("Binding scale and offset must be finite numbers.")


def check_calculation(model, rid, data):
    inputs, output = data["inputs"], find(model, "signals", rid)
    arity = MODEL["operation_arity"].get(data["operation"])
    valid = (
        output
        and output["source_id"] == "derived"
        and output["data_type"] == "number"
        and all(find(model, "signals", x)["data_type"] == "number" for x in inputs)
        and arity in (None, len(inputs))
        and len(set(inputs)) == len(inputs)
    )
    if not valid:
        invalid("Calculation requires a numeric derived output signal and valid numeric inputs.")
    graph = {c["id"]: c["inputs"] for c in model["calculations"]} | {rid: inputs}

    def visit(node, seen):
        if node in seen:
            invalid("Calculation dependency cycle.")
        for dependency in graph.get(node, []):
            visit(dependency, seen | {node})

    visit(rid, frozenset())


def check_interval_profile(model, rid, data):
    expected = {"state_signal_id": "boolean", "counter_signal_id": "number", "context_signal_id": "number"}
    if any(data[k] and find(model, "signals", data[k])["data_type"] != kind for k, kind in expected.items()):
        invalid("Interval state must be boolean; counter/context must be numeric.")


CHECKS = {
    "connections": check_connection,
    "zones": check_zone,
    "signals": check_signal,
    "calculations": check_calculation,
    "interval_profiles": check_interval_profile,
}


def fields_of(collection, record):
    """A stored record's writable fields under their API names."""
    names = CONTRACT["mutations"][collection]["fields"]
    return {k: record[STORAGE.get(k, k)] for k in names if STORAGE.get(k, k) in record}


def check_record(model, collection, rid, data):
    """Raise APIError unless `data` (API field names, defaults applied) is a valid record of `model`."""
    definition = CONTRACT["mutations"][collection]
    if not isinstance(rid, str) or not ID_PATTERN.fullmatch(rid):
        invalid("A stable ID is required (letters, digits, dot, underscore, colon, hyphen or >).")
    check_private(data)
    for key in definition["required"]:
        if data.get(key) is None:
            invalid("Missing " + key)
    for key, value in data.items():
        check_field(value, definition["fields"][key], model, key)
    if collection in CHECKS:
        CHECKS[collection](model, rid, data)


def _references(node, path):
    """(path, collection, id) for every reference inside a read-only UI definition."""
    rules = MODEL["read_only_references"]
    if isinstance(node, list):
        for i, child in enumerate(node):
            yield from _references(child, f"{path}[{i}]")
    elif isinstance(node, dict):
        for key, child in node.items():
            here = f"{path}.{key}"
            if key in rules["values"] and child is not None:
                for rid in child if isinstance(child, list) else [child]:
                    yield here, rules["values"][key], rid
            elif key in rules["keys"]:
                yield from ((here, rules["keys"][key], rid) for rid in child)
            else:
                yield from _references(child, here)


def model_problems(model):
    """Every broken rule in a whole model, as readable strings. Empty means valid."""
    problems = []
    for collection, definition in CONTRACT["mutations"].items():
        seen = set()
        for record in model.get(collection, []):
            rid = record["id"]
            where = f"{collection}/{rid}"
            if rid in seen:
                problems.append(f"{where}: duplicate ID")
            seen.add(rid)
            stored = {STORAGE.get(k, k) for k in definition["fields"]} | RECORD_KEYS
            if unknown := set(record) - stored:
                problems.append(f"{where}: unknown fields [{', '.join(sorted(unknown))}]")
            try:
                check_record(model, collection, rid, definition["defaults"] | fields_of(collection, record))
            except APIError as error:
                problems.append(f"{where}: {error}")
    for collection in (c for c in CONTRACT["collections"] if c not in CONTRACT["mutations"]):
        for record in model.get(collection, []):
            for path, target, rid in _references(record, f"{collection}/{record['id']}"):
                if not find(model, target, rid):
                    problems.append(f"{path}: unknown {target} ID {rid}")
    return problems
