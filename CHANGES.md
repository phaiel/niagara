# Changes in this package

This package was rebuilt from the v0.1 source zip, using the summary of commit `93e30ae`.
It was not produced from that commit itself, so expect differences if you merge it with
your deployed branch. Every change is in `git log`; the original upload is the `baseline` commit.

## Checked against the boiler, with the real radiators
- **The house total now matches what the boiler delivers**: 527 Btu/h·°F, not 1,501. One reading (5.0 m³ of gas in 15 hours on 21 December) sets it, in `[calibration]` of `house_model.toml`; its range is 391 to 703, and a longer, colder record should replace it. Heat loss in Plan shows the check.
- **The basement is an unheated space.** It was counted as heated to 68°. The first floor now loses heat into it through its own floor.
- **The vented attic is warmed by the bare ceilings under it.** It was taken at the outdoor temperature.
- **Radiators have their real length, height and depth**: Baseray 10 ft by 9⅞ in, Regent 18½ by 59 in, dining radiator 8 sections by 38 in. They were all drawn 2 ft high. The bedroom and rear-room radiators were 3 to 3½ ft placeholders; until they are measured they are drawn at the smallest size that carries their room.
- **Warm floors reach where the tubing does**: the laundry edge to edge, under cabinets and appliances, up to the stairs (133 ft², was 92), where the covered part gives less; the first-floor bath everywhere but the tub (42 ft²).
- **On the coldest day today's rooms hold their thermostats**, and Plan gives the heat each one takes. It used to let a room go cold when its emitters' estimated output fell short, which says nothing about the house's heat loss. Only the planned house is still checked that way.
- **A room's color averages its temperature**, so a room at its setting is white. It averaged how the room feels, which cold walls pull lower.
- **The coldest day is −10°F**, which the owner has seen, not 0°F.
- **Colors go by the degree.** White is the target (the average setpoint now, 68° on the coldest day), and the scale runs 8° to either side. It used to stretch over whatever was on show and by how much floor was at each temperature, so half a degree could look like five.
- **No heat inside walls.** Cells that are only a partition's thickness are not warm floor. A strip of the laundry's panels sat in the wall to the stairs.
- **Radiators warm the map by their own height.** Every one was taken to cover 30% of its wall: the 59 in Regent covers 58% and the baseboard 10%.
- **Warm floors stay within their surface limit** (Warmboard 85°F, bath 87°F), in output and on the map. The laundry floor came out at 91.5°F. A floor is also drawn only as warm as the heat its room is getting, not at full output.
- **Colors stop at walls.** The map's last smoothing ran through them, so the sunroom's cold colored the living room up to 4 ft in while the outdoors colored nothing. It now passes only through open doorways, and the wall to the sunroom has the sunroom's temperature behind it, not the outdoors'.
- **The scale shows its white**: the bar under the temperature map is taller and outlined, so the middle color can be read against its degrees.
- **People and appliances** heat the rooms.
- **A 3D model of the air, conduction and radiation inside the house** (`analytics/niagara_analytics/air.py`, `python -m niagara_analytics air`) gives the heat map its pattern inside each room. It is for calculation only; no page draws it.

## The whole house loses heat, and doors open and close
- **The house total now has its ceilings, knee walls and air leakage.** They were missing. Today's house goes from 936 to 1,501 Btu/h·°F, the renovated one from 933 to 1,127. `docs/house-model.md` has the methods and sources.
- **First-floor ceilings under the roof count**, and so do the edges of second-floor rooms that face the attic.
- **Two attics, as the owner describes them** (`[attic]` in `house_model.toml`): 5″ of spray foam between the rafters over the bedrooms and hallway; a vented attic with bare ceilings behind that wall; 12″ batts over part of the laundry only. Each room lists what is above it. Insulating the vented attic is a What if.
- A blower-door result goes in `[air_leakage] blower_door`.
- **Sun on brick, siding and shingles** joins the sun through the windows, on the Sun layer and in the learner's `house.solar` signal, where each wall's own mass holds it back.
- **Doorways follow the measured law for air through a door**: heat grows with the 1.5 power of the difference. The old fixed rate was too low for a cold room beside a warm one.
- **Doors open and close**, on the plan and in the room panel. Bedrooms and closets start closed, the rest open (`closed_uses` in `rooms_plan.toml`).
- **Floors give what the water makes them give.** The 85° surface limit guides the design; it no longer caps the calculation.
- **The heat map shows what each spot feels**, not one color per room: the air there and the windows, walls, ceiling, floor and radiators it can see, through open doors too (operative temperature, ASHRAE 55). Its colors come from the field: the temperatures on show set the scale, and the legend reads it back. The coldest-day map is color only.
- **Rooms from A1**: the front bedroom's two closets and its true width, the rear room's closet, and the wall and door between the bedroom hallway and the rear hall. Closet 3 is the attic and has left the model. Closet 2 is the fridge.
- **Radiators**: the dining room's American Radiator Co. unit has a size (tube or column still to confirm), and the second-floor bath has a radiator (`emit_bath2`, size and thermostat to come). An emitter without a zone names its room in `meta.plan.room`.
- All thermal assumptions are in `house_model.toml`. The envelope snapshot lists elements only; the page adds them up for any What if.

