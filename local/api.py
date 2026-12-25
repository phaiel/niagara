"""Public REST contract for TimescaleDB. No UI/device writes."""

import base64, calendar, datetime as dt, json, math, re, urllib.parse
from contract import AGGREGATES, APIError, CONTRACT, LIMITS, MODEL, SNAPSHOTS, fail

UTC = dt.timezone.utc
OPS = {"gt": ">", "lt": "<", "gte": ">=", "lte": "<=", "eq": "=", "not_eq": "!="}


def err(e):
    return (
        ({"code": e.code, "message": str(e), "hint": e.hint}, e.status, {})
        if isinstance(e, APIError)
        else (
            {
                "code": "service_unavailable",
                "message": "Service temporarily unavailable",
                "hint": "Retry with backoff.",
            },
            503,
            {},
        )
    )


def compact(x):
    return json.dumps(x, separators=(",", ":"), ensure_ascii=False)


def encode(x):
    return base64.urlsafe_b64encode(compact(x).encode()).decode().rstrip("=")


def decode(s):
    try:
        return json.loads(base64.urlsafe_b64decode(s + "=" * (-len(s) % 4)))
    except Exception:
        fail("invalid_cursor", "Invalid cursor.", "Use X-After-Cursor from the previous page.")


def parse_time(v):
    d = dt.datetime.fromisoformat(v.replace("Z", "+00:00"))
    return d.replace(tzinfo=UTC) if not d.tzinfo else d.astimezone(UTC)


def iso(d):
    return d.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z") if d else None


def csv(s):
    return [x for x in (s or "").split(",") if x]


# Shared numeric grammar (see tests/contract-vectors.json): optional sign, digits, optional fraction and exponent.
NUMBER = re.compile(r"[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?")


def number(v):
    if not isinstance(v, str) or not NUMBER.fullmatch(v.strip()):
        raise ValueError("not a decimal number")
    n = float(v)
    if not math.isfinite(n):
        raise ValueError("non-finite")
    return n


def context(name, q):
    raw = str(q.get("per_page", LIMITS["default_per_page"]))
    per = int(raw) if re.fullmatch(r"\s*[+]?[0-9]+\s*", raw, re.ASCII) else 0
    if per < 1 or per > LIMITS["max_per_page"]:
        fail("invalid_per_page", "per_page must be between 1 and 100.", "Choose a supported page size.")
    scope = compact([name, sorted([(k, v) for k, v in q.items() if k not in ("after_cursor", "per_page")])])
    x = decode(q["after_cursor"]) if q.get("after_cursor") else None
    if x and (
        not isinstance(x, dict)
        or x.get("scope") != scope
        or not isinstance(x.get("last"), list)
        or not isinstance(x.get("anchor"), (int, float))
        or not math.isfinite(x["anchor"])
    ):
        fail("invalid_cursor", "Cursor does not match this query.", "Reuse the same filters and ordering.")
    try:
        anchor = dt.datetime.fromtimestamp(x["anchor"] / 1000, UTC) if x else dt.datetime.now(UTC)
    except (OverflowError, ValueError):
        fail("invalid_cursor", "Invalid cursor timestamp.", "Restart pagination.")
    return dict(per=per, scope=scope, last=x["last"] if x else None, anchor=anchor)


def page(items, ctx, key):
    results = items[: ctx["per"]]
    cursor = (
        encode(dict(scope=ctx["scope"], anchor=ctx["anchor"].timestamp() * 1000, last=key(results[-1])))
        if len(items) > ctx["per"]
        else ""
    )
    return results, 200, {"X-After-Cursor": cursor, "X-Per-Page": str(ctx["per"])}


def range_fields(coll):
    return {
        **CONTRACT["collections"][coll]["ranges"],
        **({"created_at": "datetime", "updated_at": "datetime"} if coll not in ("observations", "events") else {}),
    }


def calendar_shift(d, n, unit):
    if unit in ("months", "years"):
        if int(n) != n:
            fail("invalid_range", "Calendar periods must be whole numbers.", "Use integer months or years.")
        month = d.year * 12 + d.month - 1 + int(n) * (12 if unit == "years" else 1)
        year, month = divmod(month, 12)
        month += 1
        return d.replace(year=year, month=month, day=min(d.day, calendar.monthrange(year, month)[1]))
    return d + dt.timedelta(
        seconds=n * {"seconds": 1, "minutes": 60, "hours": 3600, "days": 86400, "weeks": 604800}[unit]
    )


