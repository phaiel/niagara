# Niagara API and integration contract

## Architecture decision

Keep Niagara as the equipment inventory, hydraulic graph, topology editor, source
management and operational console. Grafana is a separate analytical consumer of
TimescaleDB with a dedicated SELECT-only role; it is not the system of record,
API server, or field-bus gateway. Community UniFi dashboards use external polling
and Grafana; there is no verified evidence here that the native UniFi Network UI
itself is implemented in Grafana.

`docker compose -f compose.yaml -f compose.grafana.yaml up -d`
provisions the Grafana sidecar and dashboard. Configure unique
`GRAFANA_DB_PASSWORD`, `GRAFANA_ADMIN_PASSWORD` and a tested image tag first.
Grafana is bound to loopback by default; use a trusted LAN reverse proxy with
authentication/TLS if exposing it. SQL authentication uses a non-owner role
granted SELECT only on signals, observations and events, not provider credentials.
Grafana provisioning is supplied and syntax-checked; the generated dashboard
has not been run in Docker here.

## Device compatibility matrix

| Source | Transport and ingestion path | Implementation status | Required verification |
|---|---|---|---|
| Viessmann Vitodens B1HE-120 | OAuth 2.0 PKCE, refresh token, HTTPS GET IoT features | Hosted SQLite and local collector implemented; fixture-tested | Authorize exact redirect; inspect available features, units and timestamps for this boiler/plan. A UI value or API field name alone is not proof of availability. No confirmed public notification webhook for these features. |
| Waveshare Industrial ESP32-S3 RS485/CAN | RS485 electrical transport; ESPHome Modbus client; Wi-Fi MQTT | Board's manufacturer documents isolated RS485. ESPHome supports Modbus client. Backend receives mapped MQTT topics on NAS. | Exact board revision, UART pins/direction, RS485 bus topology, baud/parity/stop bits, device IDs, register type/address, endianness and scale. No firmware or bus has been validated here. |
| Ultrasonic flow meters/TM1 | Read-only Modbus RTU into ESPHome; measured flow and temperatures normalized to gpm and °F | Transport and signal bindings are modeled; thermal calculations fixture-tested | Identify exact meter model/firmware and manual. The supplied TM1 sensor explicitly advertises DN50–700 mm; verify actual pipe diameter at measurement location. Do not assume this transducer works accurately on 1-inch piping. Verify fitting/pipe parameters, straight-run guidance, zero flow, independent flow check and temperature sensor calibration. Do not guess register addresses based on a similarly named meter. |
| Manifold and boiler temperature pickups | Sensor readings via ESPHome/MQTT | Typed numeric signals with freshness and sample quality | Sensor type, actual topic, units, probe placement and calibration. Confirm sample cadence; retained/no-timestamp state is not fresh. |
| Zone valve proof | Isolated contact sensing through ESPHome, MQTT boolean | Normalized boolean and state-change records | Confirm actual isolated end-switch contact/interface and distinguish thermostat demand from proof of valve movement. Electrical compatibility is separate from REST compatibility. |
| Room thermostats / Home Assistant | Server-side GET /api/states; explicit entity/attribute/value mapping | Optional local HA adapter with mocked state fixtures; no server credentials or mappings installed | Configure dedicated local HA user/token and only intended entity IDs. Climate mode heat does not mean actively heating; bind hvac_action or binary sensor proof. Use WebSocket state_changed / subscribe_entities plus reconnect snapshot for precise transitions in a later iteration. |
| MQTT | Local broker, exact topics, read-only subscriptions, optional TLS | NAS collector implemented; no live broker test | Broker/credentials and actual topic mapping; timestamped periodic reporting and availability/LWT should be wired in the final firmware. Non-changing values must not be treated as absent, or retained data as newly measured. |
| D1/SQLite | Hosted HTTP worker | Real SQLite integration tests against mock vendor service | Hosted collection presently on dashboard access unless configured for unattended scheduling. Cannot directly connect to local RS485, MQTT TCP or private LAN HA. |
| TimescaleDB | PostgreSQL hypertable, local continuous collector | SQL/routes implemented; pure Python tests | Run container migration, verify actual PostgreSQL/Timescale SQL and end-to-end data; no running database/containers available here. |

Viessmann documents 1,450 API calls per 24-hour window at the time of review.
One bulk features GET per 120 seconds is approximately 720 requests/day before
discovery/refresh and retries. Do not run hosted and NAS collectors simultaneously
against the same account by default; that would roughly double the call budget.
The hosted poll has a lease and 429 backoff; the local poll now has a minimum
120-second cadence and backs off on 429. Cloud polling is not sufficient to
capture every short burn. Unknown data and incomplete intervals remain explicit.

Useful primary documentation:
- https://developer.viessmann-climatesolutions.com/start/faq.html
- https://api.viessmann-climatesolutions.com/documentation/static/authentication
- https://www.waveshare.com/wiki/ESP32-S3-RS485-CAN
- https://esphome.io/components/modbus_controller/
- https://esphome.io/components/sensor/modbus_controller/
- https://developers.home-assistant.io/docs/api/rest/
- https://developers.home-assistant.io/docs/api/websocket/
- https://grafana.com/docs/grafana/latest/datasources/postgres/

## Canonical public API

