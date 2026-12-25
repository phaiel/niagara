import copy

"""Generate the public OpenAPI 3.0 contract from the shared resource registry."""
import json, pathlib

root = pathlib.Path(__file__).resolve().parents[1]
contract = json.loads((root / "local/config/api-contract.json").read_text())
model = json.loads((root / "dist/system.json").read_text())


def ref(name):
    return {"$ref": "#/components/schemas/" + name}


def field(t, description, **kwargs):
    return dict(type=t, description=description, **kwargs)


def nullable(t, d, **kwargs):
    return field(t, d, nullable=True, **kwargs)


def schema_name(s):
    return "".join(x.capitalize() for x in s.split("_"))


base = {
    "type": "object",
    "required": ["id", "object", "live_mode", "created_at", "updated_at", "metadata"],
    "properties": {
        "id": field(
            "string", "Stable, opaque resource identifier. Seed configuration uses human-readable identifiers."
        ),
        "object": field("string", "Resource discriminator."),
        "live_mode": field(
            "boolean", "True for actual measured data; false for provisional seed/configuration or a simulation."
        ),
        "created_at": nullable(
            "string",
            "UTC creation/receipt timestamp. Null means an older configuration has no recorded creation timestamp.",
            format="date-time",
        ),
        "updated_at": nullable(
            "string", "UTC last modification timestamp, or null if not recorded.", format="date-time"
        ),
        "metadata": field("object", "Non-secret resource metadata.", additionalProperties=True),
    },
}


def infer(value, key):
    d = key.replace("_", " ").capitalize() + "."
    if isinstance(value, bool):
        return field("boolean", d)
    if isinstance(value, int):
        return field("integer", d)
    if isinstance(value, float):
        return field("number", d)
    if isinstance(value, list):
        return field("array", d, items=infer(value[0], key + " item") if value else {})
    if isinstance(value, dict):
        return field("object", d, additionalProperties=True)
    if value is None:
        return nullable("string", d)
    return field("string", d)


schemas = {
    "Resource": base,
    "Error": {
        "type": "object",
        "required": ["code", "message", "hint"],
        "properties": {
            k: field("string", d)
            for k, d in {
                "code": "Stable machine-readable error code.",
                "message": "Human-readable error message.",
                "hint": "Suggested corrective action.",
            }.items()
        },
    },
}
scalar = {
    "oneOf": [{"type": "number"}, {"type": "boolean"}, {"type": "string", "nullable": True}],
    "description": "Typed numeric, boolean, textual, or unavailable reading.",
}
for collection, definition in contract["collections"].items():
    obj = definition["object"]
    props = {}
    for record in model.get(collection, []):
        for k, v in record.items():
            if k in ("id", "meta", "metadata", "created_at", "updated_at"):
                continue
            k = {
                "from_port": "from_port_id",
                "to_port": "to_port_id",
                "state_signal": "state_signal_id",
                "counter_signal": "counter_signal_id",
                "context_signal": "context_signal_id",
            }.get(k, k)
            if k not in props or props[k].get("nullable"):
                props[k] = infer(v, k)
    for key in (
        "asset_id",
        "zone_id",
        "room_id",
        "manifold_id",
        "thermostat_id",
        "valve_id",
        "source_id",
        "counter_signal_id",
        "context_signal_id",
        "unit",
    ):
        if key in props:
            props[key]["nullable"] = True
    if collection == "connections":
        props.update(
            kind=field("string", "Connection function.", enum=["supply", "return", "control", "measurement"]),
            from_port_id=field("string", "Output port identity."),
            to_port_id=field("string", "Input port identity."),
        )
    if collection == "ports":
        props.update(
            medium=field("string", "Port medium.", enum=["water", "control", "telemetry"]),
            direction=field("string", "Port flow direction.", enum=["in", "out", "bidirectional"]),
        )
    if collection == "signals":
        props.update(
            data_type=field("string", "Typed observation value.", enum=["number", "boolean", "text"]),
            expected_seconds=field("integer", "Expected sampling cadence in seconds.", minimum=1),
            binding=field(
                "object", "Safe source adapter mapping; credentials are never returned.", additionalProperties=True
            ),
        )
    if collection == "observations":
        props = {
            "signal_id": field("string", "Signal identity."),
            "source_id": field("string", "Source identity."),
            "observed_at": field("string", "Timestamp of the recorded observation.", format="date-time"),
            "source_at": nullable("string", "Timestamp reported by the provider, when available.", format="date-time"),
            "value": scalar,
            "unit": nullable("string", "Normalized unit of measure."),
            "quality": field("string", "Observation quality.", enum=["good", "invalid", "stale", "estimated"]),
        }
    if collection == "events":
        props = {
            "signal_id": field("string", "Signal identity."),
            "kind": field("string", "Event classification.", enum=["transition", "counter_reset", "unobserved_start"]),
            "occurred_at": field("string", "Observed event timestamp.", format="date-time"),
            "prior": scalar,
            "state": scalar,
        }
    props["object"] = field("string", "Resource discriminator.", enum=[obj])
    # Configuration extensions such as view layout are deliberately open; observations/events have explicit schemas.
    required = list(props) if collection in ("observations", "events") else ["object"]
    schemas[schema_name(obj)] = {
        "allOf": [ref("Resource"), {"type": "object", "required": required, "properties": props}]
    }


