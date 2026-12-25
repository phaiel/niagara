"""Rooms on the floor plans, the emitters that heat them and the plan drawing the House page shows.

config/rooms_plan.toml holds the room outlines for each phase (from the architect's drawings), what heats each
room, the room-load assumptions beyond the envelope model and the emitter rating library. This module validates it
and draws the plans: each floor of each phase cut a few feet above the floor, as wall, partition, glass, fixture and
stair outlines in the opening schedule's feet (x from the left wall, d back from the street face).

The current model has no interior, so today's plan borrows the interior walls the renovation keeps from the
renovated model and adds the walls it removes from the A1 demo plan.
"""

from __future__ import annotations
import dataclasses
import pathlib
import tomllib
from typing import Literal
import numpy as np
from pydantic import model_validator

from . import geometry as G

DEFAULT_PATH = pathlib.Path(__file__).resolve().parents[1] / "config" / "rooms_plan.toml"
PLAN_DECIMALS = 2
SIMPLIFY_FT = 0.03  # drop plan vertices that move an outline less than this
MIN_AREA_FT2 = 0.05  # slivers smaller than this are section noise
WALL_NODES = ("Masonry - ", "Wood - ")
GLASS_NODE = "Window and door glazing"
PARTITION_NODE = "Interior partitions"
LEVELS = (1, 2)
MIN_HULL_POINTS = 3  # an outline needs three points
COVER_TOLERANCE_FT2 = 0.5  # rooms may miss or share this much of a floor
GAP_FT = 1.0  # two rooms closer than twice this have a gap between them, not an outdoor space
CORNER_FT = 1.0  # a strip on a wall's corner belongs to the room within this distance
EDGE_WALL_FT = 0.6  # a wall this close to its room's outline is the outline, not a wall inside the room
CROSSING_CELLS = 1.0  # look this many cells either side of a boundary between two rooms for its wall
WALL_REACH_FT = 2.5  # an outer wall further than this from a room's edge has no room behind it
THIN_WALL_FT = 0.4  # thickness of the walls the drawings give as single lines
MIN_KNEE_FT = 0.5  # a shorter gap between a room and the outer wall is a corner of the drawing
MIN_OPENING_FT = 1.5  # a narrower gap between two rooms is a corner where drawings meet, not a doorway
OPEN, PARTITION, OUTER = "0", "1", "2"  # what stands between two cells of the heat grid
NO_ROOM = "."  # a grid cell outside every room
BAND_REACH_FT = 1000.0  # wider than the house, so a band clips only in depth


class Retained(G.Strict):
    level: int
    d_ft: tuple[float, float]


class Polyline(G.Strict):
    level: int
    points: list[tuple[float, float]]

    @model_validator(mode="after")
    def _two_points(self):
        if len(self.points) < 2:
            raise ValueError("a wall needs at least two points")
        return self


class Stair(G.Strict):
    level: int
    rect_ft: tuple[float, float, float, float]


class Door(G.Strict):
    """A doorway the drawings leave out of a wall they give as a single line."""

    level: int
    line_ft: tuple[float, float, float, float]


class PlanConfig(G.Strict):
    source: str
    cut_above_floor_ft: float
    fixtures_above_floor_ft: float
    stairs: list[str]
    fixtures: list[str]
    stair_tread_ft: float
    stair: list[Stair]
    retained: list[Retained]
    removed_walls: list[Polyline]
    removed_doors: list[Door]
    no_doorway: list[tuple[str, str]]
    closed_uses: list[str]


class Area(G.Strict):
    """A named part of an open room, for its label on the plan."""

    name: str
    at_ft: tuple[float, float]


class Room(G.Strict):
    phase: str
    id: str
    level: int
    rects_ft: list[tuple[float, float, float, float]]
    zone: str | None = None
    name: str | None = None
    emitters: Literal["zone"] | None = None
    radiant: str | None = None
    heated: bool = True
    stairs: bool = False
    use: Literal["bedroom", "closet"] | None = None
    attic: bool = False
    areas: list[Area] = []
    note: str | None = None

    @model_validator(mode="after")
    def _check(self):
        if not self.rects_ft:
            raise ValueError(f"room {self.id} has no outline")
        for x0, d0, x1, d1 in self.rects_ft:
            if not (x0 < x1 and d0 < d1):
                raise ValueError(f"room {self.id}: rectangles run from the smaller to the larger corner")
        if not (self.zone or self.name):
            raise ValueError(f"room {self.id} needs a zone or a name")
        if self.emitters and not self.zone:
            raise ValueError(f"room {self.id} keeps a zone's emitters but names no zone")
        if self.emitters and self.radiant:
            raise ValueError(f"room {self.id}: either the zone's emitters or a planned radiant floor")
        if self.level not in LEVELS:
            raise ValueError(f"room {self.id}: level must be one of {LEVELS}")
        return self


