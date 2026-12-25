# Niagara Hydronics

A read-only local monitoring system, with a provisional device/port topology and a dashboard inspired by network-operations consoles. It does not change boiler, thermostats, pumps, zone valves or equipment configuration.

## Start on your NAS or Docker host

The package requires Docker Engine + Docker Compose, with network reachability to your MQTT broker and to the official Viessmann API. Extract it into a new folder. These commands apply on your NAS, not on the hosted design-preview site.

1. Copy `.env.example` to `.env`. Set a unique strong `POSTGRES_PASSWORD` and `NIAGARA_ADMIN_TOKEN` (e.g. using `openssl rand -hex 32`). Set your Viessmann client ID and **exact redirect URI registered in the developer portal**. Do not publish this file.
2. Configure MQTT connection parameters and update `local/config/mqtt-bindings.json` to the exact ESPHome topics. The initial topics are illustrative. Leave `MQTT_HOST` blank until the bridge is ready.
3. Choose a host network exposure. The default is loopback, 127.0.0.1:8080, because the read endpoints contain household telemetry. For remote access, use SSH forwarding or an authenticated HTTPS reverse proxy; only bind to the LAN after evaluating its security. No database port is published.
4. Start and authorize:

```sh
docker compose up -d --build
docker compose run --rm --no-deps collector python oauth.py
docker compose logs -f collector
```

The OAuth helper prints the official login URL; authenticate directly with Viessmann and paste the complete callback URL into the terminal. The PKCE verifier is ephemeral, the callback state and redirect are checked, and the access/refresh tokens are stored in a private Docker volume with file mode 0600. The collector will load that file on its next poll. You can alternatively set a short-lived `VIESSMANN_ACCESS_TOKEN` in your protected .env for an initial test. Never put credentials in the dashboard or a Git repository.

5. Visit `http://127.0.0.1:8080` on the host (or your protected reverse-proxy address) and choose Local live. The UI automatically chooses local mode if it discovers the collector and no data mode preference has been saved.

The API provider uses the official `https://api.viessmann-climatesolutions.com/iot/v2/equipment/installations`, v2 gateway/device discovery and `/iot/v2/features/installations/{installation}/gateways/{gateway}/devices/{device}/features`. One features request per 120 seconds is the default. Discovery requires a unique installation, gateway, and heating device; set explicit ID environment variables if multiple devices exist. HTTP 401 invokes refresh once, with failures surfaced as source health. OAuth refresh endpoint is `https://iam.viessmann-climatesolutions.com/idp/v3/token`.

## Data architecture

```text
Viessmann IoT API ─ OAuth PKCE/refresh ───────┐
                                              ├── collector ─── TimescaleDB
TM1 meters ─ RS485/Modbus ─ Waveshare ESP32 ───┤      │               │
ESPHome temp sensors / valve end switches ─ MQTT      ├── state events │
Thermostat adapters ─ MQTT normalized topics ┘      └── derived heat  │
                                                                       │
                               Local dashboard ◄── REST API (config writes only) ┘
```

* **Asset**: equipment identity (boiler, manifold, meter, controller, valve, emitter, thermostat, gateway), independent of its address or source.
* **Port**: named water, control or telemetry connection with direction.
* **Connection**: physical supply/return, control wiring, or measurement association. All unverified plumbing and room mappings are provisional.
* **Room / zone**: independent room identity, thermostat, valve and manifold. No per-zone water-side heat estimate without a separate appropriate measurement.
* **Signal**: stable ID, label, source, asset or zone, type, unit, expected cadence and binding.
* **Observation**: Timescale hypertable with timestamp, source timestamp, receipt time, typed value and quality. Duplicate timestamp/signal/source keys are ignored. Time-series queries aggregate into bounded buckets. Source time is distinguished from poll/receive time.
* **State event**: transitions for burner, thermostat call, valve end switch. Start-counter discontinuities/missed starts are recorded.
* **Firing cycle**: inferred from polling edges. Gaps and the opening in-progress cycle are partial; only complete observed cycles enter cycle averages. Transition times are approximate to poll cadence and the source's update cadence, not exact ignition timestamps.
* **Derived signals**: every 30 seconds, water-side heat = 500 × US gal/min × supply-return °F, with source freshness and join-window checks. Do not treat as a calibrated heat meter. The 500 factor assumes water; verify fluid composition and physical calibration. If either manifold lacks fresh data, combined secondary BTU/h is unknown, not zero.
* Nothing is ever deleted automatically; there is no retention policy. Migration `003_timeseries.sql` compresses older `observation` chunks (on synthetic history, 431 MB of chunks became 13 MB) and maintains an hourly rollup, `obs_hourly`. The schedules are in `local/config/storage.json`, and the undo statements are in the migration. Pin tested image/package versions before production.