def param(name, description, typ="string", **kwargs):
    return {
        "name": name,
        "in": "query",
        "description": description,
        "required": False,
        "schema": dict(type=typ, **kwargs),
    }


headers = {
    "X-After-Cursor": {
        "description": "Opaque cursor for the next page. An empty header means no further results.",
        "schema": {"type": "string"},
    },
    "X-Per-Page": {"description": "Requested page size.", "schema": {"type": "integer", "minimum": 1, "maximum": 100}},
}


def response(schema, description, paged=False):
    d = {"description": description, "content": {"application/json": {"schema": schema}}}
    if paged:
        d["headers"] = headers
    return d


def errors(*statuses):
    return {
        str(s): response(
            ref("Error"),
            {
                400: "Invalid filter, pagination, or request.",
                401: "Authentication required.",
                403: "Origin or permission rejected.",
                404: "Resource not found.",
                405: "Mutation or method not enabled.",
                409: "Resource already exists or concurrent write conflict.",
                413: "Request body exceeds 32 KiB.",
                422: "Incompatible connection endpoints.",
                503: "Service temporarily unavailable.",
            }.get(s, "Request failed."),
        )
        for s in statuses
    }


paths = {}
for coll, definition in contract["collections"].items():
    obj = definition["object"]
    name = schema_name(obj)
    params = [
        param("after_cursor", "Cursor returned in X-After-Cursor; reuse identical filters."),
        param("per_page", "Number of resources to return.", "integer", minimum=1, maximum=100, default=50),
    ]
    for f in definition["filters"]:
        p = param(f, "Filter by " + f.replace("_", " ") + "; comma-separated exact values.")
        if coll == "observations" and f == "signal_id":
            p["required"] = True
            p["description"] = "Required; 1–20 comma-separated signal IDs."
        params.append(p)
    ranges = {
        **definition["ranges"],
        **({"created_at": "datetime", "updated_at": "datetime"} if coll not in ("observations", "events") else {}),
    }
    for f, t in ranges.items():
        for op in ["gt", "lt", "gte", "lte", "eq", "not_eq"]:
            params.append(
                param(
                    f + "[" + op + "]",
                    f"Filter {f} by {op}; all ranges intersect.",
                    "number" if t == "number" else "string",
                    **({} if t == "number" else {"format": "date-time"}),
                )
            )
        if t == "datetime":
            for op in ("in_the_last", "in_the_next", "before_the_last"):
                params.append(
                    param(
                        f + "[" + op + "][amount]",
                        f"Relative range amount for {f}; must accompany unit.",
                        "number",
                        minimum=0,
                    )
                )
                params.append(
                    param(
                        f + "[" + op + "][unit]",
                        f"Relative range unit for {f}; anchored to the first page time.",
                        enum=contract["relative_units"],
                    )
                )
    desc = (
        "Descending by stable resource ID for configuration records without reliable creation timestamps."
        if coll not in ("observations", "events")
        else (
            "Sorted by observed_at descending, then signal_id and source_id descending. Defaults to a 24-hour window ending at the requested upper bound. Maximum 365 days."
            if coll == "observations"
            else "Sorted by occurred_at descending and event ID descending."
        )
    )
    paths["/api/" + coll] = {
        "get": {
            "operationId": "list" + schema_name(coll),
            "tags": [coll],
            "summary": "List " + coll.replace("_", " "),
            "description": desc
            + " An impossible range returns an empty array. Deleted-resource filtering is not implemented because no soft-delete resources exist.",
            "parameters": params,
            "responses": {
                "200": response({"type": "array", "items": ref(name)}, "Resource page.", True),
                **errors(400, 401, 503),
            },
        }
    }
    paths["/api/" + coll + "/{id}"] = {
        "get": {
            "operationId": "get" + name,
            "tags": [coll],
            "summary": "Retrieve " + obj.replace("_", " "),
            "description": "Retrieve a resource by its stable ID; no parent ID is needed.",
            "parameters": [
                {
                    "name": "id",
                    "in": "path",
                    "required": True,
                    "description": "Opaque resource ID from the collection.",
                    "schema": {"type": "string"},
                }
            ],
            "responses": {"200": response(ref(name), "Resource."), **errors(401, 404, 503)},
        }
    }