class Loads(G.Strict):
    ceiling_height_ft: dict[str, float]
    people_share: dict[str, float]


class EmitterType(G.Strict):
    label: str
    exponent: float
    basis: Literal["edr_table", "edr", "rated_w_dt50", "per_ft_180", "rated_btuh"]
    table: str | None = None


class RatingPoints(G.Strict):
    dt50_mean_water_f: float
    dt50_room_f: float
    per_ft_mean_water_f: float
    per_ft_room_f: float
    per_ft_heating_effect: float
    watts_to_btuh: float


class RadiantProduct(G.Strict):
    label: str
    panel_r: float
    cover_r: float
    coverage: float
    max_floor_f: float


class Emitters(G.Strict):
    edr_btuh_per_ft2: float
    edr_mean_water_f: float
    edr_room_f: float
    old_rule_btuh_per_edr_per_f: float
    section_in: float
    radiator_drop_f: float
    radiant_drop_f: float
    surface_r: float
    covered_r: float
    types: dict[str, EmitterType]
    rating_points: RatingPoints
    edr_per_section: dict[str, dict[str, dict[str, float]]]
    derate: dict[str, dict[str, float]]
    radiant: dict[str, RadiantProduct]

    @model_validator(mode="after")
    def _tables(self):
        for name, t in self.types.items():
            if t.basis == "edr_table" and t.table not in self.edr_per_section:
                raise ValueError(f"emitter type {name} reads EDR table {t.table!r}, which is not defined")
        return self


class CoverWith(G.Strict):
    type: str
    count: str
    height_in: str


class PlanView(G.Strict):
    cover_with: CoverWith


class Design(G.Strict):
    default_supply_f: dict[str, float]
    supply_range_f: tuple[float, float]
    margin_tight: float
    view: PlanView

    @model_validator(mode="after")
    def _range(self):
        lo, hi = self.supply_range_f
        if not lo < hi:
            raise ValueError("design.supply_range_f runs from the lower to the higher supply")
        if any(not lo <= v <= hi for v in self.default_supply_f.values()):
            raise ValueError("design.default_supply_f lies inside design.supply_range_f")
        return self


class HeatMap(G.Strict):
    cell_ft: float
    mixing_btuh_per_f: float
    opening_discharge: float
    opening_height_ft: float
    closed_door_btuh_per_f: float
    partition_u: float
    floor_u: float
    stairs_width_ft: float
    spread_share: float
    solve_steps: int
    solve_tolerance_f: float
    sight_rays: int
    walls_share: float
    air_share: float
    air_exponent: float
    seated_ft: float
    inside_film_r: float
    soften_ft: float
    color_range_f: float

    @model_validator(mode="after")
    def _positive(self):
        shares = (self.spread_share, self.walls_share, self.air_share)
        if min(self.model_dump().values()) <= 0 or max(shares) > 1:
            raise ValueError("every [heat_map] setting is positive, and a share is at most 1")
        return self


class Air(G.Strict):
    layers: int
    radiated_share: float
    floor_radiated_share: float
    sight_rays: int
    eddy_constant: float
    turbulent_prandtl: float
    air_ft2_s: float
    radiant_film: float
    convective_film: float
    gravity: float
    absolute_f: float
    run_seconds: float
    average_seconds: float
    max_step_s: float
    courant: float
    min_speed: float
    hold_gain: float
    pressure_floor: float
    seated_layers: tuple[int, int]


