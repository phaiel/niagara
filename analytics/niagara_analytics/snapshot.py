"""Analytics snapshots: versioned JSON documents that the app reads through /api/analytics_snapshots.

Each snapshot is {kind, schema_version, computed_at, source, data}. The analytics compute them; the app only
draws them and looks values up, so no physics runs in the browser.

- house: display geometry from the 3D model per phase (surfaces tagged with the envelope element they
  belong to), openings, the basement's footprint and depths, neighbouring buildings and sun paths.
- envelope: every heat path per phase, with its area, U and UA tabulated over the unknowns it depends on,
  and the effective total by element group for every combination of the unknowns.
- solar: solar heat per window for a weather period, open sky, self-shaded and with neighbours.
- rooms: the learner's per-room results, or a simulation of them, labelled by source.

Sources: "house_model" (computed from config and the exported model), "live" (from recorded telemetry) and
"simulation" (from the realistic test house; the app shows these only in Simulation mode).
"""

from __future__ import annotations
import datetime as dt
import itertools
import json
import pathlib
import numpy as np
import pandas as pd
from . import geometry as G
from . import rooms_plan as RP

SCHEMA_VERSION = 1
KINDS = ("house", "envelope", "solar", "rooms")
CM_PER_M = 100
WH_PER_KWH = 1000
DEG_PER_HOUR = 15  # the sun moves 15° of longitude an hour
HOURS_PER_HALF_DAY = 12
DECIMALS = 3
SOURCES = ("house_model", "live", "simulation")
WALL_PLANE_TOLERANCE_M = 0.05
HORIZONTAL = 0.7  # |normal·up| above this is a floor, ceiling or wall top, not a wall face
GLASS_DEPTH_M = 0.3  # glass and door leaves sit within this of their schedule rectangle
CORNERS = 3  # vertices per triangle, and coordinates per vertex
STRIP_MID_FT = 0.5  # the middle of a one-foot strip
PLANES_PER_FT = 2  # wall planes are snapped to the nearest half foot
GROUPS = {
    "brick_walls": "Brick walls",
    "wood_walls": "Wood walls",
    "windows_doors": "Windows and doors",
    "ceilings": "Ceilings and knee walls",
    "air": "Air leakage",
    "sunroom": "Sunroom",
    "basement": "Basement",
}
SIDE_LABELS = {"front": "Front", "right": "Right", "back": "Back", "left": "Left"}
# Node-name prefix in the GLB → what its faces show as.
DISPLAY_NODES = (
    ("Masonry - Outer brick wythe", "masonry"),
    ("Wood - Siding", "wood"),
    ("Window and door glazing", "glass"),
    ("Exterior door leaves", "door"),
    ("Foundation", "foundation"),
    ("Resolved roof", "roof"),
    ("Fascia and rake boards", "roof"),
    ("Chimney", "context"),
    ("Porch", "context"),
    ("Front steps", "context"),
    ("Rear deck", "context"),
)


def document(kind: str, data: dict, source: str) -> dict:
    if kind not in KINDS or source not in SOURCES:
        raise ValueError(f"unknown snapshot kind or source: {kind}, {source}")
    return dict(
        kind=kind,
        schema_version=SCHEMA_VERSION,
        source=source,
        computed_at=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        data=data,
    )


def _cm(points) -> list[int]:
    return np.rint(np.asarray(points, float) * CM_PER_M).astype(int).ravel().tolist()


def _r(x):
    return None if x is None else round(float(x), DECIMALS)


# ------------------------------------------------------------------------------------------------- house
def _side(normal) -> str:
    return max(G.SIDES, key=lambda s: float(np.dot(normal, G.NORMALS[s])))