## Plan with layers, and the heat map
- **Analytics is part of Plan.** One plan, one layer at a time: Temperature, Heat loss, Heat supply, Sun; now or on the coldest day. Heat loss and Sun also open in 3D. `#analytics` redirects.
- **Heat map.** `dist/lib/heatflow.js` solves the steady heat flow between emitters, rooms, walls, windows and floors on a 6-inch grid. Every room's heat in equals its heat out. What a published learned room measured replaces the drawing's figure.
- **A room's load includes the halls, closets and stairs it keeps warm**, so the coldest-day check asks more of the emitters than before.
- **Every interior square foot belongs to a room**: halls, stairs, closets and the back entry are on the plan, and the config loader rejects a gap. A space without a sensor shows color, not a number.
- **Sensors have places.** Put a thermostat or a new sensor on the plan, and its reading holds at that spot in the calculation.
- **The living room, dining room and kitchen are one zone** with one thermostat and three radiators. The `dining` zone, its thermostat, valve, emitter, ports and signals are gone from `system.json`.
- **Real emitters**: Burnham Baseray 9A, 10 ft (east wall, under the window); Hudson Reed Regent, 1355 W at ΔT50 (north wall, east corner). The first-floor stairs are where the owner's Warmboard plan has them.
- Baseboard ratings drop the 15% "heating effect" that I=B=R figures include.
- Walls are lighter, windows and doors close the wall at any height, and the dashed frames are gone.

## Sidebar
- The icon rail and the top bar are one sidebar: the house at the top, pages as rows of icon and label, the data source and refresh at the bottom. Pages gain the 48 px the top bar took.
- Pages are grouped in `NAV_GROUPS`: live (Home, System, History), design (Plan, Analytics), Settings. A planned house drops the live group.
- At 1100 px and under, the pages are a tab bar at the bottom. That is now the one breakpoint between wide and narrow, for the shell and the floor plans.
- It folds to icons with the button at the top or Ctrl/Cmd+B. The browser remembers the choice, and the house and data-source pickers stay under their icons.
- New logo: a drop that leans into a flame, sliced into the bars of a chart. It is also the browser tab icon (`dist/icon.svg`). The tab title is Niagara.
- Every icon in the sidebar shares one left edge and every label another. New icons for Plan, Analytics and Settings.
- The schematic fits the narrower page, with larger text.

## A display standard
- **One way to state things**: `docs/display-standard.md` sets the meaning of each color, the words and light for each state, the status words for a reading and the rounding of each quantity. `dist/lib/display.js` holds it as tables, every page uses them, and `lint-display` fails a page that does not. Settings › Key shows it.
- **Status light**: filled green for on, a ring for off. "Firing", "Standby", "Heating to", "Proven", "Reading", "Passive" and "Unbound" are gone.
- **Stale is amber**; red is only for down and fault.
- **Controls are black**, so green means only "on". This replaces the green accent below.
- **Alignment**: one inset for every panel, one row component instead of three, numbers right-aligned in tables, and icons centered with their text.
- **System**: valves and thermostats show their readings in Devices. Metric wording and rounding left `system.json`.
- **Removed**: the unreachable 3D rooms and emitters layers, with their own colors and state words.
- `lint-dead` also fails on a name nothing declares.