def nullable_ref(name):
    # OAS 3.0 nullable needs an explicit type at the same schema level.
    source = schemas[name]
    if "allOf" in source:
        own = source["allOf"][1]
        return {
            "type": "object",
            "nullable": True,
            "properties": {**copy.deepcopy(base["properties"]), **copy.deepcopy(own["properties"])},
            "required": list(dict.fromkeys(base["required"] + own.get("required", []))),
        }
    return {**copy.deepcopy(source), "nullable": True}


# Typed, one-level relationship projections; IDs remain directly addressable.
for coll, relations in contract["relationships"].items():
    name = schema_name(contract["collections"][coll]["object"])
    schemas[name + "Summary"] = copy.deepcopy(schemas[name])
for coll, relations in contract["relationships"].items():
    name = schema_name(contract["collections"][coll]["object"])
    props = schemas[name]["allOf"][1]["properties"]
    for rel, (target, local, foreign, card) in relations.items():
        target_name = schema_name(contract["collections"][target]["object"])
        ref_name = target_name + ("Summary" if target in contract["relationships"] else "")
        props[rel] = (
            field("array", "Related resources, without further expansion.", items=ref(ref_name))
            if card == "many"
            else {**nullable_ref(ref_name), "description": "Related resource or null, without recursive expansion."}
        )
        if card == "many":
            base_path = "/api/" + coll + "/{id}/" + rel
            get = copy.deepcopy(paths["/api/" + target]["get"])
            get["operationId"] = "list" + name + schema_name(rel)
            get["summary"] = "List " + rel + " of " + coll
            get["description"] = (
                "Child collection scoped to the identified parent. Children remain directly retrievable."
            )
            get["parameters"] = [
                {
                    "name": "id",
                    "in": "path",
                    "required": True,
                    "description": "Parent resource ID.",
                    "schema": {"type": "string"},
                }
            ] + [p for p in get["parameters"] if p["name"] != foreign]
            if target in contract["relationships"] and not any(p["name"] == "include" for p in get["parameters"]):
                get["parameters"].append(param("include", "Comma-separated target relationships or none."))
            paths[base_path] = {"get": get}
    for key in ["/api/" + coll, "/api/" + coll + "/{id}"]:
        paths[key]["get"]["parameters"].append(
            param(
                "include",
                "Comma-separated relationship names. Default: all listed relationships; none omits them. Allowed: "
                + ", ".join(relations)
                + ".",
            )
        )