def ranges(coll, q, anchor):
    fields = range_fields(coll)
    allowed = set(["after_cursor", "per_page"] + CONTRACT["collections"][coll]["filters"])
    out = []
    relative = {}
    if coll in CONTRACT["relationships"]:
        allowed.add("include")
    for k, v in q.items():
        if k in allowed:
            continue
        m = re.fullmatch(r"([a-z_]+)\[([a-z_]+)\](?:\[([a-z_]+)\])?", k)
        if not m:
            fail("invalid_parameter", "Unknown parameter: " + k, "See OpenAPI for supported filters.")
        field, op, sub = m.groups()
        if field not in fields or op not in CONTRACT["operators"]:
            fail("invalid_range", "Unsupported range field or operator: " + k, "See OpenAPI for supported ranges.")
        if op in ("in_the_last", "in_the_next", "before_the_last"):
            if fields[field] != "datetime" or sub not in ("amount", "unit"):
                fail(
                    "invalid_range",
                    "Relative range requires datetime and amount/unit.",
                    "Provide a relative time amount and unit.",
                )
            relative.setdefault((field, op), {})[sub] = v
            continue
        if sub:
            fail("invalid_range", "Unexpected range nesting.", "Use field[operator]=value.")
        try:
            value = parse_time(v) if fields[field] == "datetime" else number(v)
            if isinstance(value, float) and not math.isfinite(value):
                raise ValueError()
        except (ValueError, TypeError, OverflowError):
            fail("invalid_range", "Invalid range value for " + field, "Use ISO 8601 dates or finite numbers.")
        out.append((field, op, value))
    for (field, op), r in relative.items():
        try:
            n = number(r["amount"])
            unit = r["unit"]
            if not math.isfinite(n) or n < 0 or unit not in CONTRACT["relative_units"]:
                raise ValueError()
            b = calendar_shift(anchor, n if op == "in_the_next" else -n, unit)
        except (ValueError, KeyError, OverflowError):
            fail("invalid_range", "Invalid relative period.", "Provide non-negative amount and documented unit.")
        if op == "in_the_last":
            out.extend([(field, "gte", b), (field, "lte", anchor)])
        elif op == "in_the_next":
            out.extend([(field, "gte", anchor), (field, "lte", b)])
        else:
            out.append((field, "lt", b))
    return out


def range_matches(r, conditions):
    for field, op, v in conditions:
        a = r.get(field)
        if a is None:
            return False
        if isinstance(v, dt.datetime) and isinstance(a, str):
            a = parse_time(a)
        if not {
            "gt": lambda: a > v,
            "lt": lambda: a < v,
            "gte": lambda: a >= v,
            "lte": lambda: a <= v,
            "eq": lambda: a == v,
            "not_eq": lambda: a != v,
        }[op]():
            return False
    return True


def redact(v):
    if isinstance(v, dict):
        return {k: redact(x) for k, x in v.items() if k.lower() not in MODEL["private_fields"]}
    if isinstance(v, list):
        return [redact(x) for x in v]
    return v


def canonical(coll, r):
    r = dict(r)
    meta = r.pop("metadata", None) or r.pop("meta", {}) or {}
    r.pop("meta", None)
    r.update(
        id=str(r["id"]),
        object=CONTRACT["collections"][coll]["object"],
        live_mode=False,
        created_at=r.get("created_at"),
        updated_at=r.get("updated_at"),
        metadata=meta,
    )
    for public, stored in MODEL["storage_names"].items():
        if stored in r:
            r[public] = r.pop(stored)
    if "state_signal_id" in r:
        r.setdefault("counter_signal_id", None)
        r.setdefault("context_signal_id", None)
    if "binding" in r:
        r["binding"] = {k: v for k, v in (r["binding"] or {}).items() if k in MODEL["binding_fields"]}
    # Runtime source status is queried separately; do not leak connection strings/credentials.
    if coll == "sources":
        for k in ("last_ok", "last_error", "last_contact"):
            r.pop(k, None)
    return redact(r)


