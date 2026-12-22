# Niagara analytics: design, evidence and build plan

22 December 2026, third revision. The numbers come from `analytics-evaluation.md`, which `analytics/eval/report.py` generates from the run results, so they can't drift from the runs.

## What changed, and why

The previous revision scored the learner against a simulator that used the learner's own equations, so its accuracy figures were best cases. This revision tests against a simulated copy of the house that is deliberately different. It runs in 5-minute steps, gives each room an air node and a structure node, and adds the following effects, any of which can be switched off to measure what it costs:
- heat flow between neighbouring rooms
- radiator and floor lag, and true emitter exponents that differ from the config
- 0.5 °F thermostat rounding and bias, and valve delay
- sleepers, daytime occupancy and cooking, and parties and open windows the owner doesn't always report
- hot-water draws on the boiler, and a weather service with slowly varying error

Against that house the previous one-node model failed. Its median heat-loss error was 37%, and its radiator-manifold forecasts were worse than assuming the temperature stays the same. Switching effects off one at a time showed the missing structure node was the biggest cause.

The learner is now the two-node grey-box model of the building-identification literature. A Kalman filter from the dynamax library tracks the structure temperature, and the dynamics are discretised exactly. Three changes made it work on the realistic house:
- Over-reading hours are dropped as unreported events.
- Posterior uncertainty is widened for autocorrelated errors.
- The constant internal gain has a tight prior, because with a loose one it absorbed daytime cooking and pushed heat loss 18–26% high.

The realistic house also showed the most important requirement. Left to the thermostats, no room ever heated alone: all eight had zero single-zone hours, so the shared meters could not divide heat between rooms. Per-room numbers need identification nights, in which each room heats alone for a few hours.

Data now enters through one interface, so the real system is a configuration change, not a code change.

## Status

| Part | State | Evidence |
|---|---|---|
| Migration 003 and storage policies | Built, tested | TimescaleDB integration tests; the policies come from `local/config/storage.json` |
| House from system.json, sensor profiles | Built, tested | `tests/test_pipeline.py` |
| Data sources: in-memory, CSV export, TimescaleDB | Built, tested | `tests/test_timescale_source.py` writes simulated days into a real TimescaleDB, with booleans as 5-minute samples. The learner windows built from `obs_hourly` match those built from memory |
| Window building, with missing data and owner events | Built, tested | `tests/test_pipeline.py` |
| Two-node learner with memory | Built, tested on the realistic house | Results below; `tests/test_learning.py` |
| Walk-forward backtest with persistence and LightGBM baselines | Built, run on synthetic data | `analytics-evaluation.md` |
| Tuning (Optuna, objective = backtest forecast error) | Built, not yet run to completion | Needs your data |
| Drift detection | Built, off by default, tested on a 30% change | A weekly false-alarm rate on the realistic house led to the current standardised design, which hasn't yet been checked for false alarms |
| Identification nights | Effect measured on the realistic house; the chooser (expected information gain) is built for the two-node model | The fixed plans in `analytics/eval/identification.py` were evaluated; the chooser itself wasn't re-run |
| Hosted AI | Contract and request building tested for three providers | A live test (`tests/test_ai_live.py`) runs only with a key |
| Nightly service, `model_fit` table, learner state in the database | Not built | |
| House model: orientation, envelope, solar gain with shading | Built, tested; per-zone solar waits on the window-to-zone map | `docs/house-model.md`; `tests/test_geometry.py` checks the schedules against the 3D model |
| App: House page and analytics snapshots | Built, tested | `analytics_snapshot` table and `/api/analytics_snapshots`; the page reads snapshots only (README, House page) |
| App: live rooms on the House page | Built, tested | Plan view of both floors from the drawings, heat call and valves per room, heat in against heat loss. Room outlines from A1/A2; radiator positions are still provisional |
| App: emitters and the design-day check | Built, tested | Radiator ratings (EDR, ΔT50, per foot, rated point) and radiant floors; coverage per room at chosen supply temperatures for today and the renovation; radiator moves as a what-if. Needs the radiator sizes |
| Open-Meteo collector; geometry priors; simulation; interface | Not built | |

## Results on the realistic house

**With identification nights.** Each room heated alone for a 3-hour window on two nights, starting on night 6 of 22 (one run):
- **Six radiator rooms:** heat loss within ±13%, and five of the six within 6.4%.
- **Floor rooms:** heat loss within 5.3%.
- **Emitter output:** at a reference temperature difference, within ±5% in every room.

