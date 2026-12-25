"""Niagara read-only hydronic data service; stores telemetry, events and topology in TimescaleDB."""

import os, time, json, pathlib, math, threading, logging, hmac, urllib.request, urllib.error, urllib.parse, datetime as dt, mimetypes
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from contextlib import contextmanager
from collections import defaultdict
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from oauth import exchange, save_token, TOKEN_FILE, OPENER
import storage_policies
import resource_api as resource
import api
import mutations
from model_rules import model_problems
from primitives import coerce as typed_coerce, normalize_viessmann, water_heat_btu_per_hour, counter_transition

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("niagara")
UTC = dt.timezone.utc


def now():
    return dt.datetime.now(UTC)


def json_default(v):
    if isinstance(v, dt.datetime):
        return api.iso(v if v.tzinfo else v.replace(tzinfo=UTC))
    if isinstance(v, dt.date):
        return v.isoformat()
    return str(v)


DB = dict(
    host=os.getenv("DATABASE_HOST", "db"),
    dbname=os.getenv("DATABASE_NAME", "niagara"),
    user=os.getenv("DATABASE_USER", "niagara"),
    password=os.getenv("DATABASE_PASSWORD", ""),
)
MODEL_FILE = pathlib.Path(os.getenv("MODEL_FILE", str(pathlib.Path(__file__).parent / "config/system.json")))
BINDINGS_FILE = pathlib.Path(os.getenv("MQTT_BINDINGS_FILE", str(MODEL_FILE.parent / "mqtt-bindings.json")))
WEB = pathlib.Path(os.getenv("WEB_ROOT", str(pathlib.Path(__file__).parent.parent / "dist"))).resolve()


def bundled_snapshots():
    """Analytics snapshots shipped with the app (dist/analytics/<kind>.json), used until the database has newer ones."""
    out = {}
    for path in sorted((WEB / "analytics").glob("*.json")):
        if path.name.count(".") == 1:
            d = json.loads(path.read_text())
            out[d["kind"]] = d
    return out


MODEL = json.loads(MODEL_FILE.read_text())
SIGNALS = {s["id"]: s for s in MODEL["signals"]}
BINDINGS = json.loads(BINDINGS_FILE.read_text()) if BINDINGS_FILE.exists() else {}
MIN_INTERVAL = max(120, int(os.getenv("VIESSMANN_POLL_SECONDS", "120")))
STOP = threading.Event()


@contextmanager
def conn():
    with psycopg.connect(**DB, row_factory=dict_row) as c:
        yield c


def stamp(s, default=None):
    if isinstance(s, (float, int)):
        return dt.datetime.fromtimestamp(s / 1000 if s > 1e12 else s, UTC)
    if isinstance(s, str):
        v = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
        return v if v.tzinfo else v.replace(tzinfo=UTC)
    return default


def initialise():
    global MODEL, SIGNALS, BINDINGS
    migrations = sorted((pathlib.Path(__file__).parent / "migrations").glob("[0-9][0-9][0-9]_*.sql"))
    with conn() as c:
        for mig in migrations:
            c.execute(mig.read_text(), prepare=False)
    # Continuous-aggregate refresh cannot run in a transaction. It only recomputes invalidated
    # ranges, so after the first backfill this is cheap on every start.
    with psycopg.connect(**DB, autocommit=True) as c:
        storage_policies.apply(c)
        c.execute(
            "CALL refresh_continuous_aggregate('obs_hourly', NULL, now() - %s::interval)",
            (storage_policies.load()["rollup_refresh"]["end_offset"],),
        )
    with conn() as c:
        saved = c.execute("SELECT document FROM model_configuration WHERE id=1").fetchone()
        problems = model_problems(saved["document"] if saved else MODEL)
        for problem in problems:
            log.error("Model: %s", problem)
        # A bad seed file must never become the first model. A saved model keeps collecting while it is repaired.
        if problems and not saved:
            raise SystemExit("The seed model is invalid; see the errors above.")
        for collection in mutations.COLUMNS:
            for record in MODEL[collection]:
                mutations.mirror(c, collection, record, on_conflict="keep")
        if saved:
            previous = SIGNALS
            MODEL = saved["document"]
            SIGNALS = {s["id"]: s for s in MODEL["signals"]}
            # Explicit persisted bindings take precedence over old seed topic mapping.
            changed = {
                sid
                for sid, s in SIGNALS.items()
                if sid not in previous or s.get("binding") != previous[sid].get("binding")
            }
            BINDINGS = {topic: b for topic, b in BINDINGS.items() if b.get("signal_id") not in changed}
            BINDINGS.update(
                {
                    s["binding"]["topic"]: {"signal_id": s["id"], **s["binding"]}
                    for s in MODEL["signals"]
                    if s["id"] in changed and s.get("source_id") == "mqtt" and s.get("binding", {}).get("topic")
                }
            )


