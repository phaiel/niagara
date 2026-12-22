# Building Niagara's analytics: evaluation and infrastructure-first plan

22 December 2026. The scripts behind every number here are in `analytics/eval/`, and the database checks are in `local/tests/test_timeseries_db.py`.

## What was tested

This was the first run of the local stack against a real TimescaleDB: version 2.32.3 built from source on PostgreSQL 16.16, with Mosquitto and the collector (`server.py`). Both original migrations applied cleanly. Without credentials, Viessmann reported that OAuth was required, as expected. Readings published over MQTT reached `/api/signal_states`, and the 30-second derived loop computed boiler ΔT and BTU/h from them. I then loaded 60 days of synthetic history and timed the queries the app and the analytics will run. The history held 2.3 million rows across 55 signals, at roughly the cadence the real sources report.

Each analytics library was installed under Python 3.13 and given the Niagara job it would be chosen for, rather than its own examples. Four things could not be tested here:
- the Open-Meteo API, which this sandbox's network blocks
- an EnergyPlus binary, which has no PyPI package and whose GitHub release downloads are blocked here
- your 3D model, whose format is still unknown
- the NAS itself

## The database: one fix, now in the repo

| Query | Where it runs | Before | After |
|---|---|---|---|
| Latest value of every signal | `state()` and the dashboard | 1,698 ms | 1.4 ms |
| Latest value of one signal | `server.py`, before every insert | 21 ms | 0.4 ms |
| Latest values of a 5-signal batch | `/api/signal_states` | not measured | 0.5 ms |
| 60 days of hourly features per room | analytics | 835 ms from raw rows | 35 ms from `obs_hourly` |

The `latest_observation` view used `DISTINCT ON`, which sorts every row of every signal. Its cost grew with history, and the ingest path paid it on every reading. Migration `003_timeseries.sql` replaces it with one `LATERAL ... LIMIT 1` index probe per signal. On the 60-day data the new view returns exactly the rows the old one did.

The same migration adds `obs_hourly`, a continuous aggregate with the mean, minimum, maximum, boolean duty and sample count for each signal-hour. It also compresses chunks older than 7 days. Compressed chunks shrank 33-fold, from 431 MB to 13 MB. At this rate a year of history needs about 100 MB once compressed, plus about 115 MB for the uncompressed newest two weeks. Synthetic readings may compress differently from real ones, so check the ratio after a month on the NAS. Nothing is deleted, and the undo statements are in the migration. `server.py` now runs every numbered migration in order and then backfills the rollup, which took 1.7 s the first time and 0.04 s on later starts.

`test_timeseries_db.py` creates its own database and checks:
- the new view returns what the old one did, including a newest reading that is invalid and must still win
- compressed history accepts late rows and still rejects duplicates under `ON CONFLICT DO NOTHING`
- the hourly rollup matches the raw rows and leaves out invalid ones
- a second run of all migrations changes nothing

It is skipped unless `NIAGARA_TEST_PG` is set.

The rollup's `duty` column is the mean of boolean samples. That equals the fraction of the hour a zone was calling only when the signal is sampled on a fixed period. If the thermostats report only on change, duty has to come from intervals in `state_event` instead, which is step 2 of the build order.

The compose file pulls `timescale/timescaledb:latest-pg16`. That image is the Timescale License build, and compression and continuous aggregates need it; an Apache-only build has neither. Pin the image to the tested version before deploying.

## The per-room estimator: a nightly batch fit

The open question from the data document is whether metered manifold heat plus room temperatures can recover each room's parameters when several rooms share one meter. The parameters are heat loss (`UA`), heat capacity (`C`), emitter constant (`K`) and solar aperture (`A`). I built a synthetic manifold of three rooms with known values and simulated 45 days hourly. The simulation includes thermostat hysteresis with a night setback, outdoor-reset supply temperature, 0.15°F sensor noise and 3% meter noise. I then fitted it two ways: a batch least-squares fit over the whole window (scipy), and an unscented Kalman filter updated every hour (filterpy).

| Case | Batch fit | Hourly filter |
|---|---|---|
| A. Rooms call independently | `UA` and `K` within 0.4%; under 1% after 3 days | Within 10% after 13 hours; final error under 1% |
| B. Rooms 2 and 3 always call together | Room 1 exact; `UA2` +28%, `UA3` −39% | `UA2` −35%, `UA3` +47% |
| C. As B, with 3D-model priors off by up to ±40% (20 draws) | Median error 6.3%, 90th percentile 13.5%, worst 17.8% | Median 8.3%, 90th percentile 14.7%, worst 23.6% |
| D. Unmeasured evening gains in room 1, all hours fitted | `UA1` −1.8%, solar aperture `A1` −35.6% | not run |
| D, room equations fitted on midnight to 6 am only | `UA1` +0.2% | not run |