def _opening_at(openings, centres, normals, depth_m):
    """For each face, the opening whose schedule rectangle contains it (or None)."""
    out = [None] * len(centres)
    for o in openings:
        rel = centres - np.array(o.origin)
        along, up, depth = rel @ np.array(o.along), rel[:, 1], np.abs(rel @ o.normal)
        hit = (along >= 0) & (along <= o.width_m) & (up >= 0) & (up <= o.height_m) & (depth < depth_m)
        for i in np.flatnonzero(hit):
            out[i] = out[i] or o
    return out


def display_meshes(hm: G.HouseModel, phase: str, config_path=G.DEFAULT_PATH) -> dict[str, list[int]]:
    """Outer surfaces of the model, grouped by the key of the envelope element they show (positions in cm)."""
    b = G.building(hm, phase, config_path)
    s = hm.sunroom
    cx, cz = b.roof["centre_xz"]
    centre = np.array([cx, 0.0, cz])
    sun_left, sun_right, sun_depth = (v * G.M_PER_FT for v in (s.left_ft, s.right_ft, s.depth_ft))
    keyed: dict[str, list] = {}
    for prefix, kind in DISPLAY_NODES:
        for mesh in _cut_roof(hm, b.node_meshes(prefix)) if kind == "roof" else b.node_meshes(prefix):
            tri, centres, normals = mesh.triangles, mesh.triangles_center, mesh.face_normals
            opening = (
                _opening_at(b.openings, centres, normals, GLASS_DEPTH_M)
                if kind in ("glass", "door")
                else [None] * len(tri)
            )
            for i in range(len(tri)):
                n, c = normals[i], centres[i]
                wall = abs(n[1]) < HORIZONTAL
                outward = float(np.dot(c - centre, n)) > 0
                if kind in ("masonry", "wood", "foundation") and not (wall and outward):
                    continue
                if kind == "masonry":
                    key = f"masonry:{_side(n)}"
                elif kind == "wood":
                    in_sunroom = (
                        c[2] > -sun_depth + WALL_PLANE_TOLERANCE_M
                        and sun_left - WALL_PLANE_TOLERANCE_M < c[0] < sun_right + WALL_PLANE_TOLERANCE_M
                    )
                    key = f"{'sunroom' if in_sunroom and not s.heated[phase] else 'wood'}:{_side(n)}"
                elif kind in ("glass", "door"):
                    o = opening[i]
                    key = f"{'window' if o.kind == 'window' else 'door'}:{o.name}" if o else "context"
                elif kind == "foundation":
                    key = "basement_above" if c[2] < -sun_depth else "context"
                elif kind == "roof":
                    key = "roof:" + next(
                        (a.id for a in hm.attic.space if -c[2] / G.M_PER_FT < a.d_ft[1]), hm.attic.space[-1].id
                    )
                else:
                    key = kind
                keyed.setdefault(key, []).append(tri[i])
    return {k: _cm(v) for k, v in keyed.items()}


def _cut_roof(hm: G.HouseModel, meshes: list) -> list:
    """The roof in pieces that each lie over one attic space."""
    from trimesh.intersections import slice_mesh_plane

    for line in (a.d_ft[1] for a in hm.attic.space[:-1]):
        at = [0.0, 0.0, -line * G.M_PER_FT]
        halves = [slice_mesh_plane(m, normal, at) for m in meshes for normal in ([0.0, 0.0, 1.0], [0.0, 0.0, -1.0])]
        meshes = [m for m in halves if len(m.faces)]
    return meshes