def observation(r):
    value = next((r[k] for k in ("value_number", "value_bool", "value_text") if r.get(k) is not None), None)
    return dict(
        id="obs_" + encode([iso(r["time"]), r["signal_id"], r["source_id"]]),
        object="observation",
        live_mode=True,
        created_at=iso(r["received_at"]),
        updated_at=iso(r["received_at"]),
        metadata={},
        signal_id=r["signal_id"],
        source_id=r["source_id"],
        observed_at=iso(r["time"]),
        source_at=iso(r.get("source_time")),
        value=value,
        unit=r.get("unit"),
        quality=r["quality"],
    )


def event(r):
    return dict(
        id="evt_" + str(r["id"]),
        object="event",
        live_mode=True,
        created_at=iso(r["time"]),
        updated_at=iso(r["time"]),
        metadata=redact(r.get("details") or {}),
        signal_id=r["signal_id"],
        kind=r["kind"],
        occurred_at=iso(r["time"]),
        prior=r.get("prior"),
        state=r.get("state"),
    )


def projection(id, obj, **fields):
    return dict(id=id, object=obj, live_mode=True, created_at=None, updated_at=None, metadata={}) | fields


def projection_signals(q, m):
    ids = list(dict.fromkeys(csv(q.get("signal_id"))))
    if not 1 <= len(ids) <= LIMITS["max_signals"]:
        fail("invalid_signal_filter", "Provide 1–20 signal IDs.", "Use signal_id=id1,id2.")
    if any(i not in {s["id"] for s in m["signals"]} for i in ids):
        fail("not_found", "Unknown signal ID.", "List /api/signals.", 404)
    return ids


def projections(coll, rid, extra, q, connection, read_model, legacy):
    with connection() as c:
        m = read_model(c)
    if coll == "signal_states":
        ids = projection_signals(q, m)
        if set(q) - {"signal_id"}:
            fail("invalid_parameter", "Unsupported signal state filter.", "See OpenAPI.")
        specs = {s["id"]: s for s in m["signals"]}
        anchor = dt.datetime.now(UTC)
        with connection() as c:
            records = list(
                c.execute(
                    "SELECT l.*,s.unit FROM latest_observation l JOIN signal s ON s.id=l.signal_id WHERE l.signal_id=ANY(%s)",
                    (ids,),
                )
            )
        by = {r["signal_id"]: r for r in records}
        result = []
        for id in ids:
            r = by.get(id)
            latest = observation(r) if r else None
            quality = (
                (
                    "stale"
                    if (anchor - r["time"]).total_seconds() > specs[id]["expected_seconds"] * 2.5
                    else r["quality"]
                )
                if r
                else "unbound"
            )
            result.append(
                projection(
                    id,
                    "signal_state",
                    signal_id=id,
                    latest_observation=latest,
                    quality=quality,
                    updated_at=latest["created_at"] if latest else None,
                )
            )
        return result, 200, {}
    if coll == "observation_series":
        ids = projection_signals(q, m)
        agg = q.get("aggregate", "avg")
        try:
            bucket = int(q.get("bucket_seconds", 60))
        except ValueError:
            bucket = 0
        if agg not in AGGREGATES or not 60 <= bucket <= 86400:
            fail(
                "invalid_aggregation",
                "Invalid aggregate or bucket_seconds.",
                "Use avg/min/max/count and a 60–86400 second bucket.",
            )
        timeparams = {k: v for k, v in q.items() if k.startswith("observed_at[")}
        if set(q) - set(timeparams) - {"signal_id", "aggregate", "bucket_seconds"}:
            fail("invalid_parameter", "Unknown series parameter.", "See OpenAPI.")
        anchor = dt.datetime.now(UTC)
        conds = ranges("observations", timeparams, anchor)
        if any(f != "observed_at" or op not in ("gte", "lte", "eq") for f, op, _ in conds):
            fail(
                "invalid_range",
                "Series aggregation supports inclusive time bounds only.",
                "Use observed_at[gte], [lte], or [in_the_last].",
            )
        upper = [v for _, op, v in conds if op in ("lte", "eq")]
        lower = [v for _, op, v in conds if op in ("gte", "eq")]
        end = min([anchor] + upper)
        begin = max(lower) if lower else end - dt.timedelta(days=1)
        if begin > end:
            return [], 200, {}
        if end - begin > dt.timedelta(days=LIMITS["max_range_days"]):
            fail("range_too_large", "Aggregation range exceeds 365 days.", "Use smaller windows.")
        width = max(bucket, math.ceil((end - begin).total_seconds() / LIMITS["max_series_buckets_per_signal"]))
        result, status = legacy(
            "series",
            urllib.parse.urlencode(
                dict(signals=",".join(ids), aggregate=agg, bucket_seconds=width, **{"from": iso(begin), "to": iso(end)})
            ),
        )
        if status != 200:
            fail("service_unavailable", "Series calculation failed.", "Retry.", 503)
        specs = {s["id"]: s for s in m["signals"]}
        return (
            [
                projection(
                    "series_" + encode([id, agg, iso(begin), iso(end), width]),
                    "observation_series",
                    signal_id=id,
                    unit=specs[id].get("unit"),
                    aggregate=agg,
                    bucket_seconds=result["bucket_seconds"],
                    **{"from": iso(begin), "to": iso(end)},
                    points=[
                        dict(observed_at=x["time"], value=x["value"], samples=x["samples"])
                        for x in result["series"].get(id, [])
                    ],
                )
                for id in ids
            ],
            200,
            {},
        )
    if coll == "source_statuses":
        if set(q) - {"per_page", "after_cursor"}:
            fail("invalid_parameter", "Unknown source status parameter.", "See OpenAPI.")
        ctx = context(coll, q)
        result = []
        for src in m["sources"]:
            last = src.get("last_contact")
            ok = src.get("last_ok")
            result.append(
                projection(
                    src["id"],
                    "source_status",
                    source_id=src["id"],
                    last_success_at=ok,
                    last_contact_at=last,
                    last_error=src.get("last_error"),
                    updated_at=last,
                    status="error" if src.get("last_error") else "connected" if ok else "unconfigured",
                    backend="timescaledb",
                )
            )
        return page(
            sorted(
                [r for r in result if not ctx["last"] or r["id"] < ctx["last"][0]], key=lambda r: r["id"], reverse=True
            ),
            ctx,
            lambda r: [r["id"]],
        )
    if coll == "interval_profiles" and extra == "summary":
        if set(q) - {"hours"}:
            fail("invalid_parameter", "Unknown interval parameter.", "See OpenAPI.")
        try:
            hours = int(q.get("hours", LIMITS["max_interval_hours"]))
        except ValueError:
            hours = 0
        if not 1 <= hours <= LIMITS["max_interval_hours"]:
            fail("invalid_range", "hours must be between 1 and 168.", "Use a bounded interval window.")
        result, status = legacy("intervals", urllib.parse.urlencode(dict(profile=rid, hours=hours)))
        if status != 200:
            fail("not_found", "Unknown interval profile.", "List /interval_profiles.", 404)
        return (
            projection(
                rid,
                "interval_summary",
                interval_profile_id=rid,
                hours=hours,
                **result["summary"],
                intervals=[
                    projection(
                        "interval_" + encode([rid, iso(c["start_time"])]),
                        "interval",
                        interval_profile_id=rid,
                        start_at=c["start_time"],
                        end_at=c["stop_time"],
                        duration_seconds=c["duration_seconds"],
                        completeness=c["completeness"],
                    )
                    for c in result["cycles"]
                ],
            ),
            200,
            {},
        )
    fail("not_found", "Unknown resource.", "See OpenAPI.", 404)