The batch fit is the estimator to build. The filter matched it when rooms call independently and did worse when they don't. A batch fit of three rooms over 45 days took 30 ms, so a full season for all eight zones remains a trivial nightly job, and any published number can be reproduced from stored data by rerunning the fit. The data document described this step as a filter; it now says nightly batch fit.

Priors are required for rooms that share calls. In case B the data alone cannot divide the heat between two rooms that always heat together, and more data of the same pattern doesn't help. Priors as rough as ±40% brought the median error down to about 6%. Priors contain the confounding; the identification nights proposed in the data document are what remove it, by giving each zone hours of calling alone.

`UA` should be fitted on night hours. When all hours were used, unmeasured evening gains barely moved `UA` but were absorbed into the solar aperture, which came out a third too low. Restricting the room equations to midnight to 6 am put `UA` within 0.2%. The solar aperture then needs its own fit on sunny daytime hours with `UA` held fixed, and that fit is where the 3D shading earns its place.

## Libraries for each job

| Job | Candidate (version, licence) | Result here | Decision |
|---|---|---|---|
| Storage | TimescaleDB 2.32.3 (Timescale License) | Migrations, rollup, compression and integration tests pass | Keep; pin the image |
| Ingest | Mosquitto; paho-mqtt 2.2.0 (EPL-2.0 or BSD-3) | Publish-to-API worked end to end | Keep |
| Weather | Open-Meteo through openmeteo-requests 1.7.6 (MIT) | Blocked from this sandbox | Use; confirm from the NAS |
| Sun position and facade irradiance | pvlib 0.16.2 (BSD-3) | Clear 15 January, vertical facades: south 1,539 BTU/ft²·day on bare ground and 1,753 with snow; north 135 and 349 | Use |
| Shading from geometry | trimesh 5.2.6 (MIT), Embree ray engine | Window under a 0.9 m eave: fully sunlit at noon on 15 January, fully shaded at 1 pm on 21 June | Use |
| IFC import | ifcopenshell 0.9.0.post1 (LGPL-3.0) | Built a wall and read back its 13.5 m² face | Use if the model is IFC |
| gbXML import and simulation input | OpenStudio SDK 3.11.0 (BSD-3) | gbXML round trip gave 6 spaces and 8 exterior walls with azimuths; wrote a 239-object EnergyPlus input | Use |
| Simulation engine | EnergyPlus | Not installable here; the OpenStudio wheel doesn't include it | Install NREL's release on whichever machine simulates |
| Ladybug Tools | honeybee-energy 1.128.16, ladybug-core 0.45.8 (AGPL-3.0) | Installed, not needed | Skip; OpenStudio covers the same path under BSD |
| Weather-normalized baseline | eemeter 4.1.1 (Apache-2.0), last released February 2025 | Fails on pandas 3 and numpy 2.5. With both pinned back it found the 62°F balance point, but added a cooling term that isn't in the data, took 21.8 s, and flags any baseline under 329 days | Keep only as a one-off reference |
| Change-point model (3-parameter heating, ASHRAE Guideline 14) | numpy, written in-house | Balance point 61.9°F (true 62), slope 0.552 (0.55), base 0.818 (0.8), CV(RMSE) 10.9%, 9 ms | Use |
| Per-room estimator | scipy 1.18.1 `least_squares` | See the table above | Use |
| Hourly filter | filterpy 2.0.0 (MIT) | See the table above | Not needed |
| Bayesian fitting | numpyro 0.23, PyMC 6.5 | Not exercised | Revisit only if the fit's intervals prove unreliable |
| Data validation | pandera 0.37.1 (MIT) | Rejected a 170°F room reading | Use where SQL results enter the fitting code |
| Scheduling | APScheduler 3.11.4 (MIT) | Installed, not needed | A nightly loop in its own compose service is enough |

Every package marked "use" publishes aarch64 or pure-Python wheels, so the NAS's processor doesn't constrain the Python side. EnergyPlus is the one to check: if NREL ships no Linux ARM build of the current release, run simulations on another machine and store only their results.

Open-Meteo's free API is for non-commercial use, up to 10,000 calls a day, and its data is licensed CC BY 4.0, which requires a link to open-meteo.com wherever the data is shown ([terms](https://open-meteo.com/en/terms), [licence](https://open-meteo.com/en/licence)). A one-time backfill and a daily fetch stay far under that limit. Not every source behind the historical archive supplies snow depth ([historical API](https://open-meteo.com/en/docs/historical-weather-api)), so check that field for the site before relying on it for ground reflectance.

## Where the code goes

- `analytics/` becomes a Python package of pure functions that take query results and return fitted records. It never writes configuration, which keeps the app's read-only rule.
- A new compose service, `analytics`, runs the package nightly and writes to a `model_fit` table. Each row is a projection with provenance: the data window, the number of single-zone hours used, and an interval per parameter, in the style of `interval_summary`.
- The API serves those rows read-only. The browser never fits anything.
- The synthetic manifold becomes the package's acceptance suite, playing the role `tests/contract-vectors.json` plays for the API.

