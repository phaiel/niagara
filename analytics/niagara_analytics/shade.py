"""How much of the sun and sky reaches each outside window and wall of the app's houses, for packages/physics/results/shade.json.

The 3D model, the porch, the eaves and the neighbors' buildings are ray-cast by geometry.shading_table. This matches the
result to the openings and walls the app knows, by side, height and place, and averages it onto a coarser grid of sun positions."""
from __future__ import annotations
import json
import pathlib
import numpy as np
from . import geometry as GEO

REPO = pathlib.Path(__file__).resolve().parents[2]
TARGET = REPO / "packages/physics/results/shade.json"
PHASE = {"today": "current", "planned": "renovated"}
CLADDING = {"brick": "masonry", "siding": "wood", "new_siding": "wood"}
MERGED = 2                      # grid cells averaged along each axis: 5° of altitude by 10° of azimuth
SECOND_FLOOR_M = 3.7            # openings whose sill is above this are on the second floor
NEAREST_FT = 0.6                # how far apart the two descriptions may put the same opening
SAME_SIZE_FT = 0.3              # and how much their widths and heights may differ
OUTSIDE = ("outdoors", "sunroom_outdoors")


def _middle_ft(o) -> float:
    """Where an opening's middle is along its wall, in the app's feet: x for front and back walls, depth for the others."""
    x, _, z = np.array(o.origin) + np.array(o.along) * o.width_m / 2
    return (x if o.side in ("front", "back") else -z) / GEO.M_PER_FT


def _match(openings, side: str, level: int, wanted: dict) -> str:
    near = [o for o in openings
            if o.side == side and o.boundary in OUTSIDE and (o.origin[1] > SECOND_FLOOR_M) == (level > 1)]
    found = min(near, key=lambda o: abs(_middle_ft(o) - wanted["at"]))
    gap = abs(_middle_ft(found) - wanted["at"])
    if gap > NEAREST_FT:
        raise ValueError(f"{wanted['name']}: nothing on the {side} at {wanted['at']} ft; the nearest is {found.name}, {gap:.1f} ft off")
    for size, metres in (("width", found.width_m), ("height", found.height_m)):
        if abs(metres / GEO.M_PER_FT - wanted[size]) > SAME_SIZE_FT:
            raise ValueError(f"{wanted['name']}: {size} is {wanted[size]} ft in the house and {metres / GEO.M_PER_FT:.1f} ft in the 3D model")
    return found.name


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
                    out[f"{key}.{o['id']}"] = _match(openings, side, level, o)
                except ValueError:
                    if o["kind"] == "window":
                        raise
            # The porch's own walls are not among the model's faces; they stand in the light their openings do.
            porch = level == 1 and CLADDING[wall["construction"]] == "wood" and wall["openings"]
            out[key] = out[f"{key}.{wall['openings'][0]['id']}"] if porch else f"{CLADDING[wall['construction']]}:{side}"
    return out


def _described(house: dict) -> dict[str, list]:
    """What was said about each surface when its shade was worked out. The app's tests compare it with what is said now."""
    out = {}
    for area in house["areas"]:
        for wall in area["walls"]:
            key = f"{area['id']}.{wall['id']}"
            out[key] = [wall["side"], wall["line"], *wall["span"], wall["height"]]
            for o in wall["openings"]:
                out[f"{key}.{o['id']}"] = [wall["side"], wall["line"], o["at"], o["width"], o["height"]]
    return out


def rebuild() -> pathlib.Path:
    cfg, result = GEO.load(), {}
    for house in GEO.app_houses():
        phase = PHASE[house["id"]]
        table = GEO.shading_table(cfg, phase)
        surfaces = _surfaces(house, [o for o in GEO.building(cfg, phase).openings if o.kind != "passage"])
        names = sorted(set(surfaces.values()))
        described = _described(house)
        result[house["id"]] = {"faces": house["site"]["frontAzimuth"],
                               "surfaces": {k: {"shade": names.index(v), "of": described[k]} for k, v in surfaces.items()},
                               "shades": [_coarse(table, n) for n in names]}
    TARGET.write_text(json.dumps(result, separators=(",", ":")) + "\n")
    return TARGET