class RoomsPlan(G.Strict):
    plan: PlanConfig
    room: list[Room]
    loads: Loads
    emitters: Emitters
    design: Design
    heat_map: HeatMap
    air: Air

    @model_validator(mode="after")
    def _cover_with(self):
        c = self.design.view.cover_with
        t = self.emitters.types.get(c.type)
        if (
            not t
            or t.basis != "edr_table"
            or c.height_in not in self.emitters.edr_per_section[t.table].get(c.count, {})
        ):
            raise ValueError("design.view.cover_with names a section size the EDR tables do not have")
        return self

    @model_validator(mode="after")
    def _rooms(self):
        seen = set()
        for r in self.room:
            if (r.phase, r.id) in seen:
                raise ValueError(f"room {r.id} appears twice in {r.phase}")
            seen.add((r.phase, r.id))
            if r.radiant and r.radiant not in self.emitters.radiant:
                raise ValueError(f"room {r.id}: radiant product {r.radiant!r} is not in [emitters.radiant]")
        return self

    @model_validator(mode="after")
    def _cover(self):
        """The rooms of a floor meet without gaps or overlaps, so every interior square foot has a temperature."""
        from shapely.ops import unary_union

        for phase, level in sorted({(r.phase, r.level) for r in self.room}):
            shapes = [outline(r) for r in self.room if (r.phase, r.level) == (phase, level)]
            whole = unary_union(shapes)
            overlap = sum(p.area for p in shapes) - whole.area
            if overlap > COVER_TOLERANCE_FT2:
                raise ValueError(f"{phase}, level {level}: rooms overlap by {overlap:.1f} ft²")
            closed = whole.buffer(GAP_FT, join_style="mitre").buffer(-GAP_FT, join_style="mitre")
            if closed.area - whole.area > COVER_TOLERANCE_FT2 or whole.geom_type != "Polygon" or whole.interiors:
                raise ValueError(
                    f"{phase}, level {level}: {closed.area - whole.area:.1f} ft² between rooms belongs to no room"
                )
        return self


def load(path: str | pathlib.Path = DEFAULT_PATH) -> RoomsPlan:
    return RoomsPlan.model_validate(tomllib.loads(pathlib.Path(path).read_text()))


# ------------------------------------------------------------------------------------------------- rooms
def outline(room: Room):
    from shapely.geometry import box
    from shapely.ops import unary_union

    return unary_union([box(*r) for r in room.rects_ft])


def owner(rooms: list[Room], level: int, side: str, plane_ft: float, u_ft: float) -> str | None:
    """The room behind a point on an outer wall: of the rooms that reach that far along the wall, the one whose edge
    on that side lies nearest. None for a wall with no room behind it, such as a gable end over the eaves."""
    across = side in ("front", "back")
    best = None
    for r in rooms:
        for x0, d0, x1, d1 in r.rects_ft if r.level == level else ():
            lo, hi = (x0, x1) if across else (d0, d1)
            if not lo - CORNER_FT <= u_ft <= hi + CORNER_FT:
                continue
            beside = max(lo - u_ft, u_ft - hi, 0.0)
            away = abs(plane_ft - {"front": d0, "back": d1, "left": x0, "right": x1}[side])
            if away <= WALL_REACH_FT and (best is None or beside + away < best[0]):
                best = (beside + away, r.id)
    return best and best[1]