## Build order

Steps 1 to 3 are infrastructure, and the analytics after them are only as trustworthy as those steps. Each step ends with the check that says it is done.

**0. Database performance.** Done: migration 003 and its integration tests, commit `88de940`.

**1. Reproducible deployment.**
- Pin the TimescaleDB image to the tested version, and record the version in the README.
- Back up nightly with `pg_dump -Fc` to a separate NAS volume. Rehearse one restore into a scratch database, wrapping `pg_restore` in `timescaledb_pre_restore()` and `timescaledb_post_restore()`.
- Add a CI job that runs the Python tests, the contract vectors and `test_timeseries_db.py`, using the TimescaleDB image as a service container.

Done when a fresh clone passes CI, and a restored backup serves the same `/api/signal_states` response as its source.

**2. Data quality and zone intervals.**
- A calibration offset per signal in `signal.meta`, applied when the analytics read a value, never by rewriting stored rows.
- Sanity ranges checked with pandera as rows enter the analytics; a reading out of range becomes a gap.
- A SQL view of zone call intervals built from `state_event`: start, stop, completeness, and which other zones on the same manifold were calling. Single-zone windows per manifold come from that view.

Done when contract vectors cover interval extraction across data gaps and restarts, as they already do for burner cycles.

**3. Weather source.**
- Site latitude and longitude in server configuration, out of the browser.
- An Open-Meteo source in the collector, storing hourly temperature, wind, direct and diffuse radiation, cloud cover and snow depth as observations on `weather.om.*` signals.
- A one-time archive backfill covering the history already stored, then a daily fetch of the previous day.
- The attribution link on every view that shows the data.

Done when `obs_hourly` holds a weather row for every hour that has boiler data, and the Open-Meteo temperature tracks the outdoor reset sensor with a steady offset.

**4. Whole-house models.** The change-point baseline, measured efficiency and design-day load from the data document, written to `model_fit` nightly. Done when the in-house balance point and slope match eemeter's within 1% on the same daily data (eemeter run once in a pinned environment), and the dashboard's gas figure is weather-adjusted.

**5. The synthetic house as acceptance suite.** Promote `analytics/eval/test_manifold_split.py` into tests, with tolerances taken from this evaluation:
- rooms calling independently: `UA` and `K` within 2% after 7 days
- shared calls with ±40% priors: 90th-percentile error under 15% across 20 prior draws
- unmeasured evening gains: overnight-only `UA` within 1%

Then add the confounders the data document lists: heat flow between adjacent rooms, a night with a window open, and a room sensor drifting by 1°F. Done when the suite runs in CI in under a minute.

**6. Per-room nightly fit.** Run the batch estimator on real data. Single-zone windows anchor it, shared-call periods refine it with priors, `UA` comes from night hours, and the solar aperture from sunny hours with `UA` held. Until step 7 exists, priors come from hand-entered room metadata: floor area, exterior walls by azimuth, and window area. Each room's record carries its intervals and the count of single-zone hours behind them, and a room stays provisional until its `UA` interval is narrower than a set width. The same job proposes identification nights for zones that have never called alone. Done when, for every room, next-week temperature predictions beat a persistence forecast, with that comparison published as a metric.

**7. Geometry pipeline.** The importer depends on the model's format:
- IFC goes through ifcopenshell.
- gbXML goes through OpenStudio's reverse translator.
- A mesh (OBJ, glTF, STL) loads into trimesh directly, with room boundaries assigned by hand.

From any of them: map model spaces to Niagara room IDs, derive exterior surfaces with area, azimuth and tilt, and compute a year of hourly sunlit fractions per window with trimesh and pvlib. Store the results as configuration, and replace step 6's hand-entered priors with them. Done when the synthetic house is regenerated from the real geometry and step 5's tolerances still hold.

**8. Simulation and calibration.** Generate the EnergyPlus input through OpenStudio from the same geometry, and calibrate it to measured data against ASHRAE Guideline 14's hourly limits: CV(RMSE) at most 30% and NMBE within ±10%. This runs wherever EnergyPlus is installed.

**9. Interface.** The learning-state view, per-room heat loss with its intervals, the 3D heat-loss view, and identification-night proposals. It comes last because steps 4 to 8 decide what can honestly be shown.

## Still open

- **The 3D model's format.** It picks step 7's importer. IFC and gbXML carry rooms and constructions; a SketchUp or mesh export carries only surfaces.
- **The NAS's processor.** The Python side runs on either architecture; EnergyPlus may need another machine.
- **How thermostats report calling.** Fixed-period samples make `obs_hourly.duty` usable as is; on-change reports need step 2's intervals.
- **Open-Meteo from the NAS.** Run `analytics/eval/test_libraries.py` there. Its Open-Meteo check failed here only because of this sandbox's network.