def source_health(source, ok, error=None):
    with conn() as c:
        c.execute(
            "UPDATE source SET last_contact=now(),last_error=%s,last_ok=CASE WHEN %s THEN now() ELSE last_ok END WHERE id=%s",
            (None if ok else str(error or "unavailable")[:160], ok, source),
        )


def read_val(r):
    if not r:
        return None
    for k in ("value_number", "value_bool", "value_text"):
        if r.get(k) is not None:
            return r[k]


def coerce(s, val):
    return typed_coerce(s["data_type"], val)


def insert(c, sid, source, value, at=None, source_time=None, quality="good"):
    s = SIGNALS.get(sid)
    if not s or s["source_id"] != source:
        return False
    at = at or now()
    try:
        v = coerce(s, value)
    except (ValueError, TypeError):
        v = None
        quality = "invalid"
    if v is None and quality in ("good", "estimated"):
        quality = "invalid"
    # Lock per signal to serialize event detection across source callbacks.
    c.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (sid,))
    old = c.execute("SELECT * FROM latest_observation WHERE signal_id=%s", (sid,)).fetchone()
    n = v if s["data_type"] == "number" else None
    b = v if s["data_type"] == "boolean" else None
    t = v if s["data_type"] == "text" else None
    ret = c.execute(
        """INSERT INTO observation(time,signal_id,source_id,source_time,value_number,value_bool,value_text,quality)
       VALUES(%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING RETURNING signal_id""",
        (at, sid, source, source_time, n, b, t, quality),
    ).fetchone()
    if not ret:
        return False
    if s["data_type"] == "boolean" and quality == "good" and (not old or at > old["time"]):
        prior = read_val(old) if old and old["quality"] == "good" else None
        gap = not old or (at - old["time"]).total_seconds() > s["expected_seconds"] * 2.5
        changed = prior is not None and prior != v
        if changed:
            c.execute(
                """INSERT INTO state_event(time,signal_id,kind,prior,state,source_id,details)
              VALUES(%s,%s,'transition',%s,%s,%s,%s)""",
                (at, sid, Jsonb(prior), Jsonb(v), source, Jsonb({"gap": bool(gap)})),
            )
        if sid == "boiler.active":
            # Poll transition time approximates edge; unknown/gapped intervals never count as complete cycles.
            if gap:
                c.execute("UPDATE firing_cycle SET stop_time=%s,completeness='gap' WHERE stop_time IS NULL", (at,))
                if v:
                    c.execute(
                        "INSERT INTO firing_cycle(start_time,completeness) VALUES(%s,'partial') ON CONFLICT DO NOTHING",
                        (at,),
                    )
            elif changed and v:
                outdoor = c.execute(
                    "SELECT value_number FROM latest_observation WHERE signal_id='weather.outdoor' AND quality='good' AND time > %s-interval '5 minutes'",
                    (at,),
                ).fetchone()
                c.execute(
                    "INSERT INTO firing_cycle(start_time,completeness,outside_f) VALUES(%s,'observed',%s) ON CONFLICT DO NOTHING",
                    (at, outdoor["value_number"] if outdoor else None),
                )
            elif changed and not v:
                c.execute(
                    """UPDATE firing_cycle SET stop_time=%s,duration_seconds=CASE WHEN completeness='observed' THEN EXTRACT(EPOCH FROM (%s-start_time)) ELSE NULL END
                 WHERE stop_time IS NULL""",
                    (at, at),
                )
    return True


