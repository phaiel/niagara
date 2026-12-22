# niagara-analytics

Nightly Bayesian learning of per-room heat loss, with memory, identification-night design and drift detection, plus a hosted-AI layer with a fixed JSON contract. Design, evidence and build order: `../docs/analytics-build-plan.md`.

```sh
pip install -e .                       # add "[geometry]" for the pvlib / trimesh / IFC / OpenStudio steps
python -m unittest discover -s tests   # config, AI route, learner acceptance (about 20 s)
python -m eval.learning_experiments    # E1–E7, writes eval/results/*.json
```

- Tunables: `config/learning.toml`, validated on load. The package holds no bare numbers, and `tests/test_config.py` enforces it.
- AI: set `[ai] provider` and that provider's `model`, and put its key in the environment variable named there. Prompts are in `niagara_analytics/prompts/`, and schemas in `niagara_analytics/schemas/`.
- Test fixture: `tests/fixtures/synthetic_house.toml` (known truth and acceptance tolerances).