def heat_grid(plan: RoomsPlan, phase: str, drawing: dict, openings: list) -> dict:
    """The cells the heat map is solved on. Per level: rows from the street back, one character per cell naming its
    room by position in `rooms`, and for each cell whether a wall stands before the next cell to the right and the next
    one back: OPEN, PARTITION, or OUTER for an outer wall and the windows and doors in it."""
    from shapely.geometry import LineString, Point
    from shapely.ops import unary_union
    from shapely.prepared import prep

    rooms = [r for r in plan.room if r.phase == phase]
    cell = plan.heat_map.cell_ft
    x0, d0, x1, d1 = unary_union([outline(r) for r in rooms]).bounds
    nx, nd = int(np.ceil((x1 - x0) / cell)), int(np.ceil((d1 - d0) / cell))
    marks = "0123456789abcdefghijklmnopqrstuvwxyz"
    levels, doorways = {}, []
    for level, plate in drawing.items():
        holes = [
            LineString([_plan_point(o, 0.0), _plan_point(o, o.width_m)]).buffer(THIN_WALL_FT)
            for o in openings
            if o.kind != "passage" and plate["floor_ft"] <= o.sill_ft + o.height_m / G.M_PER_FT / 2
        ]
        inner = unary_union(
            [_filled(plate["partitions"])]
            + [LineString(_pairs(w)).buffer(THIN_WALL_FT / 2) for w in plate["drawn_walls"]]
        )
        outer = unary_union([_filled(plate["walls"])] + holes)
        here = {marks[i]: outline(r) for i, r in enumerate(rooms) if str(r.level) == level and not r.attic}
        within = {m: prep(inner.intersection(shape.buffer(-EDGE_WALL_FT))) for m, shape in here.items()}
        solid = inner
        shapes, inner, outer = {m: prep(shape) for m, shape in here.items()}, prep(inner), prep(outer)
        room_at = [
            [
                next(
                    (
                        m
                        for m, shape in shapes.items()
                        if shape.contains(Point(x0 + (i + 0.5) * cell, d0 + (j + 0.5) * cell))
                    ),
                    NO_ROOM,
                )
                for i in range(nx)
            ]
            for j in range(nd)
        ]

        def wall(i, j, di, dj):
            """What stands between a cell and the next one along (di, dj)."""
            if i + di >= nx or j + dj >= nd or NO_ROOM in (room_at[j][i], room_at[j + dj][i + di]):
                return OUTER
            a, b = room_at[j][i], room_at[j + dj][i + di]
            x, d, reach = (
                x0 + (i + 0.5 + di / 2) * cell,
                d0 + (j + 0.5 + dj / 2) * cell,
                cell * (0.5 if a == b else CROSSING_CELLS),
            )
            line = LineString([(x - di * reach, d - dj * reach), (x + di * reach, d + dj * reach)])
            if a == b:
                return PARTITION if within[a].intersects(line) else OPEN
            return OUTER if outer.intersects(line) else PARTITION if inner.intersects(line) else OPEN

        faces = dict(
            right=[[wall(i, j, 1, 0) for i in range(nx)] for j in range(nd)],
            back=[[wall(i, j, 0, 1) for i in range(nx)] for j in range(nd)],
        )
        doorways += _doorways(level, room_at, faces, rooms, marks, solid, (x0, d0, cell), plan.plan)
        levels[level] = dict(
            rooms=["".join(row) for row in room_at],
            right=["".join(row) for row in faces["right"]],
            back=["".join(row) for row in faces["back"]],
        )
    return dict(
        x0_ft=round(x0, PLAN_DECIMALS), d0_ft=round(d0, PLAN_DECIMALS), cell_ft=cell, levels=levels, doorways=doorways
    )


def _doorways(level: str, room_at, faces, rooms: list[Room], marks: str, solid, frame, rules: PlanConfig) -> list[dict]:
    """Runs of open faces between two rooms, as doorways. Their faces become partition in the grid, so a closed door is
    a wall and an open one adds its airflow on top; a gap too narrow for a doorway stays closed."""
    x0, d0, cell = frame
    runs: dict[tuple, list[list[int]]] = {}
    for axis, (di, dj) in (("right", (1, 0)), ("back", (0, 1))):
        for j, row in enumerate(faces[axis]):
            for i, face in enumerate(row):
                if face != OPEN or room_at[j][i] == room_at[j + dj][i + di]:
                    continue
                row[i] = PARTITION
                along, across = (j, i) if axis == "right" else (i, j)
                here = runs.setdefault((axis, across, room_at[j][i], room_at[j + dj][i + di]), [])
                if here and here[-1][-1] == along - 1:
                    here[-1].append(along)
                else:
                    here.append([along])
    out = []
    walled = [set(pair) for pair in rules.no_doorway]
    for (axis, across, a, b), pieces in runs.items():
        sides = [rooms[marks.index(a)], rooms[marks.index(b)]]
        ids = [r.id for r in sides]
        for piece in pieces:
            start, end = piece[0], piece[-1] + 1
            at = (x0 if axis == "right" else d0) + (across + 1) * cell
            base = d0 if axis == "right" else x0
            point = (lambda u: (at, u)) if axis == "right" else (lambda u: (u, at))
            lo, hi = _shared_edge(sides, axis)
            line = _clear_width(
                [point(max(lo, base + (start - 1) * cell)), point(min(hi, base + (end + 1) * cell))],
                point(base + (start + end) / 2 * cell),
                solid,
            )
            width = min(
                line.length, (end - start + 1) * cell
            )  # past the last open face only by the part of a cell the wall leaves
            if (end - start) * cell < MIN_OPENING_FT or set(ids) in walled:
                continue
            out.append(
                dict(
                    rooms=ids,
                    closed=any(r.use in rules.closed_uses for r in sides),
                    level=int(level),
                    axis=axis,
                    across=across,
                    start=start,
                    count=end - start,
                    width_ft=round(width, PLAN_DECIMALS),
                    line_ft=_flat(line.coords),
                )
            )
    return out


