"""In-house 3-parameter heating change-point (ASHRAE Guideline 14 '3PH'): use = base + beta * max(bp - T, 0)."""
import time, numpy as np, pandas as pd
idx = pd.date_range("2025-10-01", "2026-03-31", freq="D", tz="UTC")
rng = np.random.default_rng(1)
temp = 40 + 25 * np.cos((idx.day_of_year - 20) / 365 * 2 * np.pi) + rng.normal(0, 4, len(idx))
gas = np.clip(62 - temp, 0, None) * 0.55 + 0.8 + np.random.default_rng(2).normal(0, 0.6, len(idx))
t = time.time()
def fit3ph(T, y, grid=np.arange(45, 72, 0.1)):
    best = None
    for bp in grid:
        X = np.c_[np.ones_like(T), np.clip(bp - T, 0, None)]
        coef, res, *_ = np.linalg.lstsq(X, y, rcond=None)
        sse = float(((X @ coef - y) ** 2).sum())
        if best is None or sse < best[0]: best = (sse, bp, *coef)
    sse, bp, base, beta = best
    n, p = len(y), 3
    cvrmse = np.sqrt(sse / (n - p)) / y.mean()
    return dict(balance_point=round(bp, 2), base=round(base, 3), beta=round(beta, 3), cv_rmse=round(cvrmse, 4))
print(fit3ph(np.asarray(temp), np.asarray(gas)), f"{(time.time()-t)*1000:.0f} ms")
