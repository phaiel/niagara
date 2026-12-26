# niagara-analytics

The rebuild uses three things from here: `niagara_analytics shade` and `air`, which write `packages/physics/results/`, and the 3D model they read. The learner below belongs to the first app; `packages/twin` replaces it.

Two-node (air and structure) Bayesian grey-box learning of per-room heat loss, with memory, a walk-forward backtest that runs the same on synthetic data, a CSV export or the live TimescaleDB, Optuna tuning, identification-night design, drift detection, and a hosted-AI layer with a fixed JSON contract. Design and status: `../docs/first-app/analytics-build-plan.md`. Results: `../docs/first-app/analytics-evaluation.md` (generated).

```sh
pip install -e ".[database]"                    # add "[geometry]" for the pvlib / trimesh / IFC / OpenStudio steps
python -m unittest discover -s tests            # about 80 s; TimescaleDB tests need NIAGARA_TEST_PG, live AI needs NIAGARA_AI_LIVE=1
python -m niagara_analytics backtest --source timescale:"host=... dbname=niagara" --start 2026-12-01 --days 45
python -m niagara_analytics tune --source csv:history.csv --start 2026-12-01 --days 28 --write config/tuned.toml
python -m eval.run_eval core:101 "sensors:full" ; python eval/report.py   # synthetic evaluation and its report
python -m niagara_analytics envelope            # house model: wall, window, door and sunroom UA, current vs renovated
python -m niagara_analytics solar --weather weather.csv --to solar.csv     # per-zone solar signals (needs [geometry])
python -m eval.solar_january ; python -m eval.house_model_report          # regenerates ../docs/house-model.md
```

- Tunables: `config/learning.toml`, validated on load. `tests/test_config.py` fails on a key nothing reads, and on a bare number in the package.
- Sensors: `[sensors]` says which inputs exist (`valve_state`, `heat`, `water_temperature`, `outdoor`); the house layout comes from `config/first_app_system.json`.
- House model: `config/house_model.toml` (orientation, site, R-values, unknowns as named options, the window-to-zone map) and the exported 3D model in `house_model/<phase>/`. `tests/test_geometry.py` checks the schedules against the model. Ray casting uses Embree through trimesh when the `embreex` wheel exists for the platform, and trimesh's slower built-in intersector otherwise.
- Test house: `tests/fixtures/realistic_house.toml` is deliberately not the learner's model; every `[mismatch]` effect can be switched off.
- AI: set `[ai] provider` and that provider's `model`; the key comes from the environment variable named there.