def derive(c, at=None):
    at = at or now()
    c.execute("SELECT pg_advisory_xact_lock(hashtext('niagara-derived'))")
    graph = {s["id"]: s for s in MODEL.get("calculations", [])}
    specs = []
    seen = set()

    def visit(key):
        if key in seen or key not in graph:
            return
        seen.add(key)
        for dep in graph[key]["inputs"]:
            visit(dep)
        specs.append(graph[key])

    for key in graph:
        visit(key)
    inputs = list({i for spec in specs for i in spec["inputs"]})
    rows = {r["signal_id"]: r for r in c.execute("SELECT * FROM latest_observation WHERE signal_id=ANY(%s)", (inputs,))}
    for spec in specs:
        r = [rows.get(k) for k in spec["inputs"]]
        valid = all(
            x
            and x["quality"] in ("good", "estimated")
            and x["value_number"] is not None
            and 0 <= (at - x["time"]).total_seconds() <= spec["max_age_seconds"]
            for x in r
        )
        if valid:
            valid = (max(x["time"] for x in r) - min(x["time"] for x in r)).total_seconds() <= spec["max_skew_seconds"]
        result = None
        if valid:
            vals = [read_val(x) for x in r]
            op = spec["operation"]
            if op == "difference":
                result = vals[0] - vals[1]
            elif op == "water_heat":
                result = water_heat_btu_per_hour(*vals)
            elif op == "sum":
                result = sum(vals)
        quality = spec["quality"] if result is not None else "stale"
        insert(c, spec["id"], "derived", result, at, quality=quality)
        rows[spec["id"]] = dict(signal_id=spec["id"], time=at, value_number=result, quality=quality)


