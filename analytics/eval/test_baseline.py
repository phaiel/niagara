"""Whole-house weather baseline with piecewise-regression (Muggeo breakpoint method): balance point and slope with confidence intervals.
Synthetic daily gas: balance point 62 °F, 0.55 m³ per °F-day below it, 0.8 m³/day base."""

import warnings

warnings.filterwarnings("ignore")
import time, numpy as np, pandas as pd, piecewise_regression as pr

idx = pd.date_range("2025-10-01", "2026-03-31", freq="D")
rng = np.random.default_rng(1)
temp = 40 + 25 * np.cos((idx.day_of_year.to_numpy() - 20) / 365 * 2 * np.pi) + rng.normal(0, 4, len(idx))
gas = np.clip(62 - temp, 0, None) * 0.55 + 0.8 + np.random.default_rng(2).normal(0, 0.6, len(idx))
t = time.time()
fit = pr.Fit(temp, gas, n_breakpoints=1)
r = fit.get_results()
e = r["estimates"]
print("converged", r["converged"], f"{(time.time() - t) * 1000:.0f} ms")
for k in ("breakpoint1", "alpha1", "alpha2", "const"):
    print(k, round(e[k]["estimate"], 3), [round(v, 3) for v in e[k]["confidence_interval"]])
