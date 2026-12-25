"""Final evaluation on the realistic house: core runs over several seeds and the sensor ablation.
Usage: python -m eval.run_eval JOB [JOB ...]; writes eval/results/<job>.json."""

import sys, json, time, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import warnings

warnings.filterwarnings("ignore")
import numpy as np
from niagara_analytics import config
from eval import realistic

OUT = pathlib.Path(__file__).parent / "results"
OUT.mkdir(exist_ok=True)
DAYS = {"core": 28, "sensors": 24}
SENSOR_PROFILES = {
    "full": {},
    "thermostat call instead of valve end switch": {"sensors": {"valve_state": "call"}},
    "manifold supply only (no return probe)": {"sensors": {"water_temperature": "supply_only"}},
    "boiler supply only (no manifold probes)": {"sensors": {"water_temperature": "boiler_supply"}},
    "one heat meter at the boiler": {"sensors": {"heat": "boiler_meter"}},
    "no flow meters (boiler modulation)": {"sensors": {"heat": "boiler_modulation"}},
    "no heat measurement": {"sensors": {"heat": "none"}},
    "weather service instead of outdoor sensor": {"sensors": {"outdoor": "weather_api"}},
}
MINIMAL = {
    "sensors": {
        "valve_state": "call",
        "water_temperature": "boiler_supply",
        "heat": "boiler_modulation",
        "outdoor": "weather_api",
    }
}


def compact(res, seconds):
    out = {"seconds": round(seconds)}
    for g, r in res.items():
        out[g] = dict(
            forecast={k: round(float(np.mean(v)), 3) for k, v in r["forecast_rmse_f"].items() if v},
            rooms={
                room: dict(
                    UA_pct=round(e["UA_pct"], 1),
                    UA_inside=e["UA_inside"],
                    out_pct=round(e["emitter_output_pct"], 1),
                    out_inside=e["emitter_output_inside"],
                    G=round(e["G_btuh"]),
                    G_true=round(e["G_true_btuh"]),
                    published=e["published"],
                )
                for room, e in r["truth_errors"].items()
            },
            drift_flags=r["drift_flags"],
            rejected=len(r["rejected_updates"]),
            hours_used=r["hours_used"],
        )
    return out


def job(name):
    kind, _, arg = name.partition(":")
    t = time.time()
    if kind == "core":
        res = realistic.run(config.load(), seed=int(arg), days=DAYS["core"])
    elif kind == "sensors":
        res = realistic.run(config.load(**SENSOR_PROFILES[arg]), seed=101, days=DAYS["sensors"])
    elif kind == "minimal":
        res = realistic.run(config.load(**MINIMAL), seed=int(arg), days=DAYS["sensors"])
    elif kind == "full":
        res = realistic.run(config.load(), seed=int(arg), days=DAYS["sensors"])
    (OUT / f"{name.replace(':', '_').replace(' ', '_')}.json").write_text(
        json.dumps(compact(res, time.time() - t), indent=1)
    )
    print(name, "done", round(time.time() - t), flush=True)


if __name__ == "__main__":
    for n in sys.argv[1:]:
        job(n)