def wall_strips(hm: G.HouseModel, phase: str, meshes: dict, config_path=G.DEFAULT_PATH) -> list[list]:
    """Outer wall area split into one-foot strips along each wall, per floor, so a room drawn on the plan can
    take the walls it touches: rows of [floor, side, plane_ft, u_ft, element key, area_ft2, boundary]. plane is
    the wall's position across its normal (depth from the street face for front and back, x for the sides) and u
    the position along it, both in the opening schedule's feet. Area comes from points sampled on the faces.
    boundary says which envelope element of the key the strip belongs to, by the rule the openings use: the
    front wall behind an unheated sunroom loses heat into the sunroom, the rest to outdoors."""
    import trimesh

    b = G.building(hm, phase, config_path)
    bands = ((1, b.first_floor_ft, b.second_floor_ft), (2, b.second_floor_ft, float("inf")))
    acc: dict[tuple, float] = {}
    for key, flat in meshes.items():
        if not key.startswith(("masonry:", "wood:", "sunroom:")):
            continue
        side = key.split(":")[1]
        tri = np.asarray(flat, float).reshape(-1, CORNERS, CORNERS) / CM_PER_M
        mesh = trimesh.Trimesh(
            tri.reshape(-1, CORNERS), np.arange(len(tri) * CORNERS).reshape(-1, CORNERS), process=False
        )
        count = max(1, int(np.ceil(mesh.area * hm.display.wall_samples_per_m2)))
        pts, _ = trimesh.sample.sample_surface(mesh, count, seed=len(key))
        weight = mesh.area / G.M2_PER_FT2 / count
        ft = pts / G.M_PER_FT
        along = ft[:, 0] if side in ("front", "back") else -ft[:, 2]
        across = -ft[:, 2] if side in ("front", "back") else ft[:, 0]
        for u, plane, a, c, y in zip(
            np.floor(along), np.round(across * PLANES_PER_FT) / PLANES_PER_FT, along, across, ft[:, 1]
        ):
            floor = next((f for f, lo, hi in bands if lo <= y < hi), None)
            if floor is not None:
                k = (floor, side, float(plane), float(u), key, _strip_boundary(hm, b, phase, key, c, a, y))
                acc[k] = acc.get(k, 0.0) + weight
    return [[f, side, plane, u, key, _r(a), bound] for (f, side, plane, u, key, bound), a in sorted(acc.items())]


def _strip_boundary(hm: G.HouseModel, b, phase: str, key: str, plane: float, u: float, y_ft: float) -> str:
    """plane, u and y are the sampled point's own position in feet, not the strip's rounded one."""
    s = hm.sunroom
    if key.startswith("sunroom:"):
        return G.SUNROOM_OUTDOORS
    tol = G.PLANE_TOLERANCE_FT
    divider = (
        key.endswith(":front")
        and abs(plane - s.depth_ft) <= tol
        and s.left_ft - tol <= u <= s.right_ft + tol
        and y_ft < b.first_floor_ft + s.ceiling_ft
    )
    return G.HOUSE_SUNROOM if divider and not s.heated[phase] else G.OUTDOORS


def sun_paths(hm: G.HouseModel) -> list[dict]:
    """Sun altitude and compass azimuth through each display date, for arcs over the house."""
    import pvlib

    out = []
    half = pd.Timedelta(hours=HOURS_PER_HALF_DAY)
    for day in hm.display.sun_path_dates:
        noon = (
            pd.Timestamp(day, tz="UTC") + half - pd.Timedelta(hours=hm.site.longitude_deg / DEG_PER_HOUR)
        )  # solar noon
        times = pd.date_range(noon - half, noon + half, freq=f"{hm.display.sun_path_step_minutes}min")
        sp = pvlib.solarposition.get_solarposition(times, hm.site.latitude_deg, hm.site.longitude_deg)
        up = sp["apparent_elevation"] > 0
        out.append(
            dict(
                date=day,
                points=[
                    dict(time=t.isoformat(), altitude=_r(a), azimuth=_r(z))
                    for t, a, z in zip(times[up], sp["apparent_elevation"][up], sp["azimuth"][up])
                ],
            )
        )
    return out


def _wall_position(o) -> tuple[float, float]:
    """An opening's wall plane and the middle of the opening along it, in the opening schedule's feet."""
    across = o.side in ("front", "back")
    plane, start = (-o.origin[2], o.origin[0]) if across else (o.origin[0], -o.origin[2])
    return plane / G.M_PER_FT, (start + o.width_m / 2) / G.M_PER_FT