With one night per room, the radiator rooms were within ±12% and the floor rooms within 12%.

**Without identification nights.** The full sensor set ran for 28 days on two runs:
- **Radiator rooms:** heat loss within ±13%.
- **Floor rooms:** one run within 3%; in the other, the large Warmboard area was 41% low and was published anyway.

These numbers look better than they deserve. With zero single-zone hours the split between rooms rests on the priors, so the publish gate held most rooms back.

**Forecasts:** the learner's 24-hour open-loop forecasts averaged about 1.0 °F on the radiator manifold and 0.4–0.5 °F on the floor manifold, against about 2.0 °F for persistence. The black-box LightGBM baseline forecast better, at about 0.4 °F and 0.2 °F. That agrees with a 2026 PNNL benchmark in which decoupled black-box models out-forecast physics-constrained ones. The physics model stays because only it yields per-room heat loss and emitter output; if forecasts matter, for example for pre-heating, take them from LightGBM.

**Intervals and publishing aren't trustworthy yet:**
- In the 28-day runs, only 6 of 16 heat-loss intervals contained the true value.
- In the ideal case (only the effects the learner models switched on), bed2 settled 57% high with a narrow interval and passed the publish gate, even after two identification nights.

Until a publish check that doesn't depend on the interval exists, treat every published value as provisional.

**Valve delay shortens the solo time.** With realistic valve delay, the 3-hour window gave the radiator rooms only 4–5 of the 6 single-zone hours the gate needs. `excitation.window_hours = 4` is the obvious next setting to try; it hasn't been tested.

## Minimum sensors

The sensors don't remove the need for identification nights: those are part of the minimum whatever the hardware. The ablation below ran without them, so read the rows for how each change compares with the full set, not for absolute accuracy. Each row changes one input from the full set, on one 24-day run; the last rows combine every reduction.

| Input | Requirement | Median heat-loss error | Worst room |
|---|---|---|---|
| Full set | | 5.0% | 10.6% |
| Room temperature per zone | Required, no substitute | | |
| Heating call per zone, instead of valve end switches | Required: one of the two | 7.6% | 19.8% |
| No heat measurement at all | Some heat measurement is required | 37% | 112% |
| Boiler modulation instead of manifold flow meters | Enough | 3.2% | 18.1% |
| One heat meter at the boiler instead of two at the manifolds | Enough | 4.3% | 22.3% |
| Manifold supply probe only, no return probe | Enough | 5.8% | 18.3% |
| Boiler supply only, no manifold probes | Enough | 4.4% | 19.5% |
| Weather service instead of an outdoor sensor | Enough | 6.5% | 8.3% |
| **Smallest set** (thermostats, boiler supply and modulation, weather service), run 101 | Works | 12.6% | 24.8% |
| **Smallest set**, run 102 | Works | 13.3% | 22.6% |

So the minimum is three things:
- thermostats reporting room temperature and calling state
- the boiler's own supply temperature and modulation, which the Viessmann API already provides
- a weather service

Everything else is optional: valve end switches, flow meters, manifold probes and the outdoor sensor. Each one mainly improves the worst room. Together they roughly halve the typical error, from about 13% to about 5%. Two cautions:
- **Modulation:** it measures boiler input, so efficiency and hot-water use blur it. The simulation included both and it still worked, but the real boiler's efficiency curve is the assumption to check.
- **Single runs:** each single-change row comes from one run, so differences of a few points between rows are within run-to-run noise.

## Plugging in the real system

No code changes. In order:

1. **Describe the hardware.** Set `[sensors]` in `analytics/config/learning.toml` to what is installed: `valve_state` (`end_switch` or `call`), `heat` (`manifold_meter`, `boiler_meter`, `boiler_modulation` or `none`), `water_temperature` and `outdoor`. If a configured input has no signal, `house.signals_needed` names the missing signal.
2. **Run the backtest on recorded history:**
   - `python -m niagara_analytics backtest --source timescale:"host=… dbname=niagara" --start 2026-12-01 --days 45`
   - or export first with `export … --to history.csv` and use `--source csv:history.csv`.

   Read three things:
   - the learner's forecast error against persistence and LightGBM
   - the hours used and the hours masked by missing data or events
   - any rejected updates
