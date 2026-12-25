"""Build the analytics snapshots the app ships with, into ../dist/analytics/.

    python -m eval.build_app_snapshots              # house, envelope, solar (January 2026 weather)
    python -m eval.build_app_snapshots --rooms      # also the simulated rooms (about two minutes)

house, envelope and solar come from the house model and real weather (source "house_model"). The rooms file
is a simulation: the learner run on the realistic test house with two identification nights per room. The app
shows it only in Simulation mode, and it never goes to the database.
"""

from __future__ import annotations
import argparse
import datetime as dt
import json
import pathlib
import warnings
from niagara_analytics import config, geometry as G, house as HS, learning as L, snapshot as S, windows
from tests.fixtures import realistic_house as RH
from eval.solar_january import read_compact

DIST = pathlib.Path(__file__).resolve().parents[2] / "dist" / "analytics"
SEED = 101
NIGHTS_PER_ROOM = 2
FIRST_IDENTIFICATION_NIGHT = 6
TRAILING_NIGHTS = 4


def simulated_rooms():
    cfg = config.load()
    house = HS.load(cfg)
    groups = HS.groups(house, cfg)
    spec = RH.spec()
    spec["seed"] = SEED
    rad, uf = (g.room_ids for g in groups)
    plan = {
        FIRST_IDENTIFICATION_NIGHT + k: [rad[k % len(rad)], uf[k % len(uf)]] for k in range(NIGHTS_PER_ROOM * len(rad))
    }
    nights = FIRST_IDENTIFICATION_NIGHT + NIGHTS_PER_ROOM * len(rad) + TRAILING_NIGHTS
    e = cfg.excitation
    frame_for, _, _ = RH.simulate(
        nights + 1, spec, dict(cfg.physics.manifold_emitter_type), plan, (e.window_start_hour, e.window_hours)
    )
    frame, truth = frame_for(dict(cfg.physics.emitter_exponent))
    starts = windows.day_starts(cfg, dt.date.fromisoformat(spec["start_local_date"]), nights + 1)
    learners = []
    for g in groups:
        lr = L.Learner(cfg, g.emitter_types, g.room_ids)
        for d in range(nights):
            lr.update(windows.build(house, g, frame, cfg, starts[d])[0])
        learners.append(lr)
    system = json.loads(config.resolve(cfg, cfg.house.system_json).read_text())
    data = S.rooms_snapshot(cfg, system, learners, truth)
    data["simulation"] = dict(
        seed=SEED,
        identification_nights_per_room=NIGHTS_PER_ROOM,
        nights=nights,
        note="Realistic test house, not your house: true heat loss is known, so it is shown alongside.",
    )
    return S.document("rooms", data, "simulation")


def main():
    warnings.filterwarnings("ignore")
    ap = argparse.ArgumentParser()
    ap.add_argument("--rooms", action="store_true")
    a = ap.parse_args()
    hm = G.load()
    weather = read_compact()[["ghi", "dni", "dhi"]]
    docs = [
        S.document("house", S.house_snapshot(hm), "house_model"),
        S.document("envelope", S.envelope_snapshot(hm), "house_model"),
        S.document("solar", S.solar_snapshot(hm, weather), "house_model"),
    ]
    if a.rooms:
        docs.append(simulated_rooms())
    for p in S.write_files(docs, DIST):
        print(p, p.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