def house_snapshot(hm: G.HouseModel, config_path=G.DEFAULT_PATH, plan_path=RP.DEFAULT_PATH, air: bool = True) -> dict:
    """air: with the pattern of the stored 3D air, where a house has one; without it while that is being solved."""
    from . import air as A

    bearings = G.facade_azimuths(hm)
    plan = RP.load(plan_path)
    phases = {}
    for phase in hm.phase.compare:
        b = G.building(hm, phase, config_path)
        x0, z0 = b.roof["centre_xz"]
        width, length = b.roof["shell_m"]
        meshes = display_meshes(hm, phase, config_path)
        drawing = RP.plan_drawing(hm, plan, phase, config_path)
        here = [r for r in plan.room if r.phase == phase]
        middle = lambda o: o.sill_ft + o.height_m / G.M_PER_FT / 2
        level_of = lambda o: 0 if middle(o) < b.first_floor_ft else 1 if middle(o) < b.second_floor_ft else 2
        phases[phase] = dict(
            meshes=meshes,
            openings=[
                dict(
                    name=o.name,
                    side=o.side,
                    kind=o.kind,
                    boundary=o.boundary,
                    area_ft2=_r(o.area_ft2),
                    sill_ft=_r(o.sill_ft),
                    plane_ft=_r(_wall_position(o)[0]),
                    u_mid_ft=_r(_wall_position(o)[1]),
                    room=RP.owner(here, level_of(o), o.side, *_wall_position(o)),
                    level=level_of(o),
                    origin=[_r(v) for v in o.origin],
                    along=list(o.along),
                    width_m=_r(o.width_m),
                    height_m=_r(o.height_m),
                )
                for o in b.openings
            ],
            basement=dict(
                footprint_m=[[_r(x0 - width / 2), _r(z0 - length / 2)], [_r(x0 + width / 2), _r(z0 + length / 2)]],
                first_floor_m=_r(b.first_floor_ft * G.M_PER_FT),
            ),
            floors=[
                dict(level=level, floor_ft=_r(h), cut_ft=_r(h + hm.display.plan_cut_above_floor_ft))
                for level, h in ((1, b.first_floor_ft), (2, b.second_floor_ft))
            ],
            wall_strips=[
                [level, side, plane, u, *rest, RP.owner(here, level, side, plane, u + STRIP_MID_FT)]
                for level, side, plane, u, *rest in wall_strips(hm, phase, meshes, config_path)
            ],
            heated_sunroom=hm.sunroom.heated[phase],
            plan=drawing,
            heat_grid=RP.heat_grid(plan, phase, drawing, b.openings),
            rooms=RP.rooms_for(plan, phase, RP.enclosure(hm, phase, config_path, plan_path)),
        )
        inside = (
            A.pattern(phases[phase]["heat_grid"], [r["id"] for r in phases[phase]["rooms"]], phase, plan)
            if air
            else None
        )
        if inside:
            phases[phase]["heat_grid"]["air"] = dict(
                inside, difference_f=hm.display.indoor_f - hm.display.design_outdoor_f
            )
    b = G.building(hm, hm.phase.installed, config_path)
    around = G.surroundings_mesh(hm, b, config_path)
    north = G.enu_to_model(hm, 0.0, 1.0, 0.0)
    return dict(
        site=dict(
            front_azimuth_deg=hm.site.front_azimuth_deg,
            latitude_deg=hm.site.latitude_deg,
            longitude_deg=hm.site.longitude_deg,
            north_model=[_r(v) for v in north],
        ),
        facades={s: dict(label=SIDE_LABELS[s], faces_deg=_r(bearings[s]), normal=list(G.NORMALS[s])) for s in G.SIDES},
        installed=hm.phase.installed,
        phases=phases,
        basement_depth_m={k: _r(v * G.M_PER_FT) for k, v in hm.unknowns.basement_depth_ft.items()},
        roof=dict(eave_m=_r(b.roof["eave_m"]), ridge_m=_r(b.roof["ridge_m"])),
        neighbours=_cm(around.triangles) if around is not None else [],
        sun_paths=sun_paths(hm),
        rooms_library=RP.library(plan),
    )


