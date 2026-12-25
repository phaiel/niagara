"""Walk-forward backtest. It runs the same way on synthetic data, a CSV export or the live database.

Each local day is first forecast, open loop from its first hour with its measured inputs, by the learner
as it stood the night before; only then does the learner see that day. So every scored day is out of
sample. Two baselines are scored on the same days: persistence (temperatures stay where they started)
and a black-box gradient-boosted model (LightGBM) trained on all earlier days. Where true parameters are
known (the synthetic house), the learned values are scored against them too.
"""

from __future__ import annotations
import datetime as dt
import numpy as np
from scipy.stats import norm
from .config import Config, HOURS_PER_DAY
from .house import House, groups, signals_needed
from .learning import Learner, LearningError
from .drift import DriftMonitor
from . import windows

PERCENT = 100.0


def _features(T, opened, T_water, T_out, solar, hour):
    """Per room-hour features for the black-box baseline. T may be measured or forecast temperatures."""
    n, h = T.shape
    hour = np.broadcast_to(hour, (n, h))
    T_out = np.broadcast_to(T_out, (n, h))
    cols = [
        T,
        opened,
        np.clip(T_water - T, 0, None) * opened,
        T_out,
        T - T_out,
        solar,
        np.sin(2 * np.pi * hour / HOURS_PER_DAY),
        np.cos(2 * np.pi * hour / HOURS_PER_DAY),
        np.broadcast_to(np.arange(n)[:, None], (n, h)),
    ]
    return np.stack([np.asarray(c, float) for c in cols], axis=-1)


class BlackBox:
    """LightGBM one-step model of the temperature change, run recursively for a forecast."""

    def __init__(self, cfg: Config):
        self.e, self.X, self.y, self.model = cfg.evaluation, [], [], None

    def add(self, w, observed):
        X = _features(w.T, w.open, w.T_water, w.T_out, w.solar, w.hour)
        self.X.append(X[observed])
        self.y.append((w.T_next - w.T)[observed])

    def fit(self):
        import lightgbm as lgb

        X, y = np.concatenate(self.X), np.concatenate(self.y)
        self.model = lgb.train(
            dict(
                objective="regression",
                learning_rate=self.e.lightgbm_learning_rate,
                num_leaves=self.e.lightgbm_leaves,
                verbose=-1,
                seed=0,
                num_threads=self.e.lightgbm_threads,
            ),
            lgb.Dataset(X, y, categorical_feature=[X.shape[1] - 1]),
            self.e.lightgbm_rounds,
        )

    def predict(self, w, steps):
        T = w.T[:, :1].copy()
        out = []
        for k in range(steps):
            X = _features(
                T,
                w.open[:, k : k + 1],
                w.T_water[:, k : k + 1],
                w.T_out[k : k + 1],
                w.solar[:, k : k + 1],
                w.hour[k : k + 1],
            )
            T = T + self.model.predict(X.reshape(-1, X.shape[-1])).reshape(T.shape)
            out.append(T[:, 0])
        return np.stack(out, axis=1)


def _rmse(pred, actual, ok):
    err = np.where(ok, pred - actual, np.nan)
    return np.sqrt(np.nanmean(err**2, axis=1))


def backtest(
    cfg: Config, source, house: House, first_local_day: dt.date, days: int, events=None, truth=None, on_day=None
):
    """Returns per-group forecast scores, the learner summaries, and (with truth) parameter errors."""
    starts = windows.day_starts(cfg, first_local_day, days + 1)
    H = cfg.evaluation.forecast_hours
    result = {}
    for g in groups(house, cfg):
        need = signals_needed(house, g, cfg)
        ids = sorted({x for v in need.values() for x in v if x})
        frame = source.hourly(ids, starts[0], starts[-1] + dt.timedelta(hours=1))
        lr, mon, bb = Learner(cfg, g.emitter_types, g.room_ids), DriftMonitor(cfg, len(g.rooms)), BlackBox(cfg)
        scores = {"model": [], "persistence": [], "lightgbm": []}
        flags, rejected, reports = [], [], []
        for d in range(days):
            w, rep, observed = windows.build(house, g, frame, cfg, starts[d], events)
            reports.append(rep)
            if d >= cfg.evaluation.warmup_nights and observed.any():
                ok = observed[:, :H]
                actual = w.T_next[:, :H]
                scores["model"].append(_rmse(lr.predict(w, H), actual, ok))
                scores["persistence"].append(_rmse(np.repeat(w.T[:, :1], H, axis=1), actual, ok))
                bb.fit()
                scores["lightgbm"].append(_rmse(bb.predict(w, H), actual, ok))
            flagged = mon.observe(lr.prediction_error(w)) if lr.nights else []
            if flagged:
                lr.widen(flagged)
                flags.append((d, [g.room_ids[i] for i in flagged]))
            try:
                lr.update(w)
            except LearningError as e:
                rejected.append((d, str(e)))
            bb.add(w, observed)
            if on_day:
                on_day(g.id, d, lr)
        out = dict(
            rooms=g.room_ids,
            forecast_rmse_f={k: np.nanmean(np.stack(v), axis=0).tolist() if v else None for k, v in scores.items()},
            summary=lr.summary(),
            drift_flags=flags,
            rejected_updates=rejected,
            hours_used=dict(
                room=sum(r["room_hours_used"] for r in reports),
                meter=sum(r["meter_hours_used"] for r in reports),
                excluded_by_events=sum(r["room_hours_excluded_by_events"] for r in reports),
            ),
            solar_input=all(r["solar_input"] for r in reports),
        )
        if truth:
            out["truth_errors"] = score_parameters(cfg, lr, truth)
        result[g.id] = out
    return result


def score_parameters(cfg: Config, lr: Learner, truth: dict):
    """Errors against known truth: UA, emitter output at the reference difference, constant gain; interval coverage."""
    s = lr.summary()
    z = norm.ppf(0.5 + cfg.training.interval_level / 2)
    sd = np.sqrt(np.diag(np.asarray(lr.cov)))
    out = {}
    for i, r in enumerate(lr.room_ids):
        t = truth[r]
        dT = cfg.physics.reference_delta_t_f[t["emitter_type"]]
        n = float(lr.exponent[i])
        k_idx = lr.lay.block("K").start + i
        ref_true = t["emitter_k"] * dT ** t["emitter_exponent"]
        ref = s["mean"]["K"][r] * dT**n
        ref_lo, ref_hi = ref * np.exp(-z * sd[k_idx]), ref * np.exp(z * sd[k_idx])
        out[r] = dict(
            UA_pct=(s["mean"]["UA"][r] / t["UA"] - 1) * PERCENT,
            UA_inside=bool(s["lo"]["UA"][r] <= t["UA"] <= s["hi"]["UA"][r]),
            emitter_output_pct=(ref / ref_true - 1) * PERCENT,
            emitter_output_inside=bool(ref_lo <= ref_true <= ref_hi),
            G_btuh=s["mean"]["G"][r],
            G_true_btuh=t["G"],
            published=bool(s["ua_published"][r]),
        )
    return out