### MQTT contract (test wiring only)

The Waveshare ESP32-S3-RS485-CAN is a separate gateway asset. The two TM1 flow meters are separate Modbus devices; their signal values must be normalized before publish. The actual meter register addresses, word order, scaling, baud/parity and bus addresses remain to be verified. Do not flash guessed registers or assume the meter is suitable for a smaller pipe. Advertised TM1 DN50–700 mm range warrants checking the actual pipe OD/material and sensor compatibility.

| Topic | Example payload | Canonical unit |
|---|---|---|
| niagara/rad/flow | 1.65 | US gpm |
| niagara/rad/supply | 108.8 | °F |
| niagara/rad/return | 95.8 | °F |
| niagara/uf/flow | 1.10 | US gpm |
| niagara/uf/supply | 92.3 | °F |
| niagara/uf/return | 84.3 | °F |
| niagara/boiler/supply | 109.7 | °F |
| niagara/boiler/return | 98.8 | °F |
| niagara/living/call | ON | bool |
| niagara/living/end_switch | ON | bool |
| niagara/living/temperature | 70.8 | °F |
| niagara/living/setpoint | 71 | °F |

Each mapped topic can alternatively carry JSON `{"value":1.65,"ts":"2026-12-21T20:00:00Z"}`. The mapping permits a custom `field` and optional numeric `scale`, `offset`. For flow meters reporting m³/h, a scale of approximately 4.402867 converts to US gpm; confirm actual register unit first. Use unique Modbus slave addresses on a shared bus, verified serial settings, and appropriate RS485 termination per hardware documentation. Use MQTT heartbeat publishing for call/end-switch state (on change plus periodic status), not only one retained message. Retained values without a source timestamp are marked stale. Nonfinite numbers and invalid types are not treated as valid data.

The collector subscribes only to configured exact topics; it never publishes commands. Thermostat web adapters (Nest/Ecobee or other) should publish to the same MQTT contract; direct provider OAuth adapters aren't implemented yet. A boiler flow signal is optional and has no assumed physical measurement.

## Local API

See the shared OpenAPI contract below. Configuration creates and scoped updates use `POST /api/{collection}` and
`PATCH /api/{collection}/{id}`. Hosted writes persist in SQLite behind private Site access; local writes require the admin bearer token. `simulate=true` validates without writes.

Use `local/config/system.json` to review and revise the initial test model before first boot, then run `python scripts/sync.py` to update the files generated from it. The collector refuses to start a new database from a model that breaks a rule. The hosted preview supports persisted connection edits and JSON export. Copy the reviewed export into the local config **before first startup**. Once the local DB is initialized, stable IDs/relationships are preserved; edits to the JSON seed alone do not overwrite existing database records. Model edits in the local UI persist to the database. Export a backup before reinitializing. The preview contains one real Dec 21 Viessmann snapshot and reported counter deltas, but never inserts those or synthetic readings into the live database.

## Validation status

```sh
python -m pip install -r local/requirements.txt -r scripts/requirements.txt   # once
npm ci                                                                        # once; development tools only
python scripts/check.py          # generated files, lints, worker build, every test
python scripts/check.py --fast   # the same without the analytics suite
npm run format                   # Prettier for the page and scripts, Ruff for Python
```

Set `NIAGARA_TEST_PG="host=/tmp port=5433 user=postgres"` to include the TimescaleDB tests, which create and drop their own database. The rules these checks enforce are in `docs/conventions.md`.

The web interface was opened on Home, System, History, Plan and Settings, in Simulation, Recorded and Live. Real Viessmann v2 API was previously verified against the residence boiler with a read-only bearer, including burner hours, starts, modulation, outdoor and supply values. The collector has been run against a real TimescaleDB, including an in-place upgrade from the previous version. Docker and MQTT hardware were not available, so **OAuth renewal, Modbus/ESPHome, and NAS deployment must still be tested**. This is a development foundation, not a commissioned control system. The hosted preview does not have access to NAS hardware. Configuration writes there persist in SQLite behind private Site access.

