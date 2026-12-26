"""How much of the sun and sky reaches each outside window and wall of the app's houses, for packages/physics/results/shade.json.

The 3D model, the porch, the eaves and the neighbors' buildings are ray-cast by geometry.shading_table. This matches the
result to the openings and walls the app knows, by side, height and place, and averages it onto a coarser grid of sun positions."""
from __future__ import annotations
import json
import pathlib
import numpy as np
from . import geometry as GEO

REPO = pathlib.Path(__file__).resolve().parents[2]
HOUSES = REPO / "packages/house/generated/houses.json"
TARGET = REPO / "packages/physics/results/shade.json"
PHASE = {"today": "current", "planned": "renovated"}
CLADDING = {"brick": "masonry", "siding": "wood", "new_siding": "wood"}
MERGED = 2                      # grid cells averaged along each axis: 5° of altitude by 10° of azimuth
SECOND_FLOOR_M = 3.7            # openings whose sill is above this are on the second floor
NEAREST_FT = 0.6                # how far apart the two descriptions may put the same opening
OUTSIDE = ("outdoors", "sunroom_outdoors")


def _middle_ft(o) -> float:
    """Where an opening's middle is along its wall, in the app's feet: x for front and back walls, depth for the others."""
    x, _, z = np.array(o.origin) + np.array(o.along) * o.width_m / 2
    return (x if o.side in ("front", "back") else -z) / GEO.M_PER_FT


def _match(openings, side: str, level: int, at: float) -> str:
    near = [(abs(_middle_ft(o) - at), o.name) for o in openings
            if o.side == side and o.boundary in OUTSIDE and (o.origin[1] > SECOND_FLOOR_M) == (level > 1)]
    gap, name = min(near)
    if gap > NEAREST_FT:
        raise ValueError(f"No opening on the {side} at {at} ft, level {level}: the nearest is {name}, {gap:.1f} ft off")
    return name


def _coarse(table, name: str) -> dict:
    grid = table.sunlit[name]
    a, z = (n // MERGED for n in grid.shape)
    share = grid.reshape(a, MERGED, z, MERGED).mean(axis=(1, 3))
    return {"sky": round(float(table.sky[name]), 2), "sunlit": [[int(round(100 * v)) for v in row] for row in share]}


def _surfaces(house: dict, openings) -> dict[str, str]:
    """Each outside opening and wall of a house, and the name its shade goes by in the 3D model."""
    out = {}
    for area in house["areas"]:
        level = (area["outline"] or {}).get("level", 0)
        for wall in area["walls"]:
            if wall["beyond"] != "outdoors":
                continue
            key, side = f"{area['id']}.{wall['id']}", wall["side"]
            for o in wall["openings"]:
                try:
                    out[f"{key}.{o['id']}"] = _match(openings, side, level, o["at"])
                except ValueError:
                    if o["kind"] == "window":
                        raise
            # The porch's own walls are not among the model's faces; they stand in the light their openings do.
            porch = level == 1 and CLADDING[wall["construction"]] == "wood" and wall["openings"]
            out[key] = out[f"{key}.{wall['openings'][0]['id']}"] if porch else f"{CLADDING[wall['construction']]}:{side}"
    return out


def rebuild() -> pathlib.Path:
    cfg, result = GEO.load(), {}
    for exported in json.loads(HOUSES.read_text()):
        house = exported["house"]
        phase = PHASE[house["id"]]
        table = GEO.shading_table(cfg, phase)
        surfaces = _surfaces(house, [o for o in GEO.building(cfg, phase).openings if o.kind != "passage"])
        names = sorted(set(surfaces.values()))
        result[house["id"]] = {"surfaces": {k: names.index(v) for k, v in surfaces.items()},
                               "shades": [_coarse(table, n) for n in names]}
    TARGET.write_text(json.dumps(result, separators=(",", ":")) + "\n")
    return TARGET