def _shared_edge(sides: list[Room], axis: str) -> tuple[float, float]:
    """How far two rooms run side by side, so a doorway does not reach past either into an outer wall."""
    ends = [(d0, d1) if axis == "right" else (x0, x1) for x0, d0, x1, d1 in (outline(r).bounds for r in sides)]
    return max(a for a, _ in ends), min(b for _, b in ends)


def _clear_width(ends, middle, solid):
    """The part of a line across a doorway that no wall covers: the piece at its middle."""
    from shapely.geometry import LineString, Point

    free = LineString(ends).difference(solid)
    return min(getattr(free, "geoms", [free]), key=lambda piece: piece.distance(Point(middle)))


def _pairs(flat):
    return list(zip(flat[::2], flat[1::2]))


def _plan_point(o, along_m: float) -> tuple[float, float]:
    p = np.array(o.origin) + np.array(o.along) * along_m
    return float(p[0] / G.M_PER_FT), float(-p[2] / G.M_PER_FT)


# --------------------------------------------------------------------------------------------- under the attic
@dataclasses.dataclass(frozen=True)
class Ceiling:
    """The part of a room's ceiling under one kind of attic cover, by its name in [attic]."""

    room: str
    cover: str
    area_ft2: float


@dataclasses.dataclass(frozen=True)
class KneeWall:
    """A stretch of a second-floor room's edge with attic behind it instead of an outer wall."""

    room: str
    cover: str
    level: int
    side: str
    plane_ft: float
    u0_ft: float
    u1_ft: float
    area_ft2: float


@dataclasses.dataclass(frozen=True)
class Enclosure:
    ceilings: list[Ceiling]
    footprint_ft2: dict[str, float]  # attic space → ft² of house under its roof
    knee_walls: list[KneeWall]
    open_floors: dict[str, float]  # room → ft² of floor over the porch void, in a heated sunroom
    first_floor: dict[str, float]  # room → ft² of floor over the basement
    volume_ft3: float  # air in the heated house's rooms


_ENCLOSURES: dict[tuple, Enclosure] = {}