## A look of its own
- **One theme**: `dist/theme.css` holds every colour, type size, weight, row height and control height. The four stylesheets are rewritten on it; they had 22 type sizes, over 200 colours and two generations of rules layered together. `lint-css` keeps it that way.
- **Palette**: ink for readings and for what is selected or can be pressed, green for on, warm neutrals for the frame, and orange and blue only for heat and cold. Dark mode changes the token values and leaves the components alone. Settings chooses System, Light, or Dark.
- **Density**: 32 px rows (were 48), 13 px text, 8 px gaps between cards. Inter is bundled, so type looks the same on every device and the NAS needs no internet.
- **Plan**: the side panel shows each room's design load, largest first, when no room is selected. On a phone its floors stack, as on Home.

## One source for each rule
The quality audit's findings, fixed at their cause. The conventions and the check behind each one are in `docs/conventions.md`.
- **One rule set**: `local/model_rules.py` and `worker/rules.js` validate a write, the whole model at start-up and the shipped seed. Their constants moved to `api-contract.json`. A connection can no longer join two ports of one asset, and views, circuits and source panels are checked for missing IDs.
- **Databases** (NAS migration 005, hosted 0002): a good or estimated reading needs exactly one value, and a duplicate connection is refused. Both engines break ties for the latest reading the same way. Existing empty "good" rows become `invalid`. The unused `model_revision` table is dropped.
- **Generated files** come from `scripts/sync.py`: `dist/system.json`, `mqtt-bindings.json`, `dist/lib/contract.js` and OpenAPI. `build_model.py` and `profiles.py` are gone; they would have overwritten the current screens.
- **Escaping**: 227 values joined into markup now go through `esc()`, and `lint-html` keeps it that way. The rendered pages are byte-identical for the shipped model.
- **Snapshots**: Live mode falls back to the bundled house model, and one missing snapshot no longer blanks the others. Simulated rooms still never appear in Live mode.
- **Hosted**: a repeated poll timestamp is ignored. Writes and the sign-in callback work behind a proxy with `PUBLIC_ORIGIN`.
- **Dry runs** return `configuration_simulation` from every path.
- **Phone**: the header shows the collector status, and its controls fit.
- **Dead code** removed: the four old House cards, 19 other unused names in the page scripts, and unused queries in the collector.

## Houses, Analytics back, Plan without the abstractions
- **Houses**: the topbar selects the house. The renovation is its own planned house, not a toggle on today's; a planned house has no live pages.
- **Analytics** is a rail destination again: the 3D heat-loss and sun model, heat loss by element with the what-ifs, sun by facade, and the learned rooms, which had dropped out of the redesign.
- **Plan** is the floor plan for the coldest day and the selected room's panel. Removed: the scenario toggle, supply controls, "Lowest that works", Use, the status counts, the water temperature strip, the radiator schedule and the Envelope tab (now Analytics). Supplies come from config.
- **Missing radiator sizes** are configuration: listed in Settings › Model, not on Home's or Plan's tiles, strip or panels.
- **3D model**: the camera pulls back until every facade label is in frame, so a narrower canvas no longer cuts the Front label off. Dead click handlers for the removed Plan controls are gone.

## Redesign: Home, Plan, System, History, Settings
Built from `docs/design-reasoning.md`. Screens carry labels, values, units and icons only; colour marks what is off target or faulted.
- **Rail of five labelled destinations** replaces eight unlabelled icons. Old addresses redirect; Home is the landing page.
- **Home** (Now mode): status readout (rooms in range, heat source, outside, data age); both floors with each room's temperature against its setpoint, offset printed when outside the comfort band, heating shown as a glyph and warm radiators; hover card with a 6-hour sparkline; one fixed side panel for the house (heat source, recent events) or a room (call, valve, trend, time to setpoint, last 24 hours against the setpoint band, equipment, heat in Btu/h); list view. Thresholds in the `home` view.
- **Plan** (design day): the temperature each room would hold at 0 °F with the chosen water temperatures, for today's house or the renovation; the water temperature strip showing what each room needs against the supply, draggable; each circuit's lowest workable supply beside its control; room panel with design load and its parts, radiator sizes, old-rule comparison, the EDR still needed, What-if moves; radiator schedule; Envelope tab with the 3D heat-loss and sun model. Tunables in `[design.view]`.
- **System**: the schematic with the boiler card and circuits, Devices and Events tabs, device detail with faults and recent events. **History**: burner cycles over a configured window, Grafana only when set up. **Settings**: data sources, OAuth, Grafana URL, model export.
- **Faults with no room** (boiler fault codes; in Live mode a stale outdoor sensor, collector or gateway offline, a meter with no reading) from `systemFaults()`, with thresholds in the `system` view and a badge on the System rail item.
- **FloorPlan** (`dist/views/floorplan.js`) draws the plan for Home and Plan with text never under 11 px.
- **Removed**: the Overview page, the House page and its layers, the Rooms page, page subtitles, hints, footnotes and the "Grafana not connected" cards. Their content moved as listed in the design's "What gets cut".
- **Tests**: `test-ui-home.mjs`, `test-ui-plan.mjs`, `test-ui-views.mjs` and `test-model.mjs` (the room and emitter model as functions, moved from the old House page tests) on a shared harness, `scripts/ui-harness.mjs`.