# ---------------------------------------------------------------------------------------------- envelope
def element_key(c: G.Component, roofs: dict[str, str] | None = None) -> str:
    """roofs: the name of each attic cover → the space it is under, for the piece of roof that shows it."""
    head, _, tail = c.name.partition(", ") if ", " in c.name else c.name.partition(": ")
    if head == "Masonry wall":
        return f"masonry:{c.side}"
    if head == "Wood wall":
        return f"{'sunroom' if c.boundary == G.SUNROOM_OUTDOORS else 'wood'}:{c.side}"
    if head in ("window", "basement window"):
        return f"window:{tail}"
    if head == "door":
        return f"door:{tail}"
    if head in ("ceilings", "knee walls"):
        return f"{'roof' if head == 'ceilings' else 'knee_walls'}:{(roofs or {}).get(tail, tail)}"
    return {
        "basement walls above grade": "basement_above",
        "basement walls below grade": "basement_below",
        "basement floor": "basement_floor",
        "first floor over the basement": "first_floor",
    }.get(c.name, c.name.replace(" ", "_"))


def group_of(c: G.Component) -> str:
    if c.boundary in (G.HOUSE_BASEMENT, G.BASEMENT_OUTDOORS):
        return "basement"
    if c.boundary in (G.HOUSE_SUNROOM, G.SUNROOM_OUTDOORS) or c.name.startswith("sunroom"):
        return "sunroom"
    if c.name.startswith("Masonry"):
        return "brick_walls"
    if c.name.startswith("Wood"):
        return "wood_walls"
    if c.name.startswith(("ceilings", "knee walls")):
        return "ceilings"
    if c.name == "air leakage":
        return "air"
    return "windows_doors"


def envelope_snapshot(hm: G.HouseModel, config_path=G.DEFAULT_PATH) -> dict:
    unknowns = {name: list(getattr(hm.unknowns, name)) for name in hm.scenario.model_dump()}
    base = hm.scenario.model_dump()
    phases = {}
    roofs = {a.name: a.id for a in hm.attic.space} | {p.name: p.space for p in hm.attic.patch}
    for phase in hm.phase.compare:
        parts = lambda **o: {c.name: c for c in G.components(hm, phase, config_path, **o)}
        base_parts = parts()
        depends = {n: [] for n in base_parts}
        for name, options in unknowns.items():
            for option in options:
                varied = parts(**{name: option})
                for n, c in base_parts.items():
                    v = varied[n]
                    if (v.ua, v.area_ft2, v.u, v.volume_ft3) != (
                        c.ua,
                        c.area_ft2,
                        c.u,
                        c.volume_ft3,
                    ) and name not in depends[n]:
                        depends[n].append(name)
        elements = []
        for n, c in base_parts.items():
            values = {}
            for combo in itertools.product(*(unknowns[d] for d in depends[n])):
                v = parts(**dict(zip(depends[n], combo)))[n]
                values["|".join(combo)] = {
                    k: _r(x)
                    for k, x in dict(area_ft2=v.area_ft2, u=v.u, ua=v.ua, volume_ft3=v.volume_ft3).items()
                    if x is not None or k in ("area_ft2", "u")
                }
            elements.append(
                dict(
                    key=element_key(c, roofs),
                    name=n,
                    group=group_of(c),
                    boundary=c.boundary,
                    depends=depends[n],
                    values=values,
                )
            )
        volume = G.house_volume(hm, phase, config_path)
        phases[phase] = dict(
            elements=elements,
            total=_r(G.heat_loss(list(base_parts.values()))["total"]),
            air={k: _r(v) if isinstance(v, float) else v for k, v in G.design_air(hm, phase, volume).items()},
            roof={
                f"roof:{a.id}": dict(name=a.name, area_ft2=_r(a.roof_ft2), u=_r(a.roof_u))
                for a in G.attics(hm, phase, config_path)
            },
        )
    return dict(
        calibration={k: _r(v) if isinstance(v, float) else v for k, v in G.calibration(hm, config_path).items()},
        unknowns=unknowns,
        base=base,
        groups=GROUPS,
        phases=phases,
        installed=hm.phase.installed,
        design=dict(indoor_f=hm.display.indoor_f, outdoor_f=hm.display.design_outdoor_f),
        method=dict(
            walls="ASHRAE parallel path",
            ceilings="ASHRAE still-air films, each attic space as built",
            air="blower door through ASHRAE's basic model, else assumed",
            sunroom="ISO 13789 adjustment factor b",
            basement="ISO 13789 unheated space over ISO 13370 ground, steady state",
        ),
    )