def analytics_snapshots(rid, q, connection, bundled):
    """Latest analytics snapshot per kind: the database first, then the snapshots bundled with the app.
    Simulated snapshots are never served here; the browser reads them directly in Simulation mode."""
    if set(q) - {"include"}:
        fail("invalid_parameter", "Unknown analytics parameter.", "See OpenAPI.")
    docs = {}
    with connection() as c:
        if c is not None:
            for r in c.execute(
                "SELECT DISTINCT ON (kind) kind,computed_at,source,schema_version,payload FROM analytics_snapshot ORDER BY kind,computed_at DESC"
            ):
                docs[r["kind"]] = dict(
                    kind=r["kind"],
                    computed_at=iso(r["computed_at"]),
                    source=r["source"],
                    schema_version=r["schema_version"],
                    data=r["payload"],
                )
    for kind, d in (bundled() if bundled else {}).items():
        if kind in SNAPSHOTS and kind not in docs and d.get("source") != "simulation":
            docs[kind] = d

    def snap(d, full):
        return projection(
            d["kind"],
            "analytics_snapshot",
            kind=d["kind"],
            source=d["source"],
            schema_version=d["schema_version"],
            computed_at=d["computed_at"],
            updated_at=d["computed_at"],
            **({"data": d["data"]} if full else {}),
        )

    if rid is None:
        return [snap(docs[k], False) for k in SNAPSHOTS if k in docs], 200, {}
    if rid not in SNAPSHOTS:
        fail("not_found", "Unknown analytics snapshot kind.", "Use " + ", ".join(SNAPSHOTS) + ".", 404)
    if rid not in docs:
        fail("not_found", "This snapshot has not been computed yet.", "Run python -m niagara_analytics snapshot.", 404)
    return snap(docs[rid], True), 200, {}