# The shared mutation registry supplies input schemas and validation rules.
for coll, definition in contract["mutations"].items():
    name = schema_name(contract["collections"][coll]["object"])
    props = copy.deepcopy(definition["fields"])
    for k, p in props.items():
        p["description"] = "Configuration " + k.replace("_", " ") + "."
        if k in definition["immutable"]:
            p["description"] += " Immutable after creation."
        if k in definition["defaults"]:
            p["default"] = definition["defaults"][k]
        if k in ("metadata", "binding"):
            p["additionalProperties"] = True
    # Update response shapes to match the entire canonical configuration contract.
    for variant in [name, name + "Summary"]:
        if variant in schemas:
            schemas[variant]["allOf"][1]["properties"].update(
                {k: copy.deepcopy(v) for k, v in props.items() if k != "metadata"}
            )
    create_props = {
        "id": field(
            "string",
            "Client-assigned stable ID. A connection ID may be omitted to derive it from endpoint IDs.",
            pattern="^[A-Za-z0-9_.:>\\-]{1,180}$",
        ),
        **props,
    }
    schemas[name + "Create"] = {
        "type": "object",
        "additionalProperties": False,
        "required": (["id"] if coll != "connections" else []) + definition["required"],
        "properties": create_props,
    }
    patch_props = {k: copy.deepcopy(v) for k, v in props.items() if k not in definition["immutable"]}
    for v in patch_props.values():
        v.pop("default", None)
    schemas[name + "Update"] = {"type": "object", "additionalProperties": False, "properties": patch_props}
    preview_props = {
        "object": field("string", "Simulation discriminator.", enum=["configuration_simulation"]),
        "simulated": field("boolean", "No writes performed.", enum=[True]),
        "valid": field("boolean", "Validation passed.", enum=[True]),
        "resource": ref(name),
        "explanation": field("string", "Natural-language outcome."),
    }
    if coll == "connections":
        preview_props["connection"] = ref(name)
    schemas[name + "Simulation"] = {
        "allOf": [ref("Resource"), {"type": "object", "required": list(preview_props), "properties": preview_props}]
    }
    for method, path, input_name in [
        ("post", "/api/" + coll, name + "Create"),
        ("patch", "/api/" + coll + "/{id}", name + "Update"),
    ]:
        params = (
            [
                {
                    "name": "id",
                    "in": "path",
                    "required": True,
                    "description": "Stable resource ID.",
                    "schema": {"type": "string"},
                }
            ]
            if method == "patch"
            else []
        ) + [
            param(
                "simulate", "Validate and return a deterministic preview without persistence.", "boolean", default=False
            )
        ]
        result = {
            "200": response(
                ref(name + "Simulation") if method == "post" else {"oneOf": [ref(name), ref(name + "Simulation")]},
                "Simulation or updated resource.",
            )
        }
        if method == "post":
            result["201"] = response(ref(name), "Created resource.")
        if coll in ("signals", "sources", "calculations"):
            status = "201" if method == "post" else "200"
            result[status]["headers"] = {
                "X-Collector-Restart-Required": {
                    "description": "Local collector only: restart to activate saved adapter or calculation configuration.",
                    "schema": {"type": "boolean"},
                }
            }
        paths[path][method] = {
            "operationId": ("create" if method == "post" else "update") + name,
            "tags": [coll],
            "summary": ("Create " if method == "post" else "Update ")
            + contract["collections"][coll]["object"].replace("_", " "),
            "description": "Changes only configuration, never physical equipment. PATCH replaces only supplied fields (metadata and binding objects are replaced as a whole). Hosted private access or a local admin bearer token required for persistence. Local adapter configuration changes take effect on collector restart. No DELETE is exposed.",
            "parameters": params,
            "requestBody": {"required": True, "content": {"application/json": {"schema": ref(input_name)}}},
            "responses": {**result, **errors(400, 401, 403, 404, 405, 409, 413, 422, 503)},
        }


# Bounded computation endpoints are query projections, not mutable entities.
def projection_schema(name, obj, properties):
    schemas[name] = {
        "allOf": [
            ref("Resource"),
            {
                "type": "object",
                "required": ["object", *properties],
                "properties": {"object": field("string", "Projection discriminator.", enum=[obj]), **properties},
            },
        ]
    }