## House page: rooms from the drawings, emitters and the design-day check
- **Rooms from the architect's drawings.** Outlines come from A1 (as built) and A2 rev 3 (renovation) and live in `analytics/config/rooms_plan.toml`, one set per phase. Today: the laundry (Warmboard), the first-floor bath (mortar bed), the rear room, the dining room with the kitchen, the living room, and upstairs the front, left and right bedrooms, the second-floor bath and the unheated sunroom. After the renovation: the entry and TV room in the former sunroom; the primary bedroom, walk-in closet and primary bath on Warmboard; the second-floor bath on Warmboard; the left and right bedrooms keep their radiators. Zones renamed to match: Laundry, First-floor bath, Rear room, Front, Left and Right bedroom.
- **Plan view** (new default): both floors side by side, street at the bottom, cut from the 3D models 3.5 ft above each floor. Today's plan borrows the interior walls the renovation keeps and adds the ones it removes from A1. Rooms are filled by heat call, radiators turn red when their valve opens, and radiant floors are hatched. 3D stays one click away.
- **Emitters layer**: a design-day check for today or the renovation at the supply temperatures you set, per room (covered, tight, short, no heat, needs sizes). It gives the lowest supply that heats every room on each circuit and the room that sets it. A radiator table compares each radiator's output with the old straight-line rule. Radiators can be moved between rooms after the renovation as a what-if; zones the renovation removes leave spare radiators.
- **Radiator inputs**: type, then columns or tubes, height and sections for cast iron (EDR from the I=B=R section tables), EDR directly, watts at ΔT50, Btu/h per foot, or any rated point. The exponent, paint and cover can be set too. Radiant floors take cover R-value, heated share and surface limit. Saved on the emitter asset with `PATCH /api/assets/{id}`.
- **Room loads** add air leakage and second-floor ceilings to the walls and windows an outline touches, with assumptions per phase. The design check never uses the simulated learner.
- **Removed**: drawing room outlines in the app (outlines now come from the drawings) and `rooms[].meta.plan` in `system.json`.
- **Notes**: `docs/rooms-design-notes.md` records the screens studied (tado, ecobee, Uponor, ViCare, Home Assistant, UniFi Design Center, Niagara, Heat Engineer, Heatpunk) and the rating method with its sources.
- **Tests**: rooms sit inside their floor's walls without overlapping; every zone heats a room; the page reads every library setting; ratings at their rating points; the power law against the old rule; radiant output and its inverse; the lowest supply really meets the load; renovation moves; radiator inputs and placement; radiator sizes persisted in TimescaleDB.