def related_value(r, key):
    for part in key.split("."):
        r = r.get(part) if isinstance(r, dict) else None
    return r


def expand(coll, r, q, m):
    relations = CONTRACT["relationships"].get(coll, {})
    names = csv(q["include"]) if "include" in q else list(relations)
    if names == ["none"]:
        return r
    if any(n not in relations for n in names):
        fail("invalid_include", "Unknown relationship.", "Use documented include names or none.")
    r = dict(r)
    for n in names:
        target, local, foreign, card = relations[n]
        value = related_value(r, local)
        matches = sorted(
            (
                x
                for x in (canonical(target, x) for x in m.get(target, []))
                if value is not None and related_value(x, foreign) == value
            ),
            key=lambda x: x["id"],
            reverse=True,
        )
        r[n] = matches if card == "many" else (matches[0] if matches else None)
    return r


def route(path, query, connection, read_model, body=None, method="GET", legacy=None, bundled=None):
    q = {k: v[0] for k, v in urllib.parse.parse_qs(query, keep_blank_values=True).items()}
    parts = [urllib.parse.unquote(x) for x in path.split("/")[2:]]
    coll = parts[0] if parts else ""
    rid = parts[1] if len(parts) >= 2 else None
    extra = parts[2] if len(parts) == 3 else None
    if method in ("POST", "PATCH") and coll in CONTRACT["mutations"]:
        import mutations  # imported late: mutations builds its previews with this module

        if q != {"simulate": "true"}:
            fail(
                "mutation_disabled",
                "Persistent writes are not enabled.",
                "Use simulate=true to validate the change.",
                405,
            )
        with connection() as c:
            m = read_model(c)
        return mutations.preview(coll, mutations.candidate(m, coll, rid, body, method)), 200, {}
    if method != "GET":
        fail("method_not_allowed", "Method not supported.", "See OpenAPI.", 405)
    if coll == "analytics_snapshots" and len(parts) <= 2:
        return analytics_snapshots(rid, q, connection, bundled)
    if (coll in ("signal_states", "observation_series", "source_statuses") and len(parts) == 1) or (
        coll == "interval_profiles" and extra == "summary" and len(parts) == 3
    ):
        return projections(coll, rid, extra, q, connection, read_model, legacy)
    if len(parts) == 3:
        rel = CONTRACT["relationships"].get(coll, {}).get(extra)
        if not rel or rel[3] != "many":
            fail("not_found", "Unknown child collection.", "Consult OpenAPI.", 404)
        target, local, foreign, _ = rel
        with connection() as c:
            m = read_model(c)
        parent = next((canonical(coll, r) for r in m.get(coll, []) if r["id"] == rid), None)
        if not parent:
            fail("not_found", "Parent not found.", "List the parent resource.", 404)
        value = str(related_value(parent, local))
        if foreign in q and q[foreign] != value:
            fail("invalid_filter", "Conflicting parent filter.", "Remove the parent filter.")
        q[foreign] = value
        return route("/api/" + target, urllib.parse.urlencode(q), connection, read_model, legacy=legacy)
    if coll not in CONTRACT["collections"] or len(parts) > 2:
        fail("not_found", "Unknown resource.", "Consult /openapi.json.", 404)
    if coll not in ("observations", "events"):
        with connection() as c:
            m = read_model(c)
        items = [canonical(coll, r) for r in m.get(coll, [])]
        if rid:
            result = next((r for r in items if r["id"] == rid), None)
            if not result:
                fail("not_found", "Resource not found.", "List the collection.", 404)
            return expand(coll, result, q, m), 200, {}
        ctx = context(coll, q)
        conds = ranges(coll, q, ctx["anchor"])
        if ctx["last"] and len(ctx["last"]) != 1:
            fail("invalid_cursor", "Invalid resource cursor.", "Restart pagination.")
        items = [
            r
            for r in items
            if all(k not in q or str(r.get(k)) in csv(q[k]) for k in CONTRACT["collections"][coll]["filters"])
            and range_matches(r, conds)
            and (not ctx["last"] or r["id"] < ctx["last"][0])
        ]
        return page(
            [expand(coll, r, q, m) for r in sorted(items, key=lambda r: r["id"], reverse=True)],
            ctx,
            lambda r: [r["id"]],
        )
    obs = coll == "observations"
    table = "observation o JOIN signal s ON s.id=o.signal_id" if obs else "state_event"
    select = "o.*,s.unit" if obs else "*"
    serialize = observation if obs else event
    if rid:
        with connection() as c:
            if obs:
                try:
                    if not rid.startswith("obs_"):
                        raise ValueError()
                    timestamp, sig, source = decode(rid[4:])
                    timestamp = parse_time(timestamp)
                except Exception:
                    fail("not_found", "Observation not found.", "Use an ID from the collection.", 404)
                row = c.execute(
                    "SELECT " + select + " FROM " + table + " WHERE o.time=%s AND o.signal_id=%s AND o.source_id=%s",
                    (timestamp, sig, source),
                ).fetchone()
            else:
                try:
                    eid = int(rid[4:]) if rid.startswith("evt_") else -1
                except ValueError:
                    eid = -1
                row = c.execute("SELECT * FROM state_event WHERE id=%s", (eid,)).fetchone()
        if not row:
            fail("not_found", "Resource not found.", "Use an ID from the collection.", 404)
        return serialize(row), 200, {}
    ctx = context(coll, q)
    conds = ranges(coll, q, ctx["anchor"])
    clauses = []
    args = []
    cols = (
        {"observed_at": "o.time", "created_at": "o.received_at", "value": "o.value_number"}
        if obs
        else {"occurred_at": "time", "created_at": "time"}
    )
    if not obs:
        clauses.append("time<=%s")
        args.append(ctx["anchor"])
    if obs:
        ids = csv(q.get("signal_id"))
        if not 1 <= len(ids) <= LIMITS["max_signals"]:
            fail("invalid_signal_filter", "Provide 1–20 signal IDs.", "Use signal_id=id1,id2.")
        lower = [v for f, o, v in conds if f == "observed_at" and o in ("gt", "gte", "eq")]
        upper = [v for f, o, v in conds if f == "observed_at" and o in ("lt", "lte", "eq")]
        end = min([ctx["anchor"]] + upper)
        begin = max(lower) if lower else end - dt.timedelta(hours=LIMITS["default_observation_hours"])
        if end - begin > dt.timedelta(days=LIMITS["max_range_days"]):
            fail("range_too_large", "Observation range exceeds 365 days.", "Use smaller windows.")
        clauses.extend(["o.time>=%s", "o.time<=%s"])
        args.extend([begin, end])
    for k in CONTRACT["collections"][coll]["filters"]:
        if k in q:
            values = csv(q[k])
            if len(values) > 20:
                fail("invalid_filter", "Too many filter values.", "Use at most 20 values per filter.")
            clauses.append(("o." if obs else "") + k + "=ANY(%s)")
            args.append(values)
    for f, op, val in conds:
        clauses.append(cols[f] + " " + OPS[op] + " %s")
        args.append(val)
    if ctx["last"]:
        if len(ctx["last"]) != (3 if obs else 2):
            fail("invalid_cursor", "Invalid telemetry cursor.", "Restart pagination.")
        try:
            timestamp = parse_time(ctx["last"][0])
        except (TypeError, ValueError):
            fail("invalid_cursor", "Invalid telemetry cursor.", "Restart pagination.")
        clauses.append("(o.time,o.signal_id,o.source_id)<(%s,%s,%s)" if obs else "(time,id)<(%s,%s)")
        args.extend([timestamp, *ctx["last"][1:]])
    with connection() as c:
        records = list(
            c.execute(
                "SELECT "
                + select
                + " FROM "
                + table
                + (" WHERE " + " AND ".join(clauses) if clauses else "")
                + (" ORDER BY o.time DESC,o.signal_id DESC,o.source_id DESC" if obs else " ORDER BY time DESC,id DESC")
                + " LIMIT %s",
                (*args, ctx["per"] + 1),
            )
        )
    items = list(map(serialize, records))
    return page(
        items,
        ctx,
        lambda r: [r["observed_at"], r["signal_id"], r["source_id"]] if obs else [r["occurred_at"], int(r["id"][4:])],
    )
