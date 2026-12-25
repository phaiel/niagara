"""Heat and air through the house in 3D, solved once per house and stored.

One model carries all three ways heat moves, on half-foot columns eight layers high, both floors joined at the stairs:
- Convection: warm air rises off radiators and warm floors, cools at windows, walls and ceilings, falls, and crosses open
  doorways both ways, out at the top and back at the bottom (Boussinesq flow, projected to conserve mass).
- Conduction: through every outer wall, window, ceiling and partition at its own place and U-value.
- Radiation: a radiator sends part of its heat straight to the surfaces it can see, by lines of sight, and every
  room's surfaces trade heat with each other, so a warm ceiling warms a cold floor (a radiant star network).

The method is fast fluid dynamics (Zuo and Chen 2009): the flow is carried back along itself, made to conserve mass, and
repeated. It is less exact than full CFD and finds the main pattern of buoyant room air. Turbulence is the indoor
zero-equation model of Chen and Xu (1998), viscosity = 0.03874 · speed · distance to the nearest surface. tests/test_air.py
checks an open doorway against published measurements and a radiator room by its balance; docs/house-model.md lists the sources.

Two states are kept, because they flow in opposite ways: every radiator on, and every radiator off with the house
coasting. STORE keeps the whole field, temperatures and velocities, for calculation only: no page draws it. The heat map
takes the temperature pattern inside each room from it (pattern()) and adds the average it works out for that room, so
nothing here has to run again when the weather or a thermostat changes. Rebuild after a wall or a radiator changes
(about 10 minutes), then build the app snapshots:

    python -m niagara_analytics air
"""

from __future__ import annotations
import dataclasses
from concurrent.futures import ProcessPoolExecutor
import pathlib
import numpy as np
from . import geometry as G, rooms_plan as RP

STORE = pathlib.Path(__file__).resolve().parents[1] / "house_model" / "air"
MARKS = "0123456789abcdefghijklmnopqrstuvwxyz"
STATES = ("on", "off")
SECONDS_PER_HOUR = 3600
AXES = (0, 1, 2)  # up, back (d), right (x)
NEIGHBOUR_BTUH_PER_FACE = 7.0  # an open doorway's exchange at a few degrees, per face, for the starting guess only
RAY_STEP = 0.25  # of a cell
REPORT_STEPS = 200
TENTHS = 10


@dataclasses.dataclass
class Space:
    """The house as the solver sees it: arrays indexed [layer, d, x], the second floor's layers above the first's."""

    room: np.ndarray  # room number, -1 outside
    open_x: np.ndarray  # air passes to the next cell in x, in d, up
    open_d: np.ndarray
    open_z: np.ndarray
    wall_x: np.ndarray  # Btu/h·°F through a partition or floor to that cell
    wall_d: np.ndarray
    wall_z: np.ndarray
    loss: np.ndarray  # Btu/h·°F from the cell to outdoors
    radiators: dict  # room number → [(share of the room's heat, its (layer, d, x) cells)]
    floors: dict  # room number → list of cells over warm floor
    ids: list
    cell: float
    dz: float
    layer_ft: np.ndarray  # each layer's height above the ground
    x0_ft: float
    d0_ft: float