class Viessmann:
    base = "https://api.viessmann-climatesolutions.com"

    def __init__(self):
        self.client = os.getenv("VIESSMANN_CLIENT_ID", "")
        self.token = {}
        self.last_load = 0
        self.path = None
        self.next_delay = MIN_INTERVAL

    def load(self):
        if TOKEN_FILE.exists():
            st = TOKEN_FILE.stat().st_mtime
            if st != self.last_load:
                self.token = json.loads(TOKEN_FILE.read_text())
                self.last_load = st
        if not self.token:
            self.token = {
                "access_token": os.getenv("VIESSMANN_ACCESS_TOKEN", ""),
                "refresh_token": os.getenv("VIESSMANN_REFRESH_TOKEN", ""),
            }

    def refresh(self):
        self.load()
        if not self.token.get("refresh_token") or not self.client:
            raise RuntimeError("OAuth authorization required")
        data = exchange(
            {"grant_type": "refresh_token", "client_id": self.client, "refresh_token": self.token["refresh_token"]}
        )
        data.setdefault("refresh_token", self.token.get("refresh_token"))
        self.token = save_token(data)
        self.last_load = TOKEN_FILE.stat().st_mtime

    def request(self, path, retry=True):
        self.load()
        if not self.token.get("access_token") or (
            self.token.get("expires_at", time.time() + 600) < time.time() + 60 and self.token.get("refresh_token")
        ):
            self.refresh()
        req = urllib.request.Request(
            self.base + path,
            headers={"Authorization": "Bearer " + self.token["access_token"], "Accept": "application/json"},
        )
        try:
            with OPENER.open(req, timeout=25) as response:
                return json.load(response)
        except urllib.error.HTTPError as e:
            if e.code == 401 and retry and self.token.get("refresh_token"):
                self.refresh()
                return self.request(path, False)
            if e.code == 429:
                try:
                    retry_seconds = float(e.headers.get("Retry-After", 0))
                except (ValueError, TypeError):
                    retry_seconds = 0
                self.next_delay = max(900, retry_seconds)
            raise RuntimeError("Viessmann HTTP " + str(e.code)) from None

    def discover(self):
        iid = os.getenv("VIESSMANN_INSTALLATION")
        gid = os.getenv("VIESSMANN_GATEWAY")
        did = os.getenv("VIESSMANN_DEVICE")
        if not iid:
            installations = self.request("/iot/v2/equipment/installations").get("data", [])
            if len(installations) != 1:
                raise RuntimeError("Set VIESSMANN_INSTALLATION (zero or multiple installations)")
            iid = str(installations[0]["id"])
        if not gid:
            gateways = self.request(f"/iot/v2/equipment/installations/{iid}/gateways").get("data", [])
            if len(gateways) != 1:
                raise RuntimeError("Set VIESSMANN_GATEWAY (zero or multiple gateways)")
            gid = gateways[0].get("serial") or gateways[0].get("serialNumber") or gateways[0].get("id")
        if not did:
            devices = self.request(f"/iot/v2/equipment/installations/{iid}/gateways/{gid}/devices").get("data", [])
            heating = [d for d in devices if d.get("deviceType") == "heating"]
            if len(heating) != 1:
                raise RuntimeError("Set VIESSMANN_DEVICE (zero or multiple heating devices)")
            did = str(heating[0]["id"])
        self.path = f"/iot/v2/features/installations/{iid}/gateways/{gid}/devices/{did}/features"

    def poll(self):
        if not self.path:
            self.discover()
        payload = self.request(self.path)
        byname = {
            x["feature"]: x for x in payload.get("data", []) if x.get("isEnabled", True) and x.get("isReady", True)
        }
        at = now()
        with conn() as c:
            old_starts = read_val(
                c.execute(
                    "SELECT * FROM latest_observation WHERE signal_id='boiler.starts' AND quality='good'"
                ).fetchone()
            )
            old_active = read_val(
                c.execute(
                    "SELECT * FROM latest_observation WHERE signal_id='boiler.active' AND quality='good'"
                ).fetchone()
            )
            new_starts = normalize_viessmann(byname.get("heating.burners.0.statistics", {}), "starts", "starts")
            new_active = normalize_viessmann(byname.get("heating.burners.0", {}), "active", "")
            for sid, s in SIGNALS.items():
                if s["source_id"] != "viessmann":
                    continue
                fname, pname = s["meta"]["feature"].split("|")
                f = byname.get(fname, {})
                v = normalize_viessmann(f, pname, s["unit"])
                try:
                    source_time = stamp(f.get("timestamp"))
                except ValueError:
                    source_time = None
                # Feature timestamp may represent last state change, not last poll; store both.
                insert(c, sid, "viessmann", v, at, source_time, quality="good" if v is not None else "invalid")
            missed = counter_transition(old_starts, new_starts, old_active, new_active)
            if missed:
                c.execute(
                    "INSERT INTO state_event(time,signal_id,kind,prior,state,source_id,details) VALUES(%s,'boiler.starts',%s,%s,%s,'viessmann',%s)",
                    (at, missed, Jsonb(old_starts), Jsonb(new_starts), Jsonb({"gap": True})),
                )
                c.execute(
                    "UPDATE firing_cycle SET stop_time=%s,duration_seconds=NULL,completeness='gap' WHERE stop_time IS NULL",
                    (at,),
                )
                if new_active is True:
                    c.execute(
                        "INSERT INTO firing_cycle(start_time,completeness) VALUES(%s,'partial') ON CONFLICT DO NOTHING",
                        (at + dt.timedelta(microseconds=1),),
                    )
        source_health("viessmann", True)

    def run(self):
        while not STOP.is_set():
            self.next_delay = MIN_INTERVAL
            try:
                self.poll()
            except Exception as e:
                msg = str(e) if isinstance(e, RuntimeError) else type(e).__name__
                log.warning("Viessmann: %s", msg)
                source_health("viessmann", False, msg)
            STOP.wait(self.next_delay)


def derived_run():
    while not STOP.is_set():
        try:
            with conn() as c:
                derive(c)
            source_health("derived", True)
        except Exception as e:
            log.warning("Derived collector: %s", type(e).__name__)
            source_health("derived", False, type(e).__name__)
        STOP.wait(30)


