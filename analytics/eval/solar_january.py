"""What shading and orientation do to solar gain, on January 2026's measured weather (Open-Meteo archive).

python -m eval.solar_january          # writes eval/results/solar_january.json
"""

from __future__ import annotations
import json
import pathlib
import pandas as pd
from niagara_analytics import geometry as G

HERE = pathlib.Path(__file__).resolve().parent
DATA = HERE / "data" / "open_meteo_2026-01.txt"
OUT = HERE / "results" / "solar_january.json"


def read_compact(path=DATA) -> pd.DataFrame:
    lines = [l for l in path.read_text().splitlines() if l and not l.startswith("#")]
    head = dict(kv.split("=") for kv in lines[0].split())
    rows = []
    for r in lines[1].split(";"):
        if r.startswith("-") and r.count(",") == 0:
            rows.append((0.0, 0.0, 0.0, int(r[1:]) / 10))
        else:
            g, n, d, t = r.split(",")
            rows.append((float(g), float(n), float(d), int(t) / 10))
    idx = pd.date_range(head["start"], periods=int(head["n"]), freq="h", tz="UTC")
    return pd.DataFrame(rows, index=idx, columns=["ghi", "dni", "dhi", "t_c"])


def by_side(cfg, per_window, phase):
    b = G.building(cfg, phase)
    side = {o.name: o.side for o in b.openings}
    heated = {o.name for o in b.openings if o.boundary in (G.OUTDOORS, G.BASEMENT)}
    cols = [c for c in per_window if c in heated]
    kwh = per_window[cols].sum() / G.BTUH_PER_W / 1000  # BTU/h summed over hours → kWh
    return {s: round(float(kwh[[c for c in cols if side[c] == s]].sum()), 1) for s in G.SIDES}, round(
        float(kwh.sum()), 1
    )


def main():
    weather = read_compact()
    out = {
        "weather": "Open-Meteo archive, Jan 2026, 41.47 N 81.82 W",
        "unit": "kWh of solar heat into the heated house in January",
    }
    for phase in ("current", "renovated"):
        cfg = G.load()
        full = G.solar_gains(cfg, weather, phase)
        table = G.shading_table(cfg, phase)
        self_only = G.solar_gains(G.load(shading={"include_surroundings": False}), weather, phase)
        open_sky = G.solar_gains(cfg, weather, phase, table=G.unshaded(table))
        rows = {}
        for label, frame in (
            ("no shading", open_sky),
            ("house shades itself", self_only),
            ("house and neighbours", full),
        ):
            sides, total = by_side(cfg, frame, phase)
            rows[label] = dict(by_side=sides, total=total)
        # The 138° compass reading, without neighbours (they are fixed on the ground, not to the house).
        wrong = G.load(site={"front_azimuth_deg": 138.0}, shading={"include_surroundings": False})
        sides, total = by_side(wrong, G.solar_gains(wrong, weather, phase), phase)
        rows["house shades itself, front at 138°"] = dict(by_side=sides, total=total)
        solid = G.opaque_gains(cfg, weather, phase, table=table)
        rows["walls and roof"] = {k: round(float(v), 1) for k, v in (solid.sum() / G.BTUH_PER_W / 1000).items()}
        peak = G.house_solar(cfg, full, phase, opaque=G.delayed(cfg, solid, phase))
        rows["peak hour BTU/h"] = round(float(peak.max()))
        rows["mean daytime BTU/h"] = round(float(peak[weather.ghi > 0].mean()))
        out[phase] = rows
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