def build(snapshot: dict, envelope: dict, plan: RP.RoomsPlan, units: dict, phase: str, base: dict) -> Space:
    """From the snapshots the page reads, so both work on the same house. units: room → radiators, or {'panels': rects}."""
    p, grid, s = snapshot["phases"][phase], snapshot["phases"][phase]["heat_grid"], plan.air
    factor, cell = envelope["calibration"]["factor"], grid["cell_ft"]
    rooms, levels = p["rooms"], sorted(grid["levels"])
    nd, nx, nz = len(grid["levels"][levels[0]]["rooms"]), len(grid["levels"][levels[0]]["rooms"][0]), s.layers
    height = {lv: plan.loads.ceiling_height_ft[lv] for lv in levels}
    shape = (nz * len(levels), nd, nx)
    floor_ft = {str(f["level"]): f["floor_ft"] for f in p["floors"]}
    layer_ft = np.concatenate([floor_ft[lv] + (np.arange(nz) + 0.5) * height[lv] / nz for lv in levels])
    flags, amounts = ([np.zeros(shape, kind) for _ in AXES] for kind in (bool, float))
    space = Space(
        np.full(shape, -1),
        *flags,
        *amounts,
        np.zeros(shape),
        {},
        {},
        [r["id"] for r in rooms],
        cell,
        float(np.mean(list(height.values()))) / nz,
        layer_ft,
        grid["x0_ft"],
        grid["d0_ft"],
    )
    index = {r["id"]: i for i, r in enumerate(rooms)}
    value = lambda e: e["values"]["|".join(base[k] for k in e["depends"])]
    by_name = {e["name"]: value(e) for e in envelope["phases"][phase]["elements"]}
    by_key = {}
    for e in envelope["phases"][phase]["elements"]:
        by_key.setdefault((e["key"], e["boundary"]), value(e))
    u_of = lambda v: v["ua"] / v["area_ft2"] * factor
    hm = plan.heat_map
    for f, lv in enumerate(levels):
        g, z0 = grid["levels"][lv], f * nz
        flat = np.array([[MARKS.find(c) if c in MARKS else -1 for c in row] for row in g["rooms"]])
        space.room[z0 : z0 + nz] = flat
        for axis, pass_, wall in (("right", space.open_x, space.wall_x), ("back", space.open_d, space.wall_d)):
            faces = np.array([list(row) for row in g[axis]])
            there = np.full_like(flat, -1)
            if axis == "right":
                there[:, :-1] = flat[:, 1:]
            else:
                there[:-1] = flat[1:]
            both = (flat >= 0) & (there >= 0)
            pass_[z0 : z0 + nz] = both & (faces == RP.OPEN)
            wall[z0 : z0 + nz] = np.where(both & (faces == RP.PARTITION), hm.partition_u * cell * height[lv] / nz, 0.0)
    head = max(1, round(hm.opening_height_ft / space.dz))
    for o in grid["doorways"]:
        z0 = levels.index(str(o["level"])) * nz
        for n in range(o["count"]):
            at = (o["start"] + n, o["across"]) if o["axis"] == "right" else (o["across"], o["start"] + n)
            pass_ = space.open_x if o["axis"] == "right" else space.open_d
            if not o["closed"]:
                pass_[(slice(z0, z0 + head), *at)] = True
            else:
                wall = space.wall_x if o["axis"] == "right" else space.wall_d
                wall[(slice(z0, z0 + head), *at)] += hm.closed_door_btuh_per_f / o["count"] / head
    same = (space.room[:-1] >= 0) & (space.room[1:] >= 0)
    space.open_z[:-1] = same
    for f in range(1, len(levels)):
        z = f * nz - 1
        stairs = np.isin(space.room[z + 1], [i for i, r in enumerate(rooms) if r["stairs"]])
        space.open_z[z] = same[z] & stairs
        space.wall_z[z] = np.where(same[z] & ~stairs, hm.floor_u * cell * cell, 0.0)

    def edge(room, side, u0, u1):
        """Cells of a room along one of its sides between two places on that wall, as (d, x)."""
        z0 = levels.index(str(rooms[room]["level"])) * nz
        ds, xs = np.nonzero(space.room[z0] == room)
        across, first = side in ("front", "back"), side in ("front", "left")
        line, depth = (xs, ds) if across else (ds, xs)
        best = {}
        for k, (a, b) in enumerate(zip(line, depth)):
            if a not in best or (b < best[a][0] if first else b > best[a][0]):
                best[a] = (b, k)
        middle = lambda a: (grid["x0_ft"] if across else grid["d0_ft"]) + (a + 0.5) * cell
        inside = [a for a in best if u0 <= middle(a) <= u1] or [min(best, key=lambda a: abs(middle(a) - (u0 + u1) / 2))]
        return [(int(ds[best[a][1]]), int(xs[best[a][1]])) for a in inside]

    def lose(room, side, u0, u1, ua, low=0.0, high=None):
        lv = str(rooms[room]["level"])
        z0, top = levels.index(lv) * nz, height[lv]
        step = top / nz
        layers = [k for k in range(nz) if low <= (k + 0.5) * step <= (high or top)] or [nz // 2]
        cells = edge(room, side, u0, u1)
        for d, x in cells:
            space.loss[[z0 + k for k in layers], d, x] += ua / len(cells) / len(layers)

    def passed_on(into, out):
        """The share of the heat entering an unheated space that goes on outdoors (ISO 13789's b)."""
        ua = {
            b: sum(value(e)["ua"] for e in envelope["phases"][phase]["elements"] if e["boundary"] == b)
            for b in (into, out)
        }
        return ua[out] / sum(ua.values())

    behind = {
        boundary: passed_on(G.HOUSE_SUNROOM, G.SUNROOM_OUTDOORS) if boundary == G.HOUSE_SUNROOM else 1.0
        for _, boundary in by_key
    }
    for lv, side, plane, u, key, area, boundary, room in p["wall_strips"]:
        if room is None or (key, boundary) not in by_key:
            continue
        lose(index[room], side, u, u + 1, u_of(by_key[key, boundary]) * area * behind[boundary])
    for o in p["openings"]:
        if not o["room"] or o["kind"] == "passage":
            continue
        e = next((e for e in envelope["phases"][phase]["elements"] if e["key"] == f"{o['kind']}:{o['name']}"), None)
        if e is None:
            continue
        half, low = o["width_m"] / G.M_PER_FT / 2, o["sill_ft"] - floor_ft[str(o["level"])]
        lose(
            index[o["room"]],
            o["side"],
            o["u_mid_ft"] - half,
            o["u_mid_ft"] + half,
            value(e)["ua"] * factor * behind[e["boundary"]],
            low,
            low + o["height_m"] / G.M_PER_FT,
        )
    leak = by_name["air leakage"]
    ground = by_name["first floor over the basement"]
    below = passed_on(G.HOUSE_BASEMENT, G.BASEMENT_OUTDOORS)
    for i, r in enumerate(rooms):
        z0 = levels.index(str(r["level"])) * nz
        here = space.room[z0] == i
        n = int(here.sum())
        if not n or r["attic"]:
            continue
        for w in r["knee_walls"]:
            lose(i, w["side"], w["u0_ft"], w["u1_ft"], u_of(by_name[f"knee walls: {w['cover']}"]) * w["area_ft2"])
        roof = sum(u_of(by_name[f"ceilings: {c['cover']}"]) * c["area_ft2"] for c in r["ceilings"])
        air = leak["ua"] / leak["volume_ft3"] * factor * n * cell * cell * height[str(r["level"])]
        space.loss[z0 + nz - 1][here] += roof / n
        space.loss[z0 : z0 + nz, here] += air / n / nz
        space.loss[z0][here] += u_of(ground) * below * r["basement_ft2"] / n
        rad = units.get(r["id"])
        if isinstance(rad, dict):
            xs, ds = grid["x0_ft"] + (np.arange(nx) + 0.5) * cell, grid["d0_ft"] + (np.arange(nd) + 0.5) * cell
            free = np.any(
                [(o | np.roll(o, 1, a))[z0] for a, o in ((1, space.open_d), (2, space.open_x))], axis=0
            )  # not the thickness of a partition
            space.floors[i] = [
                (z0, int(d), int(x))
                for d, x in zip(*np.nonzero(here & free))
                if any(a <= xs[x] <= c and b <= ds[d] <= e for a, b, c, e in rad["panels"])
            ]
        elif rad:
            weights = (
                [q["output"] or 0.0 for q in rad] if all(q["output"] for q in rad) else [q["length_ft"] for q in rad]
            )
            space.radiators[i] = [
                (
                    w / sum(weights),
                    [
                        (z0 + k, d, x)
                        for d, x in edge(i, q["wall"], q["at_ft"] - q["length_ft"] / 2, q["at_ft"] + q["length_ft"] / 2)
                        for k in range(max(1, round(q["height_ft"] / space.dz)))
                    ],
                )
                for q, w in zip(rad, weights)
            ]
    return space


def solve(space: Space, s, outdoor: float, indoor: float, heating: bool, gains: float, report=None) -> dict:
    """March the flow until it settles, then average it. Rooms with emitters are held at `indoor` when heating; otherwise
    every room cools together, so only the pattern is kept."""
    import scipy.sparse as sp
    from scipy.ndimage import distance_transform_edt, map_coordinates

    fluid = space.room >= 0
    n = int(fluid.sum())
    number = np.full(fluid.shape, -1)
    number[fluid] = np.arange(n)
    h = (space.dz, space.cell, space.cell)
    volume = space.cell**2 * space.dz
    opens = (space.open_z, space.open_d, space.open_x)
    rows, cols, vals = [], [], []
    for axis, o in enumerate(opens):
        a = number[o]
        b = np.roll(number, -1, axis)[o]
        w = np.full(len(a), 1 / h[axis] ** 2)
        rows += [a, b, a, b]
        cols += [b, a, a, b]
        vals += [-w, -w, w, w]
    lap = sp.csr_matrix(
        (np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), (n, n)
    ) + s.pressure_floor * sp.identity(n)
    solver = sp.linalg.splu(
        lap.tocsc(), permc_spec="MMD_AT_PLUS_A", options=dict(SymmetricMode=True), diag_pivot_thresh=0.0
    )
    up = lambda a, axis: np.roll(a, -1, axis)
    down = lambda a, axis: np.roll(a, 1, axis)
    source = np.zeros(fluid.shape)
    air = G.AIR_BTU_PER_FT3_F * volume
    source[fluid] += gains / n / SECONDS_PER_HOUR / air
    emitters = {**space.radiators, **space.floors}
    share = {}
    for r in emitters:
        q = np.zeros(fluid.shape)
        here = space.room == r
        for weight, cells in space.radiators.get(r, []):  # part of it leaves as radiation, for the surfaces in sight
            z, d, x = np.array(cells).T
            q[z, d, x] += weight * (1 - s.radiated_share) / len(cells)
            q += weight * s.radiated_share * _seen_from(space, cells, here, s.sight_rays)
        if r in space.floors:  # a warm floor shines on the walls and the ceiling over it
            z, d, x = np.array(space.floors[r]).T
            q[z, d, x] = 1 / len(z)
            shone = np.where(
                here, sum((~down(o, a)).astype(float) + (~o if a else ~o & here) for a, o in enumerate(opens)), 0.0
            )
            shone[min(z)] = 0
            q = (1 - s.floor_radiated_share) * q + s.floor_radiated_share * shone / shone.sum()
        share[r] = q
    need = {r: float((space.loss * (space.room == r)).sum()) * (indoor - outdoor) for r in emitters}
    T = _start(space, emitters, outdoor, indoor)
    v = [np.zeros(fluid.shape) for _ in AXES]  # through each cell's far face: up, back, right
    keep_t, keep_v, kept, clock = np.zeros(fluid.shape), [np.zeros(fluid.shape) for _ in AXES], 0.0, 0.0
    grids = np.indices(fluid.shape).astype(float)
    walls = (space.wall_z, space.wall_d, space.wall_x)
    faces = [(~o).astype(float) + (~down(o, a)).astype(float) for a, o in enumerate(opens)]
    drag = sum(faces)
    near = np.maximum(distance_transform_edt(np.pad(fluid, 1), sampling=h)[1:-1, 1:-1, 1:-1] - min(h) / 2, min(h) / 2)
    near = np.minimum(near, _to_partitions(opens, h))
    # Each cell beside a surface reaches its room's other surfaces through still air and then by radiation.
    reach = 1 / (1 / s.convective_film + 1 / s.radiant_film)
    shine = np.where(fluid, reach * sum(f * volume / h[a] for a, f in enumerate(faces)), 0.0)
    rooms_here = [space.room == r for r in np.unique(space.room[fluid])]
    step = 0
    while clock < s.run_seconds:
        speed = sum(np.abs(v[a]).max() / h[a] for a in AXES)
        dt = min(s.max_step_s, s.courant / max(speed, s.min_speed))
        # carried along by the flow: each face takes the velocity from where its air came from
        centre = [(v[a] + down(v[a], a)) / 2 for a in AXES]
        eddy = s.air_ft2_s + s.eddy_constant * np.sqrt(sum(c**2 for c in centre)) * near
        moved = []
        for a in AXES:
            at = [(c + up(c, a)) / 2 for c in centre]
            back = [grids[b] - dt * at[b] / h[b] for b in AXES]
            moved.append(map_coordinates(v[a], back, order=1, mode="nearest"))
        lift = s.gravity / s.absolute_f * np.where(fluid, T - indoor, 0.0)
        moved[0] = moved[0] + dt * (lift + up(lift, 0)) / 2
        for a in AXES:
            spread = sum((up(moved[a], b) + down(moved[a], b) - 2 * moved[a]) / h[b] ** 2 for b in AXES)
            moved[a] = np.where(opens[a], (moved[a] + dt * eddy * spread) / (1 + dt * eddy * drag / min(h) ** 2), 0.0)
        div = sum((moved[a] - down(moved[a], a)) / h[a] for a in AXES)
        p = np.zeros(fluid.shape)
        p[fluid] = solver.solve(-div[fluid])
        v = [np.where(opens[a], moved[a] - (up(p, a) - p) / h[a], 0.0) for a in AXES]
        change = np.zeros(fluid.shape)
        for a in AXES:
            next_t = up(T, a)
            flux = np.where(v[a] > 0, T, next_t) * v[a] / h[a] + np.where(
                opens[a], (eddy + up(eddy, a)) / 2 / s.turbulent_prandtl * (T - next_t) / h[a] ** 2, 0.0
            )
            flux = flux + walls[a] * (T - next_t) / SECONDS_PER_HOUR / air
            change += down(flux, a) - flux
        change += T * sum((v[a] - down(v[a], a)) / h[a] for a in AXES)
        for here in rooms_here:
            star = (shine[here] * T[here]).sum() / shine[here].sum()
            change[here] += shine[here] * (star - T[here]) / SECONDS_PER_HOUR / air
        change += source - space.loss * (T - outdoor) / SECONDS_PER_HOUR / air
        if heating:
            for r, q in share.items():
                mean = T[space.room == r].mean()
                power = need[r] * max(0.0, 1 + s.hold_gain * (indoor - mean))
                change += q * power / SECONDS_PER_HOUR / air
        T = np.where(fluid, T + dt * change, 0.0)
        if not heating:  # hold each room's average: the walls' stored heat does this
            for r in np.unique(space.room[fluid]):
                here = space.room == r
                if r in emitters:
                    T[here] += indoor - T[here].mean()
        clock += dt
        step += 1
        if clock > s.run_seconds - s.average_seconds:
            keep_t += dt * T
            keep_v = [k + dt * w for k, w in zip(keep_v, v)]
            kept += dt
        if report and step % REPORT_STEPS == 0:
            report(
                f"{clock:6.0f} s  dt {dt:.2f}  fastest {max(np.abs(w).max() for w in v):.2f} ft/s  {T[fluid].min():.1f} to {T[fluid].max():.1f} °F"
            )
    return dict(t=keep_t / kept, v=[k / kept for k in keep_v], fluid=fluid)


def _to_partitions(opens: tuple, h: tuple) -> np.ndarray:
    """Distance from each cell to the nearest closed face, thin partitions and closed doors included, along each axis."""
    best = np.full(opens[0].shape, np.inf)
    for a, o in enumerate(opens):
        for flip in (False, True):
            gate = np.flip(np.roll(o, 1, a), a) if flip else o
            run = np.zeros(o.shape)
            count = np.zeros(np.take(o, 0, a).shape)
            for i in reversed(range(o.shape[a])):
                at = [slice(None)] * len(AXES)
                at[a] = i
                count = np.where(gate[tuple(at)], count + 1, 0.5)
                run[tuple(at)] = count
            best = np.minimum(best, (np.flip(run, a) if flip else run) * h[a])
    return best


def _start(space: Space, emitters: dict, outdoor: float, indoor: float) -> np.ndarray:
    """Each room at the temperature a plain balance of rooms gives, so the flow has little left to change."""
    ids = [int(r) for r in np.unique(space.room[space.room >= 0])]
    m, b = np.zeros((len(ids),) * 2), np.zeros(len(ids))
    at = {r: i for i, r in enumerate(ids)}
    for r in ids:
        ua = float((space.loss * (space.room == r)).sum())
        m[at[r], at[r]] += ua
        b[at[r]] += ua * outdoor
    for axis, (o, w) in enumerate(
        zip((space.open_z, space.open_d, space.open_x), (space.wall_z, space.wall_d, space.wall_x))
    ):
        there = np.roll(space.room, -1, axis)
        apart = (space.room >= 0) & (there >= 0) & (space.room != there)
        for r, q, g in zip(space.room[apart], there[apart], (w + o * NEIGHBOUR_BTUH_PER_FACE)[apart]):
            i, j = at[int(r)], at[int(q)]
            m[i, i] += g
            m[j, j] += g
            m[i, j] -= g
            m[j, i] -= g
    for r in emitters:
        m[at[r]] = 0
        m[at[r], at[r]], b[at[r]] = 1, indoor
    means = np.linalg.solve(m, b)
    T = np.zeros(space.room.shape)
    for r in ids:
        T[space.room == r] = means[at[r]]
    return T


def _sight(space: Space, start: tuple, angle: float) -> tuple[int, int]:
    """The last cell of air, as (d, x), before the wall that a level line of sight from a cell meets."""
    z, i, j = start
    d, x = i + 0.5, j + 0.5
    while True:
        d, x = d + RAY_STEP * np.sin(angle), x + RAY_STEP * np.cos(angle)
        for ni, nj in ((i, int(x)), (int(d), int(x))):  # one side of the cell at a time
            if (ni, nj) == (i, j):
                continue
            if not (space.open_x[z, i, min(j, nj)] if ni == i else space.open_d[z, min(i, ni), j]):
                return i, j
            i, j = ni, nj


def _angles(rays: int) -> np.ndarray:
    return (np.arange(rays) + 0.5) * 2 * np.pi / rays


def _seen_from(space: Space, cells: list, here: np.ndarray, rays: int) -> np.ndarray:
    """Where a radiator's radiation lands: on the walls its lines of sight meet, in every layer."""
    out = np.zeros(space.room.shape)
    base = min(z for z, _, _ in cells)
    layers = np.nonzero(here.any(axis=(1, 2)))[0]
    for d0, x0 in {(d, x) for _, d, x in cells}:
        for a in _angles(rays):
            out[(layers, *_sight(space, (base, d0, x0), a))] += 1
    out *= space.room >= 0
    return out / out.sum()


# ------------------------------------------------------------------------------------------- the stored field
def emitters(system: dict, snapshot: dict, phase: str, plan: RP.RoomsPlan, room_f: float) -> dict:
    """Every room's radiators or warm floor, from the system model: what build() takes as units. Radiators that share a
    room share its heat by what each puts out at the design supply."""
    e = plan.emitters
    mean = plan.design.default_supply_f["radiators"] - e.radiator_drop_f / 2
    zone_of = {z["meta"].get("emitter_id"): z["id"] for z in system["zones"]}
    out = {}
    for a in system["assets"]:
        placed = (a.get("meta") or {}).get("plan") if a.get("kind") == "emitter" else None
        room = placed and next(
            (
                r
                for r in snapshot["phases"][phase]["rooms"]
                if r["id"] == placed.get("room") or r.get("zone") and r["zone"] == zone_of.get(a["id"])
            ),
            None,
        )
        if not room:
            continue
        if "radiant" in placed:
            out[room["id"]] = dict(panels=placed["radiant"].get("panels_ft") or room["rects_ft"])
        else:
            out[room["id"]] = [
                dict(
                    wall=u["wall"],
                    at_ft=u["x_ft"] if u["wall"] in ("front", "back") else u["d_ft"],
                    length_ft=u["length_ft"],
                    height_ft=u["height_ft"],
                    output=RP.radiator_output(e, u.get("rating"), mean, room_f),
                )
                for u in placed["units"]
            ]
    return out


def _where(space: Space) -> np.ndarray:
    """Every emitter cell, to tell whether a stored field still belongs to the house."""
    rows = [(*c, w) for rads in space.radiators.values() for w, cells in rads for c in cells]
    return np.array(sorted(rows + [(*c, 1.0) for cells in space.floors.values() for c in cells])).round(2)


def save(space: Space, fields: dict, phase: str) -> pathlib.Path:
    """The whole field of both states, a few hundred KB, for anything that wants more than the vectors."""
    STORE.mkdir(parents=True, exist_ok=True)
    path = STORE / f"{phase}.npz"
    half = lambda a: np.asarray(a, np.float16)
    np.savez_compressed(
        path,
        room=space.room.astype(np.int8),
        emitters=_where(space),
        ids=np.array(space.ids),
        layer_ft=space.layer_ft,
        origin_ft=[space.x0_ft, space.d0_ft],
        cell_ft=space.cell,
        dz_ft=space.dz,
        **{
            f"{name}_{key}": half(value)
            for name, f in fields.items()
            for key, value in dict(t=f["t"], up=f["v"][0], back=f["v"][1], right=f["v"][2]).items()
        },
    )
    return path


def load(space: Space, phase: str) -> dict:
    """The stored fields, as solve() returned them. Refused when the plan has changed since."""
    with np.load(STORE / f"{phase}.npz") as z:
        if not np.array_equal(z["room"], space.room) or not np.array_equal(z["emitters"], _where(space)):
            raise ValueError(
                f"the rooms or radiators have changed since the air was solved for {phase}: run python -m niagara_analytics air"
            )
        return {
            name: dict(
                t=z[f"{name}_t"].astype(float), v=[z[f"{name}_{a}"].astype(float) for a in ("up", "back", "right")]
            )
            for name in STATES
        }


def rebuild(
    system: dict, house: dict, envelope: dict, plan: RP.RoomsPlan, people_btuh: float, report=None
) -> pathlib.Path:
    """Solve both states of the installed house and store them."""
    phase, design = house["installed"], envelope["design"]
    space = build(
        house, envelope, plan, emitters(system, house, phase, plan, design["indoor_f"]), phase, envelope["base"]
    )
    with ProcessPoolExecutor(len(STATES)) as pool:
        runs = {
            name: pool.submit(
                solve, space, plan.air, design["outdoor_f"], design["indoor_f"], name == "on", people_btuh, report
            )
            for name in STATES
        }
        return save(space, {name: run.result() for name, run in runs.items()}, phase)


def pattern(grid: dict, rooms: list[str], phase: str, plan: RP.RoomsPlan) -> dict | None:
    """What the heat map takes from the stored air: how far each cell stands from its room's average at the height of a
    seated person, in tenths of a degree, radiators on and off. None for a house that has not been solved."""
    path = STORE / f"{phase}.npz"
    if not path.exists():
        return None
    first, last = plan.air.seated_layers
    levels = sorted(grid["levels"])
    with np.load(path) as z:
        marked = [
            [rooms[MARKS.index(c)] if c in MARKS else "" for row in grid["levels"][lv]["rooms"] for c in row]
            for lv in levels
        ]
        names = [*z["ids"], ""]
        if [[str(names[r]) for r in z["room"][f * plan.air.layers].ravel()] for f in range(len(levels))] != marked:
            raise ValueError(
                f"the rooms have changed since the air was solved for {phase}: run python -m niagara_analytics air"
            )
        out = {}
        for name in STATES:
            t, out[name] = z[f"{name}_t"].astype(float), {}
            for f, lv in enumerate(levels):
                room, seated = (
                    z["room"][f * plan.air.layers],
                    t[f * plan.air.layers + first : f * plan.air.layers + last + 1].mean(axis=0),
                )
                apart = np.zeros(room.shape)
                for r in np.unique(room[room >= 0]):
                    apart[room == r] = seated[room == r] - seated[room == r].mean()
                out[name][lv] = np.rint(apart * TENTHS).astype(int).ravel().tolist()
    return out