## References
- Viessmann developer portal: https://developer.viessmann-climatesolutions.com/start/api-products.html
- Viessmann authentication: https://api.viessmann-climatesolutions.com/documentation/static/authentication
- Waveshare board: https://www.waveshare.com/wiki/ESP32-S3-RS485-CAN
- Timescale: https://docs.timescale.com/

## Hosted SQLite prototype (v0.2)

The private hosted site is a separate read-only Viessmann collector, using D1 (SQLite) rather than the NAS TimescaleDB. Connect your Viessmann client by registering the displayed HTTPS callback and completing the OAuth PKCE flow in Data Sources; the server encrypts renewable credentials with a runtime secret. Credentials and equipment identifiers are runtime environment settings, never part of browser JS. Behind a proxy, set `PUBLIC_ORIGIN` to the address people open, so writes and the sign-in callback use it. The prototype uses a single combined feature GET at most once every 120 seconds, with a database lease preventing duplicate simultaneous polls and a 429 backoff. It polls when the dashboard is open (or its private `/api/poll` writer is triggered); there is no deployed background timer. Use the Docker collector for continuous high-resolution sampling. If using both collectors, share the vendor's request quota deliberately. Records use the same observation fields (time, signal/source IDs, source time, received time, typed value and quality) as the production schema; the SQLite time columns are Unix milliseconds. No demo data goes to storage. Cycle boundaries inferred from polls are approximate; gaps and counter changes prevent treating missed starts as complete cycles.

The system map now defaults to conceptual primary/secondary circuits with paired manifold headers; the control and telemetry tabs are separate layers. The editable port-connection graph remains the source of truth for as-built changes. The conceptual graphic is provisional; edits to raw links do not automatically re-layout it.

## Screens

The design and its reasoning are in `docs/design-reasoning.md` (copied from the master Claude Doc). Screens show labels, values, units and icons only, with no sentences, and colour marks only what is off target or faulted.

The sidebar picks the house at the top and the data source at the bottom. In between, the live pages (Home, System, History) and Plan are separate groups. The sidebar folds to icons (Ctrl/Cmd+B). On a narrow window the pages move to a tab bar at the bottom. Each house is its own model with its own rooms: today's house, and the renovation as a planned house (`houses` view in `system.json`, each item naming a phase of the house snapshot). A planned house has no live equipment, so it shows Plan and Settings only.

| Rail | Answers | Holds |
| --- | --- | --- |
| Home (`#home`, default) | Is every room warm? Is the heat on? Is anything wrong? | A status readout (rooms in range, heat source, outside, data age); both floors' plans with each room's temperature against its setpoint; a side panel for the house or the selected room (last 24 hours, call, valve, trend, equipment, heat in Btu/h); a list view |
| System (`#system`) | What is the equipment doing? | The schematic with the boiler card and circuits; Devices and Events tabs; faults that belong to no room, with a badge on the rail |
| History (`#history`) | How did it go over days and weeks? | Burner cycles over the configured window; Grafana panels once Grafana is set up |
| Plan (`#plan`) | Where is the heat, where does it go, and will each room stay warm? | The plan with one layer of the model at a time: temperature as a heat map, heat loss, heat supply, sun; now or on the coldest day; heat loss and sun also on the 3D house. The panel has the selected room's heat flow, radiators, sun and loss rate, or the house's what-ifs, learned rooms and sensors to place |
| Settings (`#settings`) | Where does the data come from? | Data sources, OAuth, Grafana setup, the model with its radiators still missing sizes, export |

