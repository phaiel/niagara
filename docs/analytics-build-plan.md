# Niagara analytics: machine-learning design, evaluation and build plan

22 December 2026. This replaces the first version of this plan, which fitted rooms with hand-written least squares. The learning is now Bayesian machine learning on established libraries. It keeps a memory between nights, and its training regime is a set of named parameters. Hosted AI handles the language work through a fixed JSON contract. Every number below comes from `analytics/eval/learning_experiments.py` (results in `analytics/eval/results/`) or from the test suites. Every tunable lives in `analytics/config/learning.toml` or `local/config/storage.json`.

## What learns what

| Job | Library | How it is used |
|---|---|---|
| Per-room heat loss, capacity, emitter constant and solar aperture | NumPyro 0.23 (JAX) | The room physics is written as a probabilistic program, and the parameters are learned as a posterior distribution, not as point values |
| Fitting each night | SciPy 1.18 trust-region Newton-CG, with exact gradients and Hessians from JAX | Finds the posterior mode; the Laplace approximation there gives the uncertainty |
| People, cooking and appliances | Gaussian-process prior inside the NumPyro model | Each room learns a smooth heat-gain profile by hour of day, so those gains stop distorting heat loss and solar gain |
| Which identification night to run | Expected information gain (Bayesian D-optimal design), with Jacobians from JAX | Scores each candidate night by how much it should shrink the uncertainty |
| Noticing that a room changed | river 0.27, Page-Hinkley test | Watches each room's nightly prediction error and flags a sustained shift |
| Whole-house weather baseline | piecewise-regression 1.5 (Muggeo's breakpoint method) | Balance point and slope, each with a confidence interval |
| Hosted AI | Official `anthropic` and `openai` SDKs (the `openai` SDK also reaches Grok) | Owner notes become training events; results become a plain-language brief |
| Contracts and configuration | jsonschema, pydantic | AI replies are validated against a schema; the config is typed, and unknown keys are rejected |

Not used:
- **Torch-based libraries** (Pyro, NeuroMANCER, Chronos). Torch on PyPI pulls several gigabytes of CUDA libraries, and the JAX libraries above cover the same ground.
- **Local foundation models and Hugging Face.** Dropped at your request; AI runs through a provider's API.
- **eemeter.** It fails on current pandas and numpy.
- **pySIP**, a building grey-box library. It isn't on PyPI; the PyPI package of that name is unrelated.

## Memory

The learner's state persists from night to night. It has three parts.

**A replay horizon.** The last `replay_nights` nights (default 60) are refitted jointly every night. This is moving-horizon estimation. Each refit took 0.13 s for 60 nights of three rooms with gain profiles (86 parameters), after a 2.3 s first compile.

**An anchor.** Nights older than the horizon are folded one at a time into a Gaussian posterior. The anchor is the prior for the joint refit; in estimation terms, it is the arrival cost. `forgetting_per_night` widens the anchor each time a night is folded in.

**Counters.** Nights learned, and single-zone hours per room.

The horizon exists because a Gaussian summary of nights when rooms heated together throws away information that a joint refit keeps. On eight simulated houses where two rooms always heated together for 14 nights before two identification nights each, the error on those rooms after night 18 was:

| Memory | Median error | Worst | Seeds whose linked parameters all fell inside their 90% interval |
|---|---|---|---|
| Fold every night into the Gaussian (no replay) | 2.8% | 13.7% | 1 of 8 |
| Replay 14 nights | 1.8% | 9.3% | 2 of 8 |
| Joint refit of all nights (replay ≥ 18) | 1.1% | 1.7% | 6 of 8 |

In production the state is saved after every night as one row per manifold, holding the anchor, the dates of the nights in the horizon, and the counters. Each night it rebuilds its windows from `obs_hourly`. `Learner.state()` and `Learner.from_state()` round-trip exactly, and a test checks this.

## The training regime is configuration

| Parameter | Default | What it controls | Evidence |
|---|---|---|---|
| `training.replay_nights` | 60 | Nights refitted jointly | Table above |
| `gains.enabled`, `gains.gp_*` | on; GP sd 1.5, lengthscale 2 h | Learned hour-of-day gain profile per room | E5 |
| `training.room_hours` | `all` | `quiet` fits room equations on 00:00–06:00 only | E5 |
| `training.min_single_zone_hours` | 6 | A room isn't published, and keeps getting identification nights, until it has heated alone this long | E7 |
| `excitation.window_start_hour`, `window_hours` | 01:00, 3 h | When an identification night forces valves | E4, E7 |
| `excitation.stop_when_best_eig_below_nats` | 0.5 | Stop proposing nights once the best adds less than this | E4 |
| `excitation.max_nights_per_week` | 2 | Upper limit on disruption | Not tested |
| `training.min_nights_before_publish`, `publish_max_relative_width` | 7 nights, 20% | When a room's heat loss is shown as a number, not "learning" | E1 |
| `training.holdout_nights_per_week` | 1 | Nights scored but not trained on | Not tested |
| `drift.*` | Page-Hinkley: 7-night warm-up, 0.02 °F/h tolerance, 0.5 °F/h threshold; widen ×25 | Detects a room that changed and lets it re-learn | E6 |
| `training.forgetting_per_night` | 0 | Ageing of evidence older than the horizon | E6 |
| Owner events with `exclude_from_training` | from the AI layer | Removes parties, open windows and similar from training | `tests/test_ai.py` |

Noise levels aren't fixed: room-sensor and meter noise are learned with the room parameters. After 30 nights on the synthetic house, the sensor noise was learned as 0.21 °F, which is right for one-step prediction with 0.15 °F noise at each end of the step. The meter noise was learned as 2.7%, against a true 3%.

## Evidence

All runs use the synthetic manifold in `analytics/tests/fixtures/synthetic_house.toml`: three radiator rooms on one meter with known parameters, an outdoor-reset supply temperature, thermostats with a night setback, 0.15 °F sensor noise and 3% meter noise.

**E1. Learning curve, rooms heating independently.** The worst error on heat loss and emitter constants was 3.1% after 1 night, 1.5% after 3 and 0.4% after 7, when every room was published. After 30 nights it was 0.7%, identical to a single fit on all 30 nights. Solar aperture is harder: the north-facing room's was still 17% off after 30 nights, which is the case geometry priors are for.

**E2. Calibration.** Across 8 weather and noise realisations of 14 nights each, 91.7% of the 90% intervals contained the true value.

**E5. Unmeasured evening gains in one room (1,200 BTU/h on a random daily scale).**

| Model | Heat loss after 30 nights | Solar aperture after 30 nights |
|---|---|---|
| No gain model | −2.1% | −45% |
| Learned gain profile | −0.3% | −7.1% |
| Quiet hours only | −0.3% | not learnable (no daytime data) |

The learned profile put 626 BTU/h in the evening hours, against a true average of 784, and about 33 BTU/h at other hours. The rooms without gains learned about 11 BTU/h.

**E7. Rooms that always heat together, 8 realisations, scored after night 18.**

| Identification nights per linked room | Median error | Worst | Published while outside its 90% interval |
|---|---|---|---|
| 0 | 15% | 48% | 0 of 8, because the single-zone gate held them back |
| 1 (3 hours alone) | 2.0% | 2.6% | 0 of 8 |
| 2 (6 hours alone) | 1.1% | 1.7% | 2 of 8, with errors of 1.7% or less |

**E4. Choosing the nights.** On the first night, expected information gain rated the two linked rooms' single-room nights at 2.91 and 2.80 nats. Every other design scored 0.52 or less. After one night the linked error was 0.6%. The single-zone gate served both linked rooms twice, and the stopping rule ended the run after four nights, when the best remaining night was worth 0.21 nats.

**E6. A room that changes.** Room 1's heat loss dropped 15% on night 20, as new windows might cause:
- **Memory alone:** still 9.3% off on night 40.
- **Forgetting:** no effect inside the 60-night horizon, as designed, because it only ages nights older than the horizon.
- **Drift monitor:** flagged the room on night 22. The error was 1.8% by night 25 and 0.0% by night 40, with the truth back inside the interval from night 30.

Across 40 unchanged nights the monitor raised no false alarms.

**E3. Geometry-like priors** (each parameter off by up to ±40%, 20 draws, 30 nights of linked calls). The median error on linked rooms was 3.2%, the 90th percentile 8.8% and the worst 12.7%. With the generic wide prior in the same realisation, the 30 nights separated the rooms to within 1.1%. Priors help when the data can't separate rooms and cost a little when it can, so their width needs validating on a synthetic house built from the real geometry (build step 7).

## Where hosted AI fits

The AI never fits or changes a parameter. It has two jobs:
- **`owner_events`** turns the owner's notes into training events: kind, rooms, start, end, and whether to exclude them from training. Parties, open windows and fires are excluded; an absence becomes a quiet period that improves training. `ai.exclusion_mask` turns the events into the room-by-hour mask the learner uses.
- **`nightly_brief`** turns the night's results into a summary for the dashboard: a status per room, and identification-night instructions the owner applies, since Niagara never changes settings.

The contract is the same for every provider:
1. The JSON schema goes in the prompt and in the provider's structured-output parameter: `output_config.format` for Anthropic, `response_format` with `json_schema` and `strict` for OpenAI and xAI.
2. A reply that was cut off or refused is rejected.
3. The JSON is validated against the schema with jsonschema.
4. Checks a schema can't express come last: room IDs must exist, and times need UTC offsets with each end after its start.

`tests/test_ai.py` checks the route without a key. It builds each provider's request through a mock transport and checks the URL, auth header, model, token limit and schema. It also checks that truncated and malformed replies are rejected. The answers in `tests/fixtures/ai/*_claude.json` are Claude's own replies to the fixture prompts, and they pass the same contract. Two details turned up along the way: Anthropic's SDK 2.x sends the key as a bearer token, and both SDKs are built on `httpx2`. The provider, model, token limit, timeout and retries are configuration. The OpenAI and xAI model names are left empty on purpose, and config validation refuses a selected provider without one.

## Configuration

- `analytics/config/learning.toml`: physics, priors, noise, gains, training regime, excitation, drift, inference and AI. It is validated by pydantic on load; out-of-range values and unknown keys are errors.
- `local/config/storage.json`: rollup refresh and compression schedules. `local/storage_policies.py` applies them on every start and replaces existing policies, so edits take effect.
- `analytics/tests/fixtures/synthetic_house.toml`: test data and acceptance tolerances. These aren't product tunables.
- `tests/test_config.py` parses the package source and fails on any number other than 0, 1, 2, 0.5 and −1, unless it is a named module constant (`HOURS_PER_DAY`, `DAYS_PER_WEEK`).

## Known limits

- **Intervals run a little narrow after identification nights.** In 2 of 8 linked-room cases a published heat loss sat outside its 90% interval, though both errors were 1.7% or less. The next step is to model room temperature as a latent state with a Kalman-filter likelihood, so sensor noise isn't treated as exact input, and to check coverage with simulation-based calibration. The JAX state-space library dynamax is the candidate.
- **Weakly sunlit rooms learn their solar aperture slowly.** It needs the geometry prior.
- **Untested here:** real data, eight zones on two manifolds, Open-Meteo access from the NAS, and a live AI call (deliberately).

## Database (done)

- **Migration 003:**
  - `latest_observation` rewritten as a per-signal `LATERAL ... LIMIT 1`: 1,698 ms to 1.4 ms unfiltered, and 21 ms to 0.4 ms for the lookup before every insert.
  - An `obs_hourly` continuous aggregate.
  - Compression: 431 MB of chunks became 13 MB.
- **Storage policies:** now configured in `storage.json` and applied on start.
- **TimescaleDB telemetry:** the stock image runs a `policy_telemetry` job. For a home system, set `timescaledb.telemetry_level=off` in the compose file.

## Build order

1. **Reproducible deployment.** Pin the TimescaleDB image, turn telemetry off, back up nightly with one restore rehearsal, and add CI that runs the Python tests, contract vectors, `test_timeseries_db.py` and the analytics suite.
2. **Windows from the database.** A SQL view builds each manifold's hourly windows from `obs_hourly` and `state_event`:
   - mean water temperature from the manifold's supply and return
   - valve-proven open hours
   - masks from data quality and owner events

   Done when contract vectors cover gaps, restarts and partial days.
3. **Weather and solar inputs.** Open-Meteo history and forecast, and pvlib irradiance on each room's glazing, using room metadata (glazing azimuth and area) until geometry exists.
4. **Whole-house baseline** with piecewise-regression, written nightly.
5. **Nightly learner service.** A compose service, `analytics`. For each manifold it:
   - loads the state
   - builds the night's window
   - checks drift
   - updates the learner
   - proposes the next identification night
   - saves the new state and `model_fit` rows

   The synthetic-house suite runs in CI.
6. **AI layer.** An owner-notes box that produces events, and the nightly brief. Pick a provider and model and put the key in `.env`.
7. **Geometry priors** from the 3D model, with prior widths validated on a synthetic house built from that geometry.
8. **Simulation and calibration** (OpenStudio and EnergyPlus).
9. **Interface:** learning state, per-room heat loss with intervals, and identification-night proposals.

## Still open

- The 3D model's format, which decides step 7's importer.
- The NAS's processor. JAX, NumPyro, river and the SDKs all have ARM wheels; EnergyPlus may need another machine.
- Whether thermostats report calling on a fixed period or only on change.
- Which AI provider and model to use.