# ------------------------------------------------------------------------------------------------- solar
def solar_snapshot(hm: G.HouseModel, weather: pd.DataFrame, config_path=G.DEFAULT_PATH) -> dict:
    """Solar heat through each window, wall and the roof over the weather period, in kWh: open sky, the house shading itself, and with neighbours."""
    to_kwh = 1 / G.BTUH_PER_W / WH_PER_KWH  # hourly BTU/h summed → Wh → kWh
    phases = {}
    self_cfg = G.load(config_path, shading={"include_surroundings": False})
    for phase in hm.phase.compare:
        b = G.building(hm, phase, config_path)
        table = G.shading_table(hm, phase, config_path)
        cases = {
            "open_sky": G.solar_gains(hm, weather, phase, config_path, table=G.unshaded(table)),
            "self_shaded": G.solar_gains(self_cfg, weather, phase, config_path),
            "with_neighbours": G.solar_gains(hm, weather, phase, config_path, table=table),
        }
        opaque = {
            "open_sky": G.opaque_gains(hm, weather, phase, config_path, table=G.unshaded(table)),
            "self_shaded": G.opaque_gains(self_cfg, weather, phase, config_path),
            "with_neighbours": G.opaque_gains(hm, weather, phase, config_path, table=table),
        }
        felt = G.delayed(hm, opaque["with_neighbours"], phase, config_path)
        heated = G.house_solar(hm, cases["with_neighbours"], phase, config_path, felt)
        area = {f"roof:{a.id}": a.roof_ft2 for a in G.attics(hm, phase, config_path)}
        for f in G.faces(hm, phase, config_path).values():
            area[f.key] = area.get(f.key, 0.0) + f.area_ft2
        surfaces = {
            key: dict(area_ft2=_r(area[key]), kwh={k: _r(f[key].sum() * to_kwh) for k, f in opaque.items()})
            for key in opaque["open_sky"]
        }
        windows = {}
        for o in b.openings:
            if o.name not in cases["open_sky"]:
                continue
            windows[o.name] = dict(
                side=o.side,
                boundary=o.boundary,
                glass_ft2=_r(o.area_ft2 * hm.openings.glazed_fraction),
                sky_share=_r(table.sky[o.name]),
                kwh={k: _r(f[o.name].sum() * to_kwh) for k, f in cases.items()},
            )
        into = {k: _r(G.house_solar(hm, f, phase, config_path, opaque[k]).sum() * to_kwh) for k, f in cases.items()}
        phases[phase] = dict(
            windows=windows,
            surfaces=surfaces,
            into_house_kwh=into,
            peak_btuh=_r(heated.max()),
            mean_daylight_btuh=_r(heated[weather["ghi"] > 0].mean()),
        )
    return dict(
        period=dict(start=weather.index[0].isoformat(), end=weather.index[-1].isoformat(), hours=len(weather)),
        windows_option=G.chosen(hm)["windows"],
        phases=phases,
        installed=hm.phase.installed,
    )