def enclosure(hm: G.HouseModel, phase: str, config_path=G.DEFAULT_PATH, plan_path=DEFAULT_PATH) -> Enclosure:
    """What of the rooms faces the attic: the whole ceiling of a room on the top floor and, below it, the part with no room
    above; and the edges of top-floor rooms that no outer wall stands behind. The attic itself and an unheated sunroom,
    which has its own roof, are not counted."""
    from shapely.geometry import LineString, Point, box
    from shapely.ops import unary_union

    b, text = G.building(hm, phase, config_path), pathlib.Path(plan_path).read_text()
    key = (id(b), text)
    if key in _ENCLOSURES:
        return _ENCLOSURES[key]
    plan, sun = load(plan_path), hm.sunroom
    porch = box(sun.left_ft, 0.0, sun.right_ft, sun.depth_ft)
    rooms = [
        r
        for r in plan.room
        if r.phase == phase and not r.attic and (sun.heated[phase] or not porch.contains(outline(r).centroid))
    ]
    height, top = plan.loads.ceiling_height_ft, max(LEVELS)
    above = {level: unary_union([outline(r) for r in rooms if r.level > level]) for level in LEVELS}
    spaces = {
        a.id: box(x0, a.d_ft[0], x1, a.d_ft[1])
        for x0, _, x1, _ in [unary_union([outline(r) for r in plan.room]).buffer(WALL_REACH_FT).bounds]
        for a in hm.attic.space
    }
    ceilings = []
    for r in rooms:
        left = outline(r).difference(above[r.level])
        for p in (p for p in hm.attic.patch if p.level == r.level):
            ceilings.append(Ceiling(r.id, p.name, float(left.intersection(box(*p.rect_ft)).area)))
            left = left.difference(box(*p.rect_ft))
        ceilings += [Ceiling(r.id, a.name, float(left.intersection(spaces[a.id]).area)) for a in hm.attic.space]
    ceilings = [c for c in ceilings if c.area_ft2 > MIN_AREA_FT2]
    (cx, cz), (width, length) = b.roof["centre_xz"], b.roof["shell_m"]
    shell = box(*(v / G.M_PER_FT for v in (cx - width / 2, -cz - length / 2, cx + width / 2, -cz + length / 2)))
    house = unary_union([shell, porch]) if sun.heated[phase] else shell
    drawing = plan_drawing(hm, plan, phase, config_path)[str(top)]
    windows = [
        LineString([_plan_point(o, 0.0), _plan_point(o, o.width_m)])
        for o in b.openings
        if o.sill_ft >= b.second_floor_ft
    ]
    walls = unary_union([_filled(drawing["walls"]), *windows]).buffer(WALL_REACH_FT)
    bare = above[top - 1].boundary.difference(walls)
    knee = []
    for r in (r for r in rooms if r.level == top):
        for x0, d0, x1, d1 in r.rects_ft:
            for side, line in dict(
                front=((x0, d0), (x1, d0)),
                back=((x0, d1), (x1, d1)),
                left=((x0, d0), (x0, d1)),
                right=((x1, d0), (x1, d1)),
            ).items():
                piece = LineString(line).intersection(bare.buffer(THIN_WALL_FT))
                across = side in ("front", "back")
                for g in getattr(piece, "geoms", [piece]):
                    if g.length < MIN_KNEE_FT:
                        continue
                    gx0, gd0, gx1, gd1 = g.bounds
                    lo, hi = (gx0, gx1) if across else (gd0, gd1)
                    mid, out = (
                        (lo + hi) / 2,
                        line[0][1 if across else 0] + (WALL_REACH_FT / 2) * (1 if side in ("back", "right") else -1),
                    )
                    behind = Point((mid, out) if across else (out, mid))
                    cover = next(
                        a.name
                        for a in hm.attic.space
                        if spaces[a.id].buffer(WALL_REACH_FT, join_style="mitre").contains(behind)
                        and a.d_ft[0] <= behind.y < a.d_ft[1]
                    )
                    knee.append(
                        KneeWall(
                            r.id,
                            cover,
                            r.level,
                            side,
                            line[0][1 if across else 0],
                            lo,
                            hi,
                            (hi - lo) * height[str(r.level)],
                        )
                    )
    volume = sum(float(outline(r).area) * height[str(r.level)] for r in rooms)
    _ENCLOSURES[key] = Enclosure(
        ceilings,
        {k: float(house.intersection(v).area) for k, v in spaces.items()},
        knee,
        {r.id: float(outline(r).area) for r in rooms if porch.contains(outline(r).centroid) and r.level == min(LEVELS)},
        {
            r.id: float(outline(r).area)
            for r in rooms
            if not porch.contains(outline(r).centroid) and r.level == min(LEVELS)
        },
        volume,
    )
    return _ENCLOSURES[key]


def _filled(rings):
    from shapely.geometry import Polygon
    from shapely.ops import unary_union

    return unary_union([Polygon(_pairs(p[0]), [_pairs(h) for h in p[1:]]) for p in rings])


# ----------------------------------------------------------------------------------------------- drawing
def _to_ft(points3d: np.ndarray) -> np.ndarray:
    return np.column_stack([points3d[:, 0] / G.M_PER_FT, -points3d[:, 2] / G.M_PER_FT])


def _section_polygons(meshes, height_ft: float):
    """Closed outlines where a horizontal plane at height_ft cuts the meshes, as shapely polygons with holes. Each
    mesh is cut on its own: a wall layer is a closed solid, so its cut is a ring, and rings from different layers
    would confuse the inside-outside test if cut together."""
    import trimesh
    from shapely.ops import unary_union

    polys = []
    for mesh in meshes:
        cut = mesh.section(plane_origin=[0.0, height_ft * G.M_PER_FT, 0.0], plane_normal=[0.0, 1.0, 0.0])
        if cut is None:
            continue
        flat = trimesh.path.Path2D(entities=cut.entities.copy(), vertices=_to_ft(cut.vertices))
        polys += [p for p in flat.polygons_full if p.area > MIN_AREA_FT2]
    return unary_union(polys) if polys else None