The generated OpenAPI 3.0.3 contract lives at `dist/openapi.json` and
`dist/openapi.yaml` and is served at `/openapi.json`, `/openapi.yaml`,
and `/api/openapi.json`. Edit the shared registry
`local/config/api-contract.json` and generator, then run:

```sh
pip install -r scripts/requirements.txt
python scripts/generate-openapi.py
python scripts/build-worker.py
node scripts/test-worker.mjs
node scripts/test-contract.mjs         # shared vectors, Worker side
node scripts/test-ui.mjs
node scripts/test-composition.mjs      # resource/role/connection-driven frontend
python -m unittest discover -s local/tests   # includes the shared vectors, Python side
python scripts/validate-openapi.py
python scripts/validate-responses.py   # live Worker responses vs OpenAPI schemas
```

`tests/contract-vectors.json` is the single behavioural contract for both storage engines:
cursor pagination, numeric and relative-time ranges, mutations and dry runs, referential
integrity and burner-cycle inference (telemetry gaps, counter resets, unobserved starts,
out-of-order rows). Add a vector before changing either implementation. Timestamps are
RFC 3339 UTC with millisecond precision in both engines. Numbers in query strings follow one
grammar (sign, digits, fraction, exponent; no hex, digit separators or Infinity) and `per_page`
accepts ASCII digits only.

Examples:
```http
GET /api/assets?kind=manifold&per_page=50
GET /api/signals/boiler.active
GET /api/connections?from_port_id=boiler.supply
GET /api/observations?signal_id=boiler.modulation&observed_at[in_the_last][amount]=24&observed_at[in_the_last][unit]=hours&value[gte]=10
GET /api/signal_states?signal_id=boiler.active,boiler.modulation
GET /api/observation_series?signal_id=boiler.modulation&aggregate=avg&bucket_seconds=120
GET /api/interval_profiles/burner/summary?hours=168
GET /api/source_statuses
POST /api/connections?simulate=true
Content-Type: application/json

{"from_port_id":"boiler.supply","to_port_id":"separator.primary_supply","kind":"supply"}
```

- Resources are shallow, singular object-discriminated and independently
  retrievable by ID. ID, object, live_mode, created_at, updated_at, metadata
  on every independent resource; unrecorded config timestamps are null (do not
  pretend model registration time is equipment installation time). Provisional
  configuration uses live_mode false; actual telemetry uses true. Browser demo
  telemetry is never inserted into production observations.
- Default page size 50, cap 100; opaque keyset cursors and `X-After-Cursor`
  (empty when exhausted), `X-Per-Page`. Query scope and anchored relative time
  are encoded in the cursor, not an offset. Configuration uses stable ID
  descending because historical creation timestamps do not exist; observations
  use observed_at, signal_id, source_id descending and events use occurred_at,
  ID descending. Maximum 20 requested telemetry signals, 365-day observation
  windows, approximately 950 points/series, 168-hour interval summaries.
- Exact field filtering and typed range operators for numeric/timestamp fields,
  including relative times and calendar months/years. Impossible ranges yield
  empty pages, malformed values return structured errors. Computed series
  use inclusive time bounds only. No soft-delete semantics until soft deletion
  is actually supported. Query projections have explicit bounds; they are not
  mutable resources and do not pretend to have storage timestamps.
- Errors expose code/message/hint. Simulating a connection is deterministic and
  idempotent; validates port direction/medium without persisting or commanding
  equipment. Ten domain configuration collections support POST and PATCH on both storage engines. Local persistence requires admin authorization; hosted persistence is behind private Site access. Dry runs are supported on every mutation. No DELETE operations; immutable signal identity protects historical meaning. Local adapter changes require collector restart. Built-in UI definitions and measured data remain read-only.
- API provider quota is separate from Niagara request rate limiting. No fabricated
  Niagara request-rate-limit headers; configurable gateway quotas are a later
  production feature. The defined pagination/query limits are enforced.
- Private hosted service auth uses the site's service credential in
  OAI-Sites-Authorization, separate from one-time Viessmann user consent.
  Local API optionally authenticates `NIAGARA_API_TOKEN` as Authorization Bearer;
  bind local service to loopback or separately secure the API
  behind an authenticated reverse proxy before exposing it. No provider tokens
  are returned in serializers; known sensitive keys are removed. Do not store
  secrets or personal information in arbitrary metadata.
- Future webhooks and warehouse exports should call the same canonical
  serializers, with exact canonical response serialized as raw_json plus
  flattened top-level convenience fields. Outbound webhooks, durable event
  delivery, export jobs, and feedback ingestion are not implemented; do not
  advertise fake endpoints. Device command APIs are intentionally out of scope.

The browser consumes canonical resources and bounded projections, not dashboard-specific API responses.
Signals are located by `metadata.role` and owning asset or zone (`signalFor(asset, role)`), never by
hard-coded ID; every signal declares a role. Manifold branches are drawn by tracing connection
records from the manifold takeoff through the zone valve and emitter back to a manifold return;
a missing link is labelled on the map rather than inferred from port names. Telemetry is read from
`/api/signal_states` in batches of at most 20 signals. Simulation, recorded and live modes keep
separate stores; outside live mode, configuration edits are sent with `simulate=true` and applied
to the local view only.
Owned resources and useful references are nested one level, with `include=none` or named includes
for selective payloads. Child collections are independently paginated. Grafana panels use the
read-only database role and are embedded directly; no client chart renderer.