Old addresses redirect (analytics → Plan's heat loss layer; overview, rooms → Home; topology, equipment, events → System; house → Plan; integrations → Settings). A room selected on Home stays selected on Plan, and the address carries it (`#home/living`, `#plan/living`, `#plan/loss/living`). Home's thresholds (comfort band, valve proving time, stale limit, chart windows) are in the `home` view of `system.json`; Plan's are in `[design.view]` and `[heat_map]` of `analytics/config/rooms_plan.toml`, and its supply temperatures are `[design] default_supply_f`; fault thresholds are in the `system` view.

Pages that live in their own files register in `VIEWS` (contract at the top of `dist/app.js`): `dist/views/floorplan.js` draws the floor plan both Home and Plan use, and `dist/views/home.js`, `dist/views/plan.js` are Home and Plan. `dist/views/layers.js` holds Plan's layers, and `dist/lib/heatflow.js` with `dist/lib/roomheat.js` solves the heat flow.

Per-room numbers, all computed in the page from the model, the live values and the snapshots (method and sources in `docs/rooms-design-notes.md`):

- **Heat loss** is the learner's figure for the room once it has published from live data. Otherwise it is modelled from three parts: the walls, windows and doors the room's outline touches, with the envelope's U-values for the what-if assumptions; air leakage by volume; and the ceiling for second-floor rooms. The air and ceiling assumptions for each phase are in `analytics/config/rooms_plan.toml`. Simulated learner output from the test house is never used to size this house.
- **Emitter output** follows output = Q_ref × (ΔT / ΔT_ref)^n from each radiator's rating: EDR from the cast-iron section tables, watts at ΔT50 for EN 442 panels, Btu/h per foot for baseboard, or any rated point, with paint and cover derating. Radiant floors give (mean water − room) / (R_panel + R_cover + R_surface) per square foot, up to the floor-surface limit.
- **Held temperature** on Plan is the room temperature at which the emitters' output at the chosen supply equals the room's loss to the design outdoor temperature, found by bisection and capped at the design indoor temperature.
- **Heat in** is the manifold meter's reading shared among the rooms whose valves are proven open, by each room's emitter output at the current mean water temperature once every open room's emitters are rated or learned, and evenly until then.

Room outlines are architecture and live in `analytics/config/rooms_plan.toml`, one entry per room per phase: rectangles in feet (x from the left, south, wall; d back from the street face) and the zone that heats the room, or for the renovation whether it keeps its zone's emitters or gets a planned radiant floor. Radiators are equipment and live on the zone's emitter asset in `system.json`: `meta.plan.units` holds each radiator's wall, position, length and rating, and `meta.plan.radiant` holds a floor's product and overrides. **Edit sizes** in Plan's room panel takes the sizes stamped or measured on each radiator and places radiators by clicking the plan. It saves with `PATCH /api/assets/{id}`; in Live mode on the NAS the save needs the local admin token, and in Simulation and Recorded modes it applies to the open page only. Moves between rooms after the renovation are a what-if kept in the browser.

The physics stays in the analytics package. The page looks values up in versioned snapshots, and the per-room numbers above are sums and shares of those values and the live readings. The analytics package writes the snapshots and the API serves the newest per kind:

| Kind | Contents | Written by |
| --- | --- | --- |
| `house` | Display surfaces per phase, each tagged with its envelope element; openings with their wall position; floors and cut heights; outer walls in one-foot strips per floor with their element and boundary; the floor plans (walls, partitions, glass, fixtures, stairs) and rooms per phase; the emitter rating and room-load library; basement footprint and depths; neighbours; sun paths | `python -m niagara_analytics snapshot` |
| `envelope` | Every heat path per phase, tabulated over the unknowns it depends on, and the total by group for every combination | same |
| `solar` | Solar heat per window for a weather period: open sky, self-shaded, with neighbours | same, with `--weather` |
| `rooms` | The learner's per-room heat loss, emitter output and exponent, evidence and what each room needs to publish | same, with `--learner-state` |

- `GET /api/analytics_snapshots` lists the latest of each kind, and `GET /api/analytics_snapshots/{kind}` returns one with its data. Both are in the OpenAPI contract.
- Migration `004_analytics.sql` adds the `analytics_snapshot` table. Rows are appended, so earlier results stay. `--database CONNINFO` writes there, and until it has a kind the API serves the copy bundled in `dist/analytics/`.
- Simulated rooms (`dist/analytics/rooms.simulation.json`, the learner run on the realistic test house) appear only in Simulation mode and are labelled as such; the API and the database refuse them. In Live mode the rooms card says nothing has been learned until a real snapshot exists.
- `python -m niagara_analytics air` (in `analytics/`, about ten minutes) solves the 3D air again after a wall or a radiator changes, before the snapshots are rebuilt. It writes `analytics/house_model/air/`, which only the calculation reads.
- `python -m eval.build_app_snapshots --rooms` (in `analytics/`) rebuilds the bundled files. The 3D view uses a minified subset of three.js r188 in `dist/vendor/` (MIT, licence alongside), so it works without internet access.

## Composable API

One resource API at `/api`; generated contract at `/openapi.json` and `/openapi.yaml`.
All resource IDs remain independently addressable. Relationships expand one level by default; `include=none` returns only the resource.

| Primitive | Endpoint |
| --- | --- |
| Equipment and owned ports | `GET /api/assets/boiler`, `GET /api/assets/boiler/ports` |
| Room and zones | `GET /api/rooms/room_living/zones` |
| Connections and endpoint ports | `GET /api/connections?kind=supply` |
| Individual signal | `GET /api/signals/boiler.active` |
| Latest states | `GET /api/signal_states?signal_id=boiler.active,boiler.modulation` |
| Observations | `GET /api/observations?signal_id=boiler.active` |
| Aggregate series | `GET /api/observation_series?signal_id=boiler.modulation` |
| Interval summary | `GET /api/interval_profiles/burner/summary` |
| Source health | `GET /api/source_statuses`, `GET /api/collector` |
| Analytics snapshots | `GET /api/analytics_snapshots`, `GET /api/analytics_snapshots/envelope` |

Cursor page sizes 1–100; range operators and query limits in OpenAPI. No device writes.
Hosted edits persist in D1; local writes require an admin token. No DELETE operations.

### Grafana

Use `docker compose -f compose.yaml -f compose.grafana.yaml up -d` for native Grafana charts.
Set `GRAFANA_DB_PASSWORD`, `GRAFANA_ADMIN_PASSWORD`, and browser-accessible `GRAFANA_PUBLIC_URL`
(default http://localhost:3000/). Use the same HTTPS origin or an authenticated trusted LAN reverse proxy
for remote browser embedding; sign in to Grafana before opening Niagara. Anonymous access is disabled.
The hosted Site has SQLite but cannot run Grafana or access the NAS database. Its chart panels show a
connection state until configured with a reachable Grafana instance. No custom or synthetic graphs.

### Composition

- Assets own typed ports; connections reference ports. Zones relate rooms, valves,
  thermostats and manifolds. Circuit collections group members and bind signal roles.
- Signals specify unit, value type, source binding, freshness and semantic roles.
- Calculation definitions declare output ID, operation, input IDs, quality policy,
  age and skew limits. The local collector evaluates differences, water-side BTU/h,
  and sums in declared dependency order, with stale inputs producing stale outputs.
  The hosted prototype stores Viessmann data only; local/MQTT-derived readings are
  unavailable here until inputs arrive through a local collector.
- Interval profiles bind a boolean state, optional counter, maximum gap, and short
  interval threshold. Counter-backed inference requires time-aligned samples;
  open or gapped observations are not counted as complete cycles.
- Views bind resource collections and signal IDs into reusable metric, allocation,
  demand, table, chart, source-panel, and schematic glyph renderers. Spatial layout
  is a separate view resource that carries positions, port coordinates and routing
  hints. Newly added equipment appears in an unpositioned area until placed.
- Assets, ports, connections, rooms, zones, signals, sources, circuits, calculations and interval profiles support GET/POST/PATCH. Observations, events, status, series, interval summaries and built-in UI definitions remain read-only.
- Mutations use client-assigned stable IDs (optional for derived connection IDs), typed input schemas, reference validation, duplicate detection, no device writes, and no hard deletion. Immutable signal source, type and unit prevent historical reinterpretation; create a new signal for incompatible changes. PATCH replaces only supplied fields; nested metadata and binding objects are replaced as a whole.
- Hosted configuration uses a revision-guarded SQLite model document; local transactions mirror physical configuration to relational tables, preserving telemetry IDs and foreign keys. Local adapter and calculation changes require restarting the collector (`docker compose restart collector`); API reads reflect saved configuration immediately. The hosted Viessmann adapter reads the saved config on each poll. New source records do not automatically implement a vendor adapter.
- Source secrets stay in environment/credential storage, never in configuration bodies. Layout definitions are still maintained in source.


The SQLite implementation is tested against an in-memory database, with simulated
OAuth responses. The NAS
schema and storage rules are tested against a real TimescaleDB when `NIAGARA_TEST_PG` is set.

## API validation

`scripts/check.py` regenerates the OpenAPI file, builds the worker and validates real responses against it.

The validator rejects aliases/anchors, null enums, broken refs and duplicate operations/parameters; an installed openapi-spec-validator additionally performs formal OpenAPI validation.