def _section_lines(meshes, height_ft: float) -> list[list[float]]:
    import trimesh

    if not meshes:
        return []
    cut = trimesh.util.concatenate(meshes).section(
        plane_origin=[0.0, height_ft * G.M_PER_FT, 0.0], plane_normal=[0.0, 1.0, 0.0]
    )
    if cut is None:
        return []
    return [_flat(_to_ft(d)) for d in cut.discrete if len(d) > 1]


def _flat(points) -> list[float]:
    return [round(float(v), PLAN_DECIMALS) for p in points for v in p]


def _rings(geom) -> list[list[list[float]]]:
    """Polygons as lists of rings (exterior first), each ring a flat [x, d, x, d, ...] list."""
    if geom is None or geom.is_empty:
        return []
    geom = geom.simplify(SIMPLIFY_FT)
    polys = list(geom.geoms) if hasattr(geom, "geoms") else [geom]
    return [[_flat(p.exterior.coords)] + [_flat(i.coords) for i in p.interiors] for p in polys if p.area > MIN_AREA_FT2]


def _cut_doors(walls, doors) -> list[list[float]]:
    from shapely.geometry import LineString
    from shapely.ops import unary_union

    gaps = unary_union([LineString([d[:2], d[2:]]).buffer(THIN_WALL_FT, cap_style="flat") for d in doors])
    left = [LineString(w).difference(gaps) for w in walls]
    return [_flat(line.coords) for g in left for line in getattr(g, "geoms", [g])]


def _flight(rect) -> list[list[float]]:
    x0, d0, x1, d1 = rect
    return [[x0, d0, x1, d0, x1, d1, x0, d1, x0, d0]]


def _treads(rect, tread_ft: float) -> list[list[float]]:
    """Tread lines across a flight that climbs along x."""
    x0, d0, x1, d1 = rect
    return [_flat([(x, d0), (x, d1)]) for x in np.arange(x1 - tread_ft, x0, -tread_ft)]


def _in_band(geom, band):
    from shapely.geometry import box

    return None if geom is None else geom.intersection(box(-BAND_REACH_FT, band[0], BAND_REACH_FT, band[1]))


def _hull(meshes, lo_ft: float, hi_ft: float):
    """Footprint of the stair treads between two heights: the hull of each connected piece, so an L-shaped stair
    keeps its turn."""
    from shapely.geometry import MultiPoint
    from shapely.ops import unary_union

    hulls = []
    for mesh in meshes:
        for m in mesh.split(only_watertight=False):
            v = m.vertices[(m.vertices[:, 1] >= lo_ft * G.M_PER_FT) & (m.vertices[:, 1] <= hi_ft * G.M_PER_FT)]
            if len(v) >= MIN_HULL_POINTS:
                hulls.append(MultiPoint(_to_ft(v)).convex_hull)
    return unary_union(hulls) if hulls else None


def plan_drawing(hm: G.HouseModel, plan: RoomsPlan, phase: str, config_path=G.DEFAULT_PATH) -> dict:
    """Each floor of one phase cut plan_cut_above_floor_ft above the floor: walls and partitions as filled
    polygons, glass and fixtures as lines, stairs as outlines."""
    b = G.building(hm, phase, config_path)
    own_interior = bool(b.node_meshes(PARTITION_NODE))
    inside = b if own_interior else G.building(hm, "renovated", config_path)
    floors = {1: b.first_floor_ft, 2: b.second_floor_ft}
    walls_meshes = [m for prefix in WALL_NODES for m in b.node_meshes(prefix)]
    glass_meshes = b.node_meshes(GLASS_NODE)
    out = {}
    for level, floor in floors.items():
        cut = floor + plan.plan.cut_above_floor_ft
        below = floors.get(level - 1)
        low = floor + plan.plan.fixtures_above_floor_ft
        walls = _section_polygons(walls_meshes, cut)
        partitions = _section_polygons(inside.node_meshes(PARTITION_NODE), cut)
        fixture_meshes = [
            m
            for name in inside.scene.graph.nodes_geometry
            if any(k in name for k in plan.plan.fixtures)
            for m in inside.node_meshes(name)
        ]
        stair_meshes = [m for name in plan.plan.stairs for m in inside.node_meshes(name)]
        fixtures = _section_lines(fixture_meshes, low)
        drawn = [s.rect_ft for s in plan.plan.stair if s.level == level]
        stairs = (
            None if drawn else _hull(stair_meshes, floor - (floor - below) / 2 if below is not None else floor, cut)
        )
        removed = []
        if not own_interior:
            bands = [r.d_ft for r in plan.plan.retained if r.level == level]
            from shapely.ops import unary_union

            keep = lambda g: unary_union([_in_band(g, band) for band in bands]) if g is not None and bands else None
            partitions = keep(partitions)
            fixtures = [f for f in fixtures if any(band[0] <= v <= band[1] for band in bands for v in f[1::2])]
            removed = _cut_doors(
                [w.points for w in plan.plan.removed_walls if w.level == level],
                [d.line_ft for d in plan.plan.removed_doors if d.level == level],
            )
        out[str(level)] = dict(
            floor_ft=round(floor, PLAN_DECIMALS),
            cut_ft=round(cut, PLAN_DECIMALS),
            walls=_rings(walls),
            partitions=_rings(partitions),
            stairs=_rings(stairs) + [_flight(r) for r in drawn],
            treads=[t for r in drawn for t in _treads(r, plan.plan.stair_tread_ft)],
            glass=_section_lines(glass_meshes, cut),
            fixtures=fixtures,
            drawn_walls=removed,
        )
    return out