## House page: live rooms
- **Rooms layer, now the House page's first view:** the 3D model cut away above the first or second floor, each room's outline coloured by its heat call (heating, calling while the valve is unproven, satisfied, no reading), radiators where they hang that turn hot when the valve is proven open, radiant floors as a loop, and each room's temperature and setpoint on its label. Live values refresh with the 30-second poll.
- **Right now card:** rooms calling, valves open, outdoor temperature and each manifold meter's heat and water temperatures. **Rooms card:** per room, heat in against heat loss at today's outdoor temperature.
- **Design day card:** rooms ranked by design heat loss, with the mean water temperature each needs; the hottest sets the lowest supply temperature that keeps every room warm. Bars say whether each room's heat loss is learned, still learning or modelled.
- **Per-room heat loss** comes from the learner where it has a room, otherwise from the walls, windows and doors the room's outline touches, with the envelope's U-values and the what-if assumptions. **Heat in** shares each manifold meter among the rooms with proven valves, by emitter output once the learner knows every open room's emitters.
- **Room inspector:** live readings, the demand numbers, the walls and windows the room takes, and **Edit layout**: drag the outline on the floor (Shift adds an L), click to place radiators, save through `PATCH /api/rooms/{id}` and `PATCH /api/assets/{id}` (admin token on the NAS; validate-only outside Live mode).
- **Layout data:** `rooms[].meta.plan` and the emitter asset's `meta.plan` in `system.json`, in the opening schedule's feet. The shipped layout is provisional, inferred from the window positions, and needs checking against the house.
- **House snapshot:** floors with cut heights, opening positions on their wall, and the outer walls in one-foot strips per floor tagged with their element and boundary (the front wall behind the unheated sunroom loses heat into it). The rooms snapshot carries each emitter's exponent. three.js subset adds `Plane` and `BoxGeometry` (590 KB).
- **Tests:** strips add up to the wall elements per boundary; the meter split adds back to the meter; design water temperature satisfies the emitter law; whole-floor outlines take at least 95% of the walls and windows and no strip counts twice; windows go to the rooms behind them; layout editing and saving; a layout PATCH persisted in TimescaleDB.

## House page and analytics snapshots
- **House page** in the app: the 3D model coloured by heat loss per square foot or by January sun, the basement below grade through a cut in the ground, neighbours as ghosted volumes, sun paths for the solstices and equinox, a compass that follows the camera, and view presets. Clicking a surface opens the inspector (area, U, UA, share, and solar for windows); clicking a group in the breakdown highlights it in 3D.
- **What-if card:** every unknown, including basement insulation, with the resulting total beside each option; Today and After renovation switch phases.
- **Sun by facade** with the shading losses, and **learned rooms** with intervals and what each needs before publishing. Simulated rooms show only in Simulation mode, labelled; Live mode says nothing has been learned yet.
- **Data backend:** `niagara_analytics/snapshot.py` builds versioned snapshots (house, envelope, solar, rooms); `python -m niagara_analytics snapshot` writes them to files or to the new `analytics_snapshot` table (migration 004); `GET /api/analytics_snapshots[/{kind}]` serves them from the local server and the hosted worker, in the OpenAPI contract and validated against real responses. The snapshots carry the heavy geometry and solar results; the browser still works out each room's held temperature and load from them.
- **Fixed:** two envelope components shared a name when a wall faced both outdoors and the sunroom; names now carry the boundary, and components carry their side.
- **Tests:** snapshot agreement with the geometry module (every case, every element lookup, dependencies), mesh-to-element mapping, solar ordering, the API with bundled and database snapshots, a TimescaleDB round trip, worker routes, and the House page in every data mode.

