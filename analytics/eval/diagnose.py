"""Which simplification hurts most? Turn realistic effects off one at a time, and try learner settings."""

import sys, json, pathlib, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import warnings

warnings.filterwarnings("ignore")
import numpy as np
from niagara_analytics import config
from eval import realistic


def summarize(res):
    ua = [abs(e["UA_pct"]) for g in res.values() for e in g["truth_errors"].values()]
    out = [abs(e["emitter_output_pct"]) for g in res.values() for e in g["truth_errors"].values()]
    fc = {g: {k: round(float(np.mean(v)), 2) for k, v in r["forecast_rmse_f"].items() if v} for g, r in res.items()}
    flags = sum(len(r["drift_flags"]) for r in res.values())
    return dict(
        UA_median=round(float(np.median(ua)), 1),
        UA_worst=round(float(np.max(ua)), 1),
        out_median=round(float(np.median(out)), 1),
        forecast=fc,
        flags=flags,
    )


ALL = list(realistic.RH.spec()["mismatch"])
cases = {"default": ({}, {})}
cases["drift off"] = ({"drift": {"enabled": False}}, {})
cases["drift off, all hours"] = ({"drift": {"enabled": False}, "training": {"room_hours": "all"}}, {})
cases["drift off, all effects off"] = ({"drift": {"enabled": False}}, {k: False for k in ALL})
for k in [
    "two_node",
    "coupling",
    "emitter_lag",
    "exponent",
    "quantization",
    "sensor_bias",
    "sleepers",
    "occupancy",
    "events",
    "valve_delay",
]:
    cases[f"drift off, only {k} off"] = ({"drift": {"enabled": False}}, {k: False})
names = sys.argv[1:] or list(cases)
for name in names:
    over, mm = cases[name]
    t = time.time()
    res = realistic.run(config.load(**over), seed=101, days=30, mismatch=mm)
    print(json.dumps({"case": name, **summarize(res), "s": round(time.time() - t)}), flush=True)