projection_schema(
    "SignalState",
    "signal_state",
    {
        "signal_id": field("string", "Signal ID."),
        "latest_observation": {
            **nullable_ref("Observation"),
            "description": "Latest stored observation, or null when unbound.",
        },
        "quality": field(
            "string",
            "Current freshness/quality based on signal cadence.",
            enum=["good", "invalid", "stale", "estimated", "unbound"],
        ),
    },
)
projection_schema(
    "ObservationSeries",
    "observation_series",
    {
        "signal_id": field("string", "Signal identity."),
        "unit": nullable("string", "Normalized unit."),
        "aggregate": field("string", "Aggregation method.", enum=["avg", "min", "max", "count"]),
        "bucket_seconds": field("integer", "Actual bucket width in seconds.", minimum=60),
        "from": field("string", "Inclusive lower time bound.", format="date-time"),
        "to": field("string", "Inclusive upper time bound.", format="date-time"),
        "points": field(
            "array",
            "Numeric/boolean aggregates of good or estimated samples only.",
            items={
                "type": "object",
                "required": ["observed_at", "value", "samples"],
                "properties": {
                    "observed_at": field("string", "Bucket start UTC.", format="date-time"),
                    "value": nullable("number", "Aggregated sample value."),
                    "samples": field("integer", "Contributing sample count.", minimum=0),
                },
            },
        ),
    },
)
projection_schema(
    "SourceStatus",
    "source_status",
    {
        "source_id": field("string", "Source identity."),
        "last_success_at": nullable("string", "Most recent successful contact.", format="date-time"),
        "last_contact_at": nullable("string", "Most recent contact attempt.", format="date-time"),
        "status": field("string", "Current source state.", enum=["connected", "authorized", "unconfigured", "error"]),
        "last_error": nullable("string", "Most recent safe source error."),
        "backend": field("string", "Runtime storage engine.", enum=["hosted-sqlite", "timescaledb"]),
    },
)
projection_schema(
    "Interval",
    "interval",
    {
        "interval_profile_id": field("string", "Interval profile ID."),
        "start_at": field("string", "Observed start timestamp.", format="date-time"),
        "end_at": nullable("string", "Observed end timestamp, null for open intervals.", format="date-time"),
        "duration_seconds": nullable("number", "Duration of complete observed interval; null if not known."),
        "completeness": field("string", "Interval observation quality.", enum=["observed", "partial", "gap"]),
    },
)
projection_schema(
    "IntervalSummary",
    "interval_summary",
    {
        "interval_profile_id": field("string", "Interval profile ID."),
        "hours": field("integer", "Analysis window.", minimum=1, maximum=168),
        "count": field("integer", "Number of complete intervals within the window."),
        "avg_minutes": nullable("number", "Mean minutes of complete intervals."),
        "short_cycles": field("integer", "Number of complete intervals below profile threshold."),
        "intervals": field(
            "array", "Up to 200 most recent intervals, including incomplete intervals.", items=ref("Interval")
        ),
    },
)
sp = param("signal_id", "Required: 1–20 comma-separated signal IDs.")
sp["required"] = True
paths["/api/signal_states"] = {
    "get": {
        "operationId": "listSignalStates",
        "tags": ["signals"],
        "summary": "Read latest signal states",
        "description": "Bounded projection of up to 20 requested signals. In requested order; no pagination needed. A stale observation is never silently promoted.",
        "parameters": [sp],
        "responses": {
            "200": response({"type": "array", "items": ref("SignalState")}, "Latest states."),
            **errors(400, 401, 404, 503),
        },
    }
}
rangeparams = [
    param("observed_at[gte]", "Inclusive UTC start. Defaults to 24 hours before upper bound.", format="date-time"),
    param("observed_at[lte]", "Inclusive UTC end, clamped to current time.", format="date-time"),
    param("observed_at[eq]", "Single exact observation time.", format="date-time"),
    param("observed_at[in_the_last][amount]", "Relative lookback amount; supply unit.", "number", minimum=0),
    param("observed_at[in_the_last][unit]", "Relative lookback unit.", enum=contract["relative_units"]),
]
paths["/api/observation_series"] = {
    "get": {
        "operationId": "queryObservationSeries",
        "tags": ["observations"],
        "summary": "Aggregate observation series",
        "description": "Bounded, read-only projection: up to 20 series, approximately 950 buckets per series, at most 365 days. No pagination. Numeric averages and Boolean sample-duty fractions (not exact runtime). Invalid logical ranges return an empty array.",
        "parameters": [
            sp,
            param("aggregate", "Aggregation method.", enum=["avg", "min", "max", "count"], default="avg"),
            param(
                "bucket_seconds",
                "Requested minimum bucket duration; increased to bound response.",
                "integer",
                minimum=60,
                maximum=86400,
                default=60,
            ),
            *rangeparams,
        ],
        "responses": {
            "200": response({"type": "array", "items": ref("ObservationSeries")}, "Bounded series."),
            **errors(400, 401, 404, 503),
        },
    }
}
paths["/api/source_statuses"] = {
    "get": {
        "operationId": "listSourceStatuses",
        "tags": ["sources"],
        "summary": "List runtime source statuses",
        "description": "Runtime source health ordered by source ID descending. This does not return credentials.",
        "parameters": [
            param("after_cursor", "Cursor from X-After-Cursor."),
            param("per_page", "Page size.", "integer", minimum=1, maximum=100, default=50),
        ],
        "responses": {
            "200": response({"type": "array", "items": ref("SourceStatus")}, "Source statuses.", True),
            **errors(400, 401, 503),
        },
    }
}
paths["/api/interval_profiles/{id}/summary"] = {
    "get": {
        "operationId": "summarizeIntervals",
        "tags": ["interval_profiles"],
        "summary": "Summarize operating intervals",
        "description": "Calculate complete and incomplete intervals from the configured state and optional counter. Most recent 200 display intervals; summary covers the bounded window. Open/gapped intervals are not included in complete-cycle duration statistics.",
        "parameters": [
            {
                "name": "id",
                "in": "path",
                "required": True,
                "description": "Interval profile ID.",
                "schema": {"type": "string"},
            },
            param("hours", "Window ending now in hours.", "integer", minimum=1, maximum=168, default=168),
        ],
        "responses": {"200": response(ref("IntervalSummary"), "Interval summary."), **errors(400, 401, 404, 503)},
    }
}
# Analytics snapshots: versioned documents written by the analytics package (house model, envelope, solar, learned rooms).
projection_schema(
    "AnalyticsSnapshot",
    "analytics_snapshot",
    {
        "kind": field("string", "Snapshot kind.", enum=["house", "envelope", "solar", "rooms"]),
        "source": field(
            "string",
            "Where it was computed from: the house model and its configuration, or recorded telemetry. Simulated snapshots are never served by the API.",
            enum=["house_model", "live"],
        ),
        "schema_version": field("integer", "Version of the data layout.", minimum=1),
        "computed_at": field("string", "When the analytics computed it.", format="date-time"),
        "data": {
            "type": "object",
            "additionalProperties": True,
            "description": "The snapshot. Present when retrieving one kind; omitted from the list. Layout per kind is documented in analytics/niagara_analytics/snapshot.py.",
        },
    },
)
schemas["AnalyticsSnapshot"]["allOf"][1]["required"].remove("data")  # the list omits data
paths["/api/analytics_snapshots"] = {
    "get": {
        "operationId": "listAnalyticsSnapshots",
        "tags": ["analytics"],
        "summary": "List analytics snapshots",
        "description": "The latest snapshot of each kind that has been computed, without its data. The database is read first; snapshots bundled with the app fill in kinds it does not have yet.",
        "parameters": [],
        "responses": {
            "200": response({"type": "array", "items": ref("AnalyticsSnapshot")}, "Latest snapshot per kind."),
            **errors(401, 503),
        },
    }
}
paths["/api/analytics_snapshots/{kind}"] = {
    "get": {
        "operationId": "getAnalyticsSnapshot",
        "tags": ["analytics"],
        "summary": "Retrieve an analytics snapshot",
        "description": "The latest snapshot of one kind, with its data. 404 when that kind has not been computed.",
        "parameters": [
            {
                "name": "kind",
                "in": "path",
                "required": True,
                "description": "house, envelope, solar or rooms.",
                "schema": {"type": "string", "enum": ["house", "envelope", "solar", "rooms"]},
            }
        ],
        "responses": {"200": response(ref("AnalyticsSnapshot"), "Snapshot with data."), **errors(401, 404, 503)},
    }
}
projection_schema(
    "Collector",
    "collector",
    {
        "backend": field("string", "Storage engine.", enum=["hosted-sqlite", "timescaledb"]),
        "configured": field("boolean", "Collector configuration exists."),
        "connected": field("boolean", "Collector or provider authorization is established."),
        "poll_interval": nullable("integer", "Provider polling cadence in seconds."),
        "samples": field("integer", "Stored observations."),
        "polls": nullable("integer", "Poll count where available."),
        "next_due": nullable("string", "Next eligible poll.", format="date-time"),
        "background": field("boolean", "Background collection active."),
        "grafana_url": nullable("string", "Browser-accessible authenticated Grafana instance base URL."),
    },
)
paths["/api/collector"] = {
    "get": {
        "operationId": "getCollector",
        "summary": "Retrieve collector",
        "description": "Runtime collector status; does not expose credentials.",
        "responses": {"200": response(ref("Collector"), "Collector state."), **errors(401, 503)},
    }
}
schemas["SourcePoll"] = {
    "allOf": [
        ref("Resource"),
        {
            "type": "object",
            "additionalProperties": True,
            "properties": {
                "object": field("string", "Resource discriminator.", enum=["source_poll"]),
                "ok": field("boolean", "Poll succeeded."),
                "skipped": field("boolean", "Poll not due yet."),
                "observations": field("integer", "Stored observation count."),
                "error": field("string", "Safe provider error."),
            },
        },
    ]
}
paths["/api/sources/viessmann/poll"] = {
    "post": {
        "operationId": "pollViessmann",
        "summary": "Poll Viessmann",
        "description": "Hosted collector only. Retrieves observations subject to the existing 120-second provider cadence. Local collectors poll in the background.",
        "responses": {"200": response(ref("SourcePoll"), "Poll result."), **errors(401, 403, 405, 503)},
    }
}
spec = {
    "openapi": "3.0.3",
    "info": {
        "title": "Niagara Hydronics API",
        "version": "unversioned",
        "description": "Canonical resource-based configuration and read-only telemetry API for hydronic topology and observed telemetry. Use the private Site access mechanism for hosted requests; the local service is loopback-bound by default and may require a configured bearer token. Provider OAuth is separate. API page-size limits are not request-rate limits. No physical device commands, DELETE operations, soft deletes, outbound webhooks, or feedback ingestion are exposed.",
    },
    "servers": [{"url": "/", "description": "Current Site or local Niagara server"}],
    "security": [{"bearerAuth": []}, {"sitesServiceAuth": []}, {}],
    "tags": [
        {"name": c, "description": "Access " + c.replace("_", " ") + " resources."} for c in contract["collections"]
    ]
    + [{"name": "analytics", "description": "Analytics snapshots computed from the house model and from telemetry."}],
    "paths": paths,
    "components": {
        "securitySchemes": {
            "bearerAuth": {
                "type": "http",
                "scheme": "bearer",
                "description": "Optional local API token. Never a Viessmann token.",
            },
            "sitesServiceAuth": {
                "type": "apiKey",
                "in": "header",
                "name": "OAI-Sites-Authorization",
                "description": "Hosted private Site service access. Value is Bearer followed by the site-scoped service credential. Browser sessions use platform sign-in.",
            },
        },
        "schemas": schemas,
    },
    "x-niagara-limits": contract["limits"],
}
(root / "dist/openapi.json").write_text(json.dumps(spec, indent=2) + "\n")
import yaml


class NoAliasesDumper(yaml.SafeDumper):
    def ignore_aliases(self, data):
        return True


(root / "dist/openapi.yaml").write_text(yaml.dump(spec, Dumper=NoAliasesDumper, sort_keys=False, allow_unicode=True))
print("Generated OpenAPI", spec["openapi"], len(paths), "paths")
