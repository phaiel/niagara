import sys, datetime as dt, json

sys.path.insert(0, "/home/claude/nh-src/niagara-hydronics/analytics")
import warnings

warnings.filterwarnings("ignore")
from niagara_analytics import config, evaluate, house as HS, windows, learning as L
from tests.fixtures import realistic_house as RH

mode, per_room = sys.argv[1], int(sys.argv[2])
cfg = config.load()
house = HS.load(cfg)
groups = HS.groups(house, cfg)
s = RH.spec()
s["seed"] = 101
if mode == "ideal":
    s["mismatch"] = {k: k == "two_node" for k in s["mismatch"]}
# identification nights from night 6: each room alone once per round, radiator and floor rooms on the same nights
rad = [r.id for r in groups[0].rooms]
uf = [r.id for r in groups[1].rooms]
exc = {}
for k in range(per_room * len(rad)):
    exc[6 + k] = [rad[k % len(rad)], uf[k % len(uf)]]
nights = 6 + per_room * len(rad) + 4
e = cfg.excitation
frame_for, _, _ = RH.simulate(
    nights + 1, s, dict(cfg.physics.manifold_emitter_type), exc, (e.window_start_hour, e.window_hours)
)
frame, truth = frame_for(dict(cfg.physics.emitter_exponent))
starts = windows.day_starts(cfg, dt.date.fromisoformat(s["start_local_date"]), nights + 1)
out = {"mode": mode, "per_room": per_room, "nights": nights}
for g in groups:
    lr = L.Learner(cfg, g.emitter_types, g.room_ids)
    for d in range(nights):
        lr.update(windows.build(house, g, frame, cfg, starts[d])[0])
    sc = evaluate.score_parameters(cfg, lr, truth)
    out[g.id] = {
        r: [round(v["UA_pct"], 1), v["UA_inside"], round(v["emitter_output_pct"], 1), v["published"]]
        for r, v in sc.items()
    }
    out[g.id + "_szh"] = {k: int(v) for k, v in lr.summary()["single_zone_hours"].items()}
print(json.dumps(out))