def rooms_for(plan: RoomsPlan, phase: str, space: Enclosure) -> list[dict]:
    """Each room with its outline as one ring, so a room made of several rectangles draws without seams, and what of its
    ceiling and walls faces the attic."""
    knee = lambda r: [
        {
            k: round(v, PLAN_DECIMALS) if isinstance(v, float) else v
            for k, v in dataclasses.asdict(w).items()
            if k not in ("room", "level")
        }
        for w in space.knee_walls
        if w.room == r.id
    ]
    return [
        r.model_dump(exclude_none=True, exclude_defaults=False)
        | dict(
            outline_ft=_flat(outline(r).exterior.coords),
            ceilings=[
                dict(cover=c.cover, area_ft2=round(c.area_ft2, PLAN_DECIMALS)) for c in space.ceilings if c.room == r.id
            ],
            knee_walls=knee(r),
            open_floor_ft2=round(space.open_floors.get(r.id, 0.0), PLAN_DECIMALS),
            basement_ft2=round(space.first_floor.get(r.id, 0.0), PLAN_DECIMALS),
        )
        for r in plan.room
        if r.phase == phase
    ]


def radiator_output(e: Emitters, rating: dict | None, mean_f: float, room_f: float) -> float | None:
    """Btu/h a rated radiator gives, or None without a size: the same rule as the page's radiatorOutput()."""
    kind = e.types.get((rating or {}).get("type"))
    if not kind:
        return None
    p, dt = e.rating_points, e.edr_mean_water_f - e.edr_room_f
    if kind.basis == "edr_table":
        rated = (
            e.edr_per_section[kind.table][str(rating["count"])][str(rating["height_in"])]
            * rating["sections"]
            * e.edr_btuh_per_ft2
        )
    elif kind.basis == "edr":
        rated = rating["edr"] * e.edr_btuh_per_ft2
    elif kind.basis == "rated_w_dt50":
        rated, dt = rating["watts_dt50"] * p.watts_to_btuh, p.dt50_mean_water_f - p.dt50_room_f
    elif kind.basis == "per_ft_180":
        rated, dt = (
            rating["btuh_per_ft"] / p.per_ft_heating_effect * rating["length_ft"],
            p.per_ft_mean_water_f - p.per_ft_room_f,
        )
    else:
        rated, dt = rating["btuh"], rating["at_mean_f"] - rating["at_room_f"]
    derate = e.derate["paint"][rating.get("paint", "plain")] * e.derate["cover"][rating.get("cover", "none")]
    return rated * derate * (max(0.0, mean_f - room_f) / dt) ** rating.get("exponent", kind.exponent)


def library(plan: RoomsPlan) -> dict:
    """What the page needs to rate emitters and size room loads, passed through unchanged."""
    return dict(
        source=plan.plan.source,
        loads=plan.loads.model_dump(),
        emitters=plan.emitters.model_dump(),
        design=plan.design.model_dump(),
        heat_map=plan.heat_map.model_dump(),
    )