def mqtt_run():
    host = os.getenv("MQTT_HOST", "")
    if not host:
        source_health("mqtt", False, "MQTT broker not configured")
        return
    import paho.mqtt.client as mqtt

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="niagara-collector")
    if os.getenv("MQTT_USERNAME"):
        client.username_pw_set(os.environ["MQTT_USERNAME"], os.getenv("MQTT_PASSWORD"))
    if os.getenv("MQTT_TLS", "false").lower() == "true":
        client.tls_set(ca_certs=os.getenv("MQTT_CA_FILE") or None)

    def on_connect(cl, ud, flags, reason, props):
        if reason.is_failure:
            source_health("mqtt", False, "MQTT connection refused")
            return
        # Only exact configured read-only topics; never publishes commands.
        for topic, binding in BINDINGS.items():
            if SIGNALS.get(binding.get("signal_id"), {}).get("source_id") == "mqtt":
                cl.subscribe(topic, qos=1)
        source_health("mqtt", True)

    def on_disconnect(cl, ud, flags, reason, props):
        source_health("mqtt", False, "MQTT disconnected")

    def on_message(cl, ud, msg):
        binding = BINDINGS.get(msg.topic)
        if not binding or not binding.get("signal_id"):
            return
        sid = binding["signal_id"]
        at = now()
        try:
            raw = msg.payload.decode("utf-8").strip()
            try:
                obj = json.loads(raw)
            except json.JSONDecodeError:
                obj = raw
            source_ts = stamp(obj.get("ts")) if isinstance(obj, dict) else None
            value = obj.get(binding.get("field", "value")) if isinstance(obj, dict) else obj
            if binding.get("scale") is not None:
                value = float(value) * float(binding["scale"]) + float(binding.get("offset", 0))
            # Retained data without a source timestamp cannot prove fresh.
            quality = "stale" if msg.retain and not source_ts else "good"
            if source_ts and abs((at - source_ts).total_seconds()) > SIGNALS[sid]["expected_seconds"] * 2:
                quality = "stale"
            with conn() as c:
                insert(c, sid, "mqtt", value, source_ts or at, source_ts, quality)
            source_health("mqtt", True)
        except Exception as e:
            log.warning("MQTT signal %s rejected: %s", sid, type(e).__name__)

    client.on_connect = on_connect
    client.on_disconnect = on_disconnect
    client.on_message = on_message
    client.reconnect_delay_set(1, 60)
    client.connect_async(host, int(os.getenv("MQTT_PORT", "1883")), 60)
    client.loop_start()
    STOP.wait()
    client.loop_stop()
    client.disconnect()


def home_assistant_run():
    import home_assistant as ha

    base = os.getenv("HOME_ASSISTANT_URL", "")
    token = os.getenv("HOME_ASSISTANT_TOKEN", "")
    specs = [s for s in SIGNALS.values() if s["source_id"] == "home_assistant"]
    if not base or not token or not specs:
        return
    interval = max(15, int(os.getenv("HOME_ASSISTANT_POLL_SECONDS", "30")))
    while not STOP.is_set():
        try:
            states = ha.fetch_states(base, token)
            at = now()
            with conn() as c:
                for spec in specs:
                    entity = states.get(spec["binding"].get("entity_id"))
                    try:
                        value = ha.normalize(entity, spec)
                    except (ValueError, TypeError):
                        value = None
                    try:
                        source_at = stamp(entity.get("last_updated")) if entity else None
                    except (ValueError, TypeError):
                        source_at = None
                    insert(
                        c,
                        spec["id"],
                        "home_assistant",
                        value,
                        at,
                        source_at,
                        "good" if value is not None else "invalid",
                    )
            source_health("home_assistant", True)
        except Exception as e:
            # Never log a URL, bearer token, or HA's full set of entities.
            source_health("home_assistant", False, type(e).__name__)
            log.warning("Home Assistant: %s", type(e).__name__)
        STOP.wait(interval)