## Basement in the house model
- The export stops at grade, so the basement is added under the brick shell and counted inside the heated envelope: ISO 13370's heated-basement method below grade (steady state), and an ordinary wall for the 3 ft strip above grade.
- New unknowns, each a named option in `house_model.toml`: `basement_insulation` (none, 2″ closed-cell spray foam, or foam plus Rockwool in a 2×4 wall), `foundation_wall` (8″ block, 8″ poured concrete, 12″ brick) and `basement_depth_ft` (3 ft from the model's stair, or 4.75 ft for 7 ft of headroom). Soil conductivity and ISO's surface resistances are settings.
- Basement windows now count in the envelope and in the house's solar total.
- `compare()` and `components()` take any unknown as an option, so a new unknown needs only config.
- As built the basement is 403 of 936 Btu/h·°F (base case); 2″ of foam takes the house to 695 (−26%), and Rockwool on top to 675.

## House model: orientation, envelope and solar gain
- **Orientation verified:** the front faces 91° (east), from Cuyahoga County's 2023 and 2017 building footprints and the assessor's sketch; the 138° compass reading was 47° off. The model's right side (+x) faces north.
- **`analytics/house_model/`:** the current and renovated 3D models (GLB and JSON schedules) and `surroundings.json`, neighbouring buildings from the county's 2023 footprints, relative to this house.
- **`analytics/config/house_model.toml`:** orientation, site (two decimals), layer R-values, unknowns as named options (wood-wall cavity, windows), sunroom assumptions, shading settings and the window-to-zone map, which is still empty. Validated on load; a test fails on any setting nothing reads.
- **`niagara_analytics/geometry.py`:**
  - Wall U-values by the ASHRAE parallel-path method, and the unheated sunroom by the ISO 13789 adjustment factor.
  - Solar gain per window from pvlib (sun position, irradiance on each facade, incidence-angle response), with shading by the house and its neighbours ray-cast on the 3D model with trimesh.
  - Per-zone and whole-house solar signals, labelled by hour start for the learner.
- **CLI:** `openings`, `envelope` and `solar` commands.
- **Findings** (`docs/house-model.md`, generated by `analytics/eval/house_model_report.py`): the renovation as modelled cuts wall UA by 13% but leaves walls, windows, doors and sunroom together almost unchanged (533 → 530 Btu/h·°F), because the sunroom's glass joins the heated envelope and the uninsulated brick stays. In January 2026, self-shading and the neighbours removed 22% of the solar gain that orientation and weather alone predict.
- **Tests:** `tests/test_geometry.py` checks the schedules against the 3D model (window rectangles on the model's glass, brick areas within 3%, the sunroom plan against the siding), the envelope arithmetic, shading physics and the solar signal round trip through the CSV source.
- **Fixed:** the previous commit had corrupted this file into 107,000 lines by inserting its new section between every character. It is restored here.

## Analytics, third revision: realistic evaluation, two-node learner, pluggable data
- **Realistic test house** (`analytics/tests/fixtures/realistic_house.*`):
  - 5-minute steps, air and structure nodes, heat flow between rooms, emitter lag, true emitter exponents that differ from the config
  - thermostat rounding and bias, valve delay, sleepers, occupancy and cooking, unreported events, hot-water draws, weather-service error
  - it emits system.json signal ids, and every effect can be switched off
- **Learner:**
  - The one-node model was replaced after it failed against that house (37% median heat-loss error).
  - The new model has two nodes per room, exact discretisation, and a Kalman filter from dynamax for the hidden structure temperature.
  - Outlying hours are dropped, intervals are widened for autocorrelated errors, and the constant gain has a tight prior.
  - The hour-of-day gain profile is removed; solar gain is an input computed from geometry.
- **Data interface:** the house comes from system.json, and `[sensors]` profiles decide the inputs. Sources: in-memory, CSV export or TimescaleDB, which `tests/test_timescale_source.py` checks against the in-memory path on a real TimescaleDB.
- **Missing data and owner events** mask hours instead of inventing values.
- **Walk-forward backtest** with persistence and LightGBM baselines, **Optuna tuning**, and a CLI (`python -m niagara_analytics backtest|tune|export`).
- **Evaluation** (`analytics/eval/run_eval.py`, `identification.py`, `report.py` → `docs/analytics-evaluation.md`): core runs, a sensor ablation, the smallest sensor set, and identification nights. The main finding: on a shared meter, per-room numbers need identification nights.
- **Config guards:** a test fails on any config key nothing reads, and on bare numbers in the package. The drift detector is standardised per room and off by default. The default Anthropic model is `claude-haiku-5-5` (schema guarantees hold on 5.5 and earlier). `$schema` and `title` are dropped from schemas sent to providers, and a live AI test is opt-in.
- Removed: the hand-built synthetic fixture and its experiments, superseded by the realistic house.

## TimescaleDB end-to-end run and migration 003
Both original migrations ran cleanly against TimescaleDB 2.32.3 on PostgreSQL 16, with Mosquitto and `server.py` live. A 60-day synthetic load (2.3M rows, 55 signals) exposed one problem: the `latest_observation` view sorted every row of every signal.
- `003_timeseries.sql` rewrites the view as a per-signal `LATERAL ... LIMIT 1`. Unfiltered reads fell from 1,698 ms to 1.4 ms, and the lookup `server.py` runs before every insert fell from 21 ms to 0.4 ms. Results are identical to the old definition on the 60-day data.
- It adds the `obs_hourly` continuous aggregate (mean, min, max, boolean duty, sample count per signal-hour; good and estimated rows only), refreshed every 15 minutes.
- It enables compression on chunks older than 7 days, segmented by signal and source. Late inserts and `ON CONFLICT DO NOTHING` still work on compressed chunks.
- `server.py` now runs every `NNN_*.sql` migration in order, then backfills the rollup outside a transaction.
- `local/tests/test_timeseries_db.py` covers these against a real server and skips when `NIAGARA_TEST_PG` is unset.

## Analytics: machine-learning learner, hosted-AI contract, configuration
- `analytics/` is now a package, `niagara_analytics`:
  - **Bayesian grey-box learner** (NumPyro model; SciPy trust-region Newton with JAX gradients and Hessians; Laplace posterior).
  - **Memory:** a 60-night replay horizon refitted jointly, plus a Gaussian anchor for older nights.
  - **Learned gains:** an hour-of-day gain profile per room, with a Gaussian-process prior.
  - **Identification nights,** chosen by expected information gain, with a single-zone-hours gate and a stopping rule.
  - **Drift detection** with river's Page-Hinkley test.
  - **Hosted-AI layer:** Anthropic, OpenAI or xAI, with JSON schemas, validation, and exclusion masks built from owner events.
- Every tunable is in `analytics/config/learning.toml`, validated by pydantic. A test fails on any bare number in the package.
- Tests: config, the AI route with mock transports for all three providers (Claude's own answers to the fixture prompts pass the same contract), and learner acceptance on the synthetic house.
- `analytics/eval/learning_experiments.py` (E1–E7) produced the evidence in `docs/analytics-build-plan.md`. The earlier hand-written least-squares, UKF and change-point scripts are removed.
- TimescaleDB policy intervals moved from migration 003 to `local/config/storage.json`, applied on start by `local/storage_policies.py`, and covered by `test_timeseries_db.py`.

## Shared contract testing
- `tests/contract-vectors.json` holds 67 vectors in five groups: pagination, ranges and range results, mutations and dry runs, referential integrity, and burner cycles.
- Python runs them in `local/tests/test_contract_vectors.py` and the Worker in `scripts/test-contract.mjs`.
- The vectors exposed these inconsistencies, now fixed:
  - The Worker accepted `per_page=5.0` and `per_page=0x10`. Python accepted `per_page=1_0` and non-ASCII digits. Both now require ASCII digits.
  - The Worker parsed `0x10` as 16 in numeric ranges, and Python accepted `1_000`. Both now use one decimal grammar.
  - The Worker reported `kind[gt]` as an unknown parameter, while Python reported an invalid range. Both now return `invalid_range`.
  - Timestamps were `…00Z` in Python and `…00.000Z` in the Worker. Both now use millisecond precision, including the Python JSON encoder and mutation timestamps.
  - Python cycle inference trusted the input row order. Both engines now sort by time first.
- The Worker's cycle inference is now a pure `inferCycles(rows, profile)` function shared by the API and the tests.

## Composable frontend
- Every signal declares `metadata.role`, and the frontend locates signals by asset or zone plus role. No signal ID appears in `app.js`, and the composition suite enforces this.
- Manifold branch wiring is traced from connection records, with ports placed by direction rather than by naming convention. An incomplete branch is labelled "Not wired".
- Controller ports on the control layer are also taken from connection records.
- Simulation, recorded and live data live in separate stores:
  - Simulated values are keyed by role and don't depend on API ordering. Before this fix, the underfloor circuit showed the boiler's values.
  - Recorded values cover only the Viessmann signals that were actually polled.
  - Leaving live mode drops live events and cycles.
- Editing a connection in simulation or recorded mode uses `simulate=true` and changes only the local view. It used to write to the real configuration.
- Bug fix: the Edit/New connection dialog crashed because it called an undefined `button()` helper.
- Resource lists follow cursors, and telemetry is batched at 20 signals per request. Both behaviours already existed and are now tested.
- Grafana remains the chart engine; the client still draws no charts.

## API response validation
- `scripts/validate-responses.py` boots the Worker on SQLite, makes one mocked Viessmann poll, captures 19 real responses and validates each against `dist/openapi.json`.

## UniFi OS interaction patterns (palette unchanged)
- Top bar with a site switcher, an active app tab and a quiet centred wordmark.
- Icon-only rail with tooltips.
- Filter facets shown as "Label (n)", with zero counts muted.
- Flat 8px surfaces with hairline tables, a selected-row tint and pagination footers ("1-38 of 38 Devices").
- Segmented icon tabs in the drawer.
- A floating vertical toolbar for map zoom.
- 16px modals with a scrim and a slide-up animation.
- A 2px focus ring.
- Slashed, tabular numerals, and "-" for empty values.
- The CSS is one marked layer at the end of `dist/style.css`.

## Not done here
- Production TimescaleDB and the physical device integrations still need end-to-end testing.
- Connections whose two ports belong to the same asset are rejected.
