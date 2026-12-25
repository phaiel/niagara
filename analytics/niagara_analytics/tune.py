"""Tuning with Optuna. The objective is the walk-forward forecast error, which exists for real data too,
so the same command tunes on the synthetic house or on an export of the real one."""

from __future__ import annotations
import numpy as np
import optuna
from .config import Config, with_values


def objective_value(results: list[dict]) -> float:
    """Mean model forecast RMSE (°F) over every room of every group of every run."""
    vals = [v for res in results for g in res.values() for v in (g["forecast_rmse_f"]["model"] or [])]
    return float(np.mean(vals)) if vals else float("inf")


def tune(cfg: Config, evaluate_fn, trials: int | None = None):
    """evaluate_fn(cfg) -> list of backtest results. Returns (best 'section.key' values, the study)."""
    t = cfg.tuning

    def objective(trial):
        values = {}
        for key, (low, high) in t.space.items():
            values[key] = (
                trial.suggest_int(key, int(low), int(high))
                if float(low).is_integer() and float(high).is_integer()
                else trial.suggest_float(key, low, high, log=low > 0)
            )
        return objective_value(evaluate_fn(with_values(cfg, values)))

    study = optuna.create_study(direction="minimize", sampler=optuna.samplers.TPESampler(seed=t.seed))
    study.optimize(objective, n_trials=trials or t.trials)
    return study.best_params, study


def overrides_toml(best: dict) -> str:
    """The best values as a TOML overrides file for config.load(overrides_path=...)."""
    sections = {}
    for key, value in best.items():
        section, name = key.split(".", 1)
        sections.setdefault(section, {})[name] = value
    return "\n".join(f"[{s}]\n" + "\n".join(f"{k} = {v!r}" for k, v in kv.items()) + "\n" for s, kv in sections.items())
