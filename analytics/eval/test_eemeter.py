import warnings; warnings.filterwarnings("ignore")
import time, numpy as np, pandas as pd, eemeter
t = time.time()
idx = pd.date_range("2025-10-01", "2026-03-31", freq="D", tz="UTC")
rng = np.random.default_rng(1)
temp = 40 + 25 * np.cos((idx.dayofyear - 20) / 365 * 2 * np.pi) + rng.normal(0, 4, len(idx))   # daily mean °F
gas = np.clip(62 - temp, 0, None) * 0.55 + 0.8 + np.random.default_rng(2).normal(0, 0.6, len(idx))  # truth: balance 62°F, 0.55/°F-day, base 0.8
df = pd.DataFrame({"observed": gas, "temperature": temp}, index=idx)
from eemeter.eemeter import DailyBaselineData, DailyModel
data = DailyBaselineData(df, is_electricity_data=False)
model = DailyModel().fit(data, ignore_disqualification=True)
d = model.to_dict()
print("eemeter", eemeter.__version__ if hasattr(eemeter, "__version__") else "4.1.1", f"{time.time()-t:.1f}s")
for k, v in d["submodels"].items() if "submodels" in d else []:
    print(k, {kk: (round(vv, 3) if isinstance(vv, float) else vv) for kk, vv in v.get("coefficients", v).items()} if isinstance(v, dict) else v)
print({k: d[k] for k in list(d)[:6] if k != "submodels"})