3. **Tune on the first part of the history and check on the rest.** Run `tune … --start <first day> --days 28 --write config/tuned.toml`, then `backtest … --overrides config/tuned.toml` on the following weeks. Optuna searches the ranges in `[tuning] space`.
4. **Decide on drift detection.** Turn it on only if `backtest --set drift.enabled=true` shows few flags on weeks where nothing changed.

## Configuration

Every tunable lives in `analytics/config/learning.toml` and is validated on load. Two tests guard it:
- **No dead keys:** every key must be read somewhere in the package.
- **No bare numbers:** the package source may hold no number other than 0, 1, 2, 0.5 and −1, unless it is a named constant.

The simulated house's parameters and the test tolerances live in `analytics/tests/fixtures/realistic_house.toml`.

The defaults that matter most, and why:
- **`training.replay_nights = 14`.** Each refit costs about 0.4 s per night of horizon on two cores, so the horizon is a cost-accuracy trade-off to tune on real data.
- **`training.room_hours = "all"`.** The Kalman filter needs the daytime readings to track the structure temperature. Training on quiet hours only gave worse heat loss and forecasts.
- **`gains.constant_log_sd = 0.3`.** The tight gain prior described above.
- **`training.outlier_sigma = 4`, `training.autocorrelation_inflation = true`.** The two robustness steps.
- **`drift.enabled = false`.** Off until checked on real data.

## Hosted AI

The AI never fits or changes parameters. It has two jobs: turning owner notes into training events, such as excluding a party or an open window, and writing the nightly summary. The provider is set by `[ai] provider`: Anthropic, OpenAI or xAI.

The contract:
- **Schema:** each task has a JSON schema, sent in the prompt and through the provider's structured-output parameter. The `$schema` and `title` annotations are dropped from what is sent.
- **Rejection:** a reply that was cut off is rejected.
- **Validation:** every reply is checked against the schema, then against known room IDs and sane times.

The default Anthropic model is `claude-haiku-5-5`, because Anthropic guarantees schema-compliant output only on Claude 5.5 and earlier. Claude's own answers to the fixture prompts pass the contract. The OpenAI and xAI model names are deliberately left empty.

## Known limits

- **Intervals and publishing.** Intervals cover random error, not model mismatch. The publish rule passed a wrong value twice: Warmboard at −41% without identification nights, and bed2 at +57% in the ideal case with them. The next step is a publish check that doesn't depend on the interval. One option: stability of the estimate across recent nights. Another: agreement between the room estimates and the meter's whole-manifold heat balance.
- **Floor rooms.** Large floor areas are the least stable estimate. The two-node model lumps the slab and the room structure into one node.
- **Constant gain.** The data can't identify it, so it acts as a fixed assumption of about 100 BTU/h per room.
- **Evidence base.** The sensor ablation is a single run per row. The core results are two runs.
- **Solar.** The learner's evaluation assumed the geometry input with a 20% per-room error, and absorbed it. The input now exists for the whole house (`docs/house-model.md`), but per-zone signals need `[zones]` in `analytics/config/house_model.toml`, and its window and shading assumptions are unverified.

## Build order

1. **Reproducible deployment.** Pin the TimescaleDB image, turn its telemetry off, set up nightly backups with a restore rehearsal, and add CI that runs every test suite.
2. **Weather source.** An Open-Meteo collector writing `weather.api` (the smallest sensor set needs it) and hourly global, direct and diffuse radiation for the solar signal. The site is already in `analytics/config/house_model.toml`.
3. **Backtest on your recorded history** (Plugging in, steps 1–3). This is the first real measure of the model, and it decides `replay_nights` and the priors.
4. **Identification nights.** Run two per room, applied by you through the thermostats; Niagara proposes them and never changes settings. Repeat the backtest afterwards.
5. **Nightly service.** A compose service, `analytics`, that keeps the learner state and `model_fit` rows in TimescaleDB and runs the drift monitor once it is validated, and writes the `rooms` snapshot the House page reads (`python -m niagara_analytics snapshot --kinds rooms --learner-state ... --database ...`).
6. **AI layer.** An owner-notes box and the nightly brief.
7. **Geometry.** Fill in `[zones]` so solar gain reaches each zone (the pipeline is built), then derive per-room priors from the model's walls and windows once rooms are mapped to them.
8. **Publishing check** that doesn't depend on the interval (see Known limits), before any heat-loss number is shown without a "provisional" label.
9. **Simulation and calibration, then the interface.**