def model(c):
    saved = c.execute("SELECT document FROM model_configuration WHERE id=1").fetchone()
    result = (
        saved["document"]
        if saved
        else {
            **MODEL,
            **{
                t + "s": list(c.execute("SELECT * FROM " + t + " ORDER BY id"))
                for t in ("asset", "port", "connection", "room", "zone", "signal", "source")
            },
        }
    )
    statuses = {r["id"]: r for r in c.execute("SELECT id,last_ok,last_error,last_contact FROM source")}
    result["sources"] = [
        dict(x, **{k: v for k, v in statuses.get(x["id"], {}).items() if k != "id"}) for x in result["sources"]
    ]
    return result


def query_projection(path, query):
    q = {k: v[0] for k, v in urllib.parse.parse_qs(query).items()}
    if path == "series":
        agg = q.get("aggregate", "avg")
        if agg not in api.AGGREGATES:
            return {"error": "Unsupported aggregate"}, 400
        allowed = resource.csv(q.get("signals"))[:20]
        end = stamp(q.get("to"), now())
        begin = max(
            end - dt.timedelta(days=api.LIMITS["max_range_days"]),
            stamp(q.get("from"), end - dt.timedelta(hours=resource.bounded(q.get("hours"), 24, 1, 8760))),
        )
        width = max(
            60,
            math.ceil((end - begin).total_seconds() / api.LIMITS["max_series_buckets_per_signal"]),
            resource.bounded(q.get("bucket_seconds"), 60, 60, 86400),
        )
        result = defaultdict(list)
        if allowed:
            with conn() as c:
                for r in c.execute(
                    f"""SELECT time_bucket(make_interval(secs=>%s),time) AS time,signal_id,
                    {agg}(COALESCE(value_number,value_bool::int)) AS value, count(*) AS samples
                    FROM observation WHERE time >= %s AND time <= %s AND signal_id=ANY(%s) AND quality IN ('good','estimated')
                    GROUP BY 1,2 ORDER BY 1,2""",
                    (width, begin, end, allowed),
                ):
                    result[r["signal_id"]].append(dict(time=r["time"], value=r["value"], samples=r["samples"]))
        return dict(series=result, bucket_seconds=width, aggregate=agg, **{"from": begin, "to": end}), 200
    if path == "intervals":
        with conn() as c:
            profile = next(
                (p for p in model(c).get("interval_profiles", []) if p["id"] == q.get("profile", "burner")), None
            )
        if not profile:
            return {"error": "Unknown interval profile"}, 404
        ids = [profile["state_signal"]] + ([profile["counter_signal"]] if profile.get("counter_signal") else [])
        begin = now() - dt.timedelta(
            hours=resource.bounded(
                q.get("hours"), api.LIMITS["max_interval_hours"], 1, api.LIMITS["max_interval_hours"]
            )
        )
        with conn() as c:
            records = c.execute(
                "SELECT * FROM observation WHERE time>=%s AND signal_id=ANY(%s) ORDER BY time", (begin, ids)
            )
            return resource.interval_query(records, profile), 200
    return {"error": "Not found"}, 404


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_json(self, obj, status=200, headers=None):
        data = json.dumps(obj, default=json_default, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def rest(self, p, method="GET"):
        token = os.getenv("NIAGARA_API_TOKEN", "")
        secret = os.getenv("NIAGARA_ADMIN_TOKEN", "")
        admin = bool(
            secret
            and not secret.startswith("REPLACE")
            and hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + secret)
        )
        if token and not admin and not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + token):
            return self.send_json(
                {
                    "code": "authentication_required",
                    "message": "API token required.",
                    "hint": "Supply Authorization: Bearer <local API token>.",
                },
                401,
            )
        try:
            if p.path == "/api/collector" and method == "GET":
                with conn() as c:
                    count = c.execute("SELECT count(*) AS samples FROM observation").fetchone()["samples"]
                return self.send_json(
                    api.projection(
                        "collector",
                        "collector",
                        backend="timescaledb",
                        connected=True,
                        configured=True,
                        poll_interval=None,
                        samples=count,
                        polls=None,
                        next_due=None,
                        background=True,
                        grafana_url=os.getenv("GRAFANA_PUBLIC_URL") or None,
                    )
                )
            if p.path == "/api/openapi.json" and method == "GET":
                return self.send_json(json.loads((WEB / "openapi.json").read_text()))
            body = None
            if method in ("POST", "PATCH"):
                size = int(self.headers.get("Content-Length", "0"))
                if size > api.MODEL["max_body_bytes"]:
                    api.fail("body_too_large", "Body exceeds 32 KiB.", "Send one JSON resource.", 413)
                if size <= 0:
                    api.fail("invalid_body", "Body cannot be empty.", "Send one JSON resource.")
                try:
                    body = json.loads(self.rfile.read(size))
                except (ValueError, TypeError):
                    api.fail("invalid_json", "Malformed JSON.", "Send a JSON object.")
            parts = [urllib.parse.unquote(x) for x in p.path.split("/")[2:]]
            if (
                method in ("POST", "PATCH")
                and parts[0] in api.CONTRACT["mutations"]
                and len(parts) == (1 if method == "POST" else 2)
            ):
                q = urllib.parse.parse_qs(p.query, keep_blank_values=True)
                if set(q) - {"simulate"} or q.get("simulate", ["false"])[0] not in ("true", "false"):
                    api.fail("invalid_parameter", "Only simulate=true or false is supported.", "Consult OpenAPI.")
                simulation = q.get("simulate") == ["true"]
                if not simulation and not admin:
                    api.fail(
                        "authentication_required",
                        "Admin token required.",
                        "Use simulate=true or authorize a local model edit.",
                        403,
                    )
                with conn() as c:
                    c.execute("SELECT pg_advisory_xact_lock(hashtext('niagara-config'))")
                    m = model(c)
                    record = mutations.candidate(m, parts[0], parts[1] if len(parts) > 1 else None, body, method)
                    if simulation:
                        return self.send_json(mutations.preview(parts[0], record))
                    result = mutations.persist(c, m, parts[0], record, method)
                return self.send_json(
                    result,
                    201 if method == "POST" else 200,
                    {"X-Collector-Restart-Required": "true"}
                    if parts[0] in ("signals", "sources", "calculations")
                    else None,
                )
            return self.send_json(
                *api.route(p.path, p.query, conn, model, body, method, query_projection, bundled_snapshots)
            )
        except Exception as e:
            return self.send_json(*api.err(e))

    def do_GET(self):
        p = urllib.parse.urlparse(self.path)
        try:
            if p.path.startswith("/api/"):
                return self.rest(p)
            target = (WEB / (p.path.strip("/") or "index.html")).resolve()
            if not target.is_relative_to(WEB) or not target.is_file():
                return self.send_json({"error": "not found"}, 404)
            data = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(str(target))[0] or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except (ValueError, TypeError):
            self.send_json({"error": "invalid request"}, 400)
        except Exception as e:
            log.error("GET error: %s", type(e).__name__)
            self.send_json({"error": "database or service unavailable"}, 503)

    def do_POST(self):
        p = urllib.parse.urlparse(self.path)
        if p.path.startswith("/api/"):
            return self.rest(p, "POST")
        return self.send_json({"code": "not_found", "message": "Unknown resource", "hint": "See /openapi.json."}, 404)

    def do_DELETE(self):
        return self.send_json(
            {
                "code": "method_not_allowed",
                "message": "Deletion is not supported.",
                "hint": "Use a scoped PATCH where permitted.",
            },
            405,
        )

    def do_PATCH(self):
        p = urllib.parse.urlparse(self.path)
        if p.path.startswith("/api/"):
            return self.rest(p, "PATCH")
        return self.send_json({"code": "not_found", "message": "Unknown resource", "hint": "See /openapi.json."}, 404)


def main():
    initialise()
    for target in (Viessmann().run, mqtt_run, derived_run, home_assistant_run):
        threading.Thread(target=target, daemon=True).start()
    log.info("Niagara read-only collector serving port 8080")
    server = ThreadingHTTPServer(("0.0.0.0", 8080), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        STOP.set()
        server.server_close()


if __name__ == "__main__":
    main()