# ------------------------------------------------------------------------------------------------- rooms
def rooms_snapshot(cfg, system: dict, learners: list, truth: dict | None = None) -> dict:
    """Per-room results from learners (one per meter group), with what each room still needs before publishing."""
    names = {z["id"]: z["name"] for z in system["zones"]}
    t = cfg.training
    rooms = []
    for lr in learners:
        s = lr.summary()
        for i, r in enumerate(lr.room_ids):
            etype = lr.emitter_types[i]
            ref = cfg.physics.reference_delta_t_f[etype]
            n = float(lr.exponent[i])
            needs = []
            if lr.nights < t.min_nights_before_publish:
                needs.append(dict(kind="nights", have=int(lr.nights), need=t.min_nights_before_publish))
            if s["single_zone_hours"][r] < t.min_single_zone_hours:
                needs.append(
                    dict(kind="single_zone_hours", have=int(s["single_zone_hours"][r]), need=t.min_single_zone_hours)
                )
            if s["ua_relative_width"][r] > t.publish_max_relative_width:
                needs.append(
                    dict(kind="interval_width", have=_r(s["ua_relative_width"][r]), need=t.publish_max_relative_width)
                )
            room = dict(
                id=r,
                name=names.get(r, r),
                emitter_type=etype,
                emitter_exponent=_r(n),
                nights=int(lr.nights),
                ua=dict(mean=_r(s["mean"]["UA"][r]), lo=_r(s["lo"]["UA"][r]), hi=_r(s["hi"]["UA"][r])),
                ua_relative_width=_r(s["ua_relative_width"][r]),
                published=bool(s["ua_published"][r]),
                single_zone_hours=int(s["single_zone_hours"][r]),
                emitter_output_btuh=dict(
                    at_delta_t_f=ref,
                    mean=_r(s["mean"]["K"][r] * ref**n),
                    lo=_r(s["lo"]["K"][r] * ref**n),
                    hi=_r(s["hi"]["K"][r] * ref**n),
                ),
                solar_scale=_r(s["mean"]["S"][r]),
                constant_gain_btuh=_r(s["mean"]["G"][r]),
                needs=needs,
            )
            if truth and r in truth:
                room["true_ua"] = _r(truth[r]["UA"])
            rooms.append(room)
    return dict(
        rooms=rooms,
        interval_level=t.interval_level,
        publish=dict(
            min_nights=t.min_nights_before_publish,
            max_relative_width=t.publish_max_relative_width,
            min_single_zone_hours=t.min_single_zone_hours,
        ),
    )


# ------------------------------------------------------------------------------------------------ output
def write_files(docs: list[dict], folder) -> list[pathlib.Path]:
    """One file per snapshot: <kind>.json, or <kind>.simulation.json for simulated ones."""
    folder = pathlib.Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    paths = []
    for d in docs:
        p = folder / f"{d['kind']}{'.simulation' if d['source'] == 'simulation' else ''}.json"
        p.write_text(json.dumps(d, separators=(",", ":")))
        paths.append(p)
    return paths


def write_database(docs: list[dict], conninfo: str) -> None:
    """Append to analytics_snapshot (migration 004). Simulated snapshots never go to the database."""
    if any(d["source"] == "simulation" for d in docs):
        raise ValueError("simulated snapshots stay out of the database")
    import psycopg
    from psycopg.types.json import Jsonb

    with psycopg.connect(conninfo) as c:
        for d in docs:
            c.execute(
                "INSERT INTO analytics_snapshot (kind, computed_at, source, schema_version, payload) VALUES (%s, %s, %s, %s, %s)",
                (d["kind"], d["computed_at"], d["source"], d["schema_version"], Jsonb(d["data"])),
            )
