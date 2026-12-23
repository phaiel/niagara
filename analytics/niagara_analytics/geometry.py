"""House geometry from the 3D model: openings, envelope heat loss and solar gain per window and zone.

Inputs are the model exported per phase in house_model/<phase>/ (a GLB plus the opening, wall-layer and
geometry-check schedules) and config/house_model.toml (orientation, site, layer R-values, unknowns as named
options, surroundings and the window-to-zone map).

Methods and libraries:
- Wall U-values: the ASHRAE parallel-path method over the model's layers and the configured R-values.
- The unheated sunroom: the ISO 13789 adjustment factor b = H_ue / (H_iu + H_ue), where H_iu is the heat
  transfer from the house into the sunroom and H_ue from the sunroom to outdoors.
- The basement, which the export doesn't contain below grade: inside the heated envelope, with the ISO 13370
  heated-basement method for the walls and floor below grade (steady state, so it describes heat flow over
  months, not hours) and an ordinary wall U-value for the strip between grade and the first floor.
- Sun position, irradiance on each facade and the glass's response to incidence angle: pvlib.
- Shading by the house itself and by neighbouring buildings: ray casting with trimesh (Embree when installed).

Model frame: metres, y up, the street face at z = 0 with outward normal +z and the left wall at x = 0, where
left and right are as seen from the street. The opening schedule is in feet: for the front and back, "plane"
is the depth from the street face and "u" runs along x; for the sides, "plane" is x and "u" is the depth from
the street face; "z" is the sill height above grade.
"""
from __future__ import annotations
import dataclasses
import functools
import json
import math
import pathlib
import tomllib
from typing import Literal
import numpy as np
import pandas as pd
from pydantic import BaseModel, ConfigDict, Field, model_validator

DEFAULT_PATH = pathlib.Path(__file__).resolve().parents[1] / "config" / "house_model.toml"
M_PER_FT = 0.3048
M2_PER_FT2 = M_PER_FT ** 2
BTUH_PER_W = 3.412142
AIR_BTU_PER_FT3_F = 0.018            # volumetric heat capacity of air at standard conditions
RIGHT_ANGLE_DEG = 90.0
FULL_TURN_DEG = 360.0
MINUTES_PER_HOUR = 60
F_PER_K = 1.8
R_SI_PER_R_US = 0.17611              # m²·K/W per hr·ft²·°F/Btu; the same factor takes U in W/m²·K to Btu/h·ft²·°F
ISO13370_INSULATED_FLOOR = 0.457     # coefficient of B′ in ISO 13370's equation for well-insulated floors
PLANE_TOLERANCE_FT = 0.1             # schedule positions are given to about an inch
GLB, OPENINGS, WALL_LAYERS, GEOMETRY_CHECKS = "niagara-rebuilt.glb", "opening-schedule.json", "wall-layers.json", "geometry-checks.json"
ROOF_NODE_PREFIX = "Resolved roof"
MAIN_WALLS_NODE = "Masonry - Outer brick wythe"   # the brick shell, the same in both phases

OUTDOORS, HOUSE_SUNROOM, SUNROOM_OUTDOORS, INTERIOR, BASEMENT = "outdoors", "house_sunroom", "sunroom_outdoors", "interior", "basement"
BOUNDARY_LABELS = {"House to outdoors": OUTDOORS, "House to unheated sunroom": HOUSE_SUNROOM, "Unheated sunroom to outdoors": SUNROOM_OUTDOORS}
SIDES = ("front", "right", "back", "left")
NORMALS = {"front": (0, 0, 1), "right": (1, 0, 0), "back": (0, 0, -1), "left": (-1, 0, 0)}
SIDE_OFFSET_DEG = {"front": 0.0, "right": -RIGHT_ANGLE_DEG, "back": 2 * RIGHT_ANGLE_DEG, "left": RIGHT_ANGLE_DEG}


# ----------------------------------------------------------------------------------------------- config
class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Site(Strict):
    model_dir: str
    front_azimuth_deg: float = Field(ge=0, lt=FULL_TURN_DEG)
    latitude_deg: float = Field(ge=-RIGHT_ANGLE_DEG, le=RIGHT_ANGLE_DEG)
    longitude_deg: float = Field(ge=-FULL_TURN_DEG / 2, le=FULL_TURN_DEG / 2)
    ground_albedo: float = Field(ge=0, le=1)


class Phase(Strict):
    installed: str
    compare: list[str]


class Scenario(Strict):
    existing_cavity: str
    windows: str
    basement_insulation: str
    foundation_wall: str
    basement_depth_ft: str


class LayerUse(Strict):
    layer: str
    inches: float = Field(gt=0)


class Films(Strict):
    outside_r: float = Field(gt=0)
    inside_r: float = Field(gt=0)


class Layer(Strict):
    r_per_inch: float | None = Field(default=None, gt=0)
    r: float | None = Field(default=None, gt=0)
    cavity: Literal["existing_cavity"] | None = None
    cavity_r: float | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def one_kind(self):
        if sum(v is not None for v in (self.r_per_inch, self.r, self.cavity, self.cavity_r)) != 1:
            raise ValueError("a layer gives exactly one of r_per_inch, r, cavity or cavity_r")
        return self

    @property
    def framed(self) -> bool:
        return self.cavity is not None or self.cavity_r is not None


class Framing(Strict):
    fraction: float = Field(ge=0, lt=1)
    stud_r_per_inch: float = Field(gt=0)


class WindowOption(Strict):
    u: float = Field(gt=0)
    shgc: float = Field(gt=0, lt=1)


class Unknowns(Strict):
    existing_cavity: dict[str, float]
    windows: dict[str, WindowOption]
    basement_insulation: dict[str, list[LayerUse]]
    foundation_wall: dict[str, list[LayerUse]]
    basement_depth_ft: dict[str, float]


class Basement(Strict):
    floor: list[LayerUse]
    ground_conductivity_w_per_m_k: float = Field(gt=0)
    inside_r_wall_m2k_per_w: float = Field(ge=0)
    inside_r_floor_m2k_per_w: float = Field(ge=0)
    outside_r_m2k_per_w: float = Field(ge=0)


class Doors(Strict):
    u: float = Field(gt=0)


class OpeningSettings(Strict):
    glazed_fraction: float = Field(gt=0, le=1)
    incidence_b: float = Field(ge=0)


class Sunroom(Strict):
    left_ft: float
    right_ft: float
    depth_ft: float = Field(gt=0)
    ceiling_ft: float = Field(gt=0)
    heated: dict[str, bool]
    roof_u: dict[str, float]
    floor_u: dict[str, float]
    air_changes_per_hour: dict[str, float]


class Shading(Strict):
    points_per_side: int = Field(ge=1)
    azimuth_step_deg: float = Field(gt=0)
    altitude_step_deg: float = Field(gt=0)
    surface_offset_m: float = Field(gt=0)
    include_surroundings: bool
    surroundings: str


class Weather(Strict):
    interval_minutes: int = Field(gt=0)
    label: Literal["start", "center", "end"]


class Display(Strict):
    indoor_f: float
    design_outdoor_f: float
    sun_path_dates: list[str]
    sun_path_step_minutes: int = Field(gt=0)
    plan_cut_above_floor_ft: float = Field(gt=0)
    wall_samples_per_m2: int = Field(gt=0)


class HouseModel(Strict):
    site: Site
    phase: Phase
    scenario: Scenario
    films: Films
    layers: dict[str, Layer]
    framing: Framing
    unknowns: Unknowns
    doors: Doors
    openings: OpeningSettings
    sunroom: Sunroom
    basement: Basement
    shading: Shading
    weather: Weather
    display: Display
    zones: dict[str, list[str]]

    @model_validator(mode="after")
    def consistent(self):
        phases = {self.phase.installed, *self.phase.compare}
        for name in ("heated", "roof_u", "floor_u", "air_changes_per_hour"):
            if missing := phases - set(getattr(self.sunroom, name)):
                raise ValueError(f"sunroom.{name} has no value for {sorted(missing)}")
        for name, chosen in self.scenario.model_dump().items():
            if chosen not in getattr(self.unknowns, name):
                raise ValueError(f"scenario.{name} {chosen!r} is not one of the options in [unknowns.{name}]")
        stacks = [*self.basement.floor, *(u for v in self.unknowns.basement_insulation.values() for u in v),
                  *(u for v in self.unknowns.foundation_wall.values() for u in v)]
        if missing := sorted({u.layer for u in stacks} - set(self.layers)):
            raise ValueError(f"layers with no R-value in [layers]: {missing}")
        if min(self.unknowns.basement_depth_ft.values()) <= 0:
            raise ValueError("basement depths must be below grade (positive)")
        return self


def load(path: str | pathlib.Path = DEFAULT_PATH, **overrides) -> HouseModel:
    """Read and validate house_model.toml; overrides replace keys section by section."""
    data = tomllib.loads(pathlib.Path(path).read_text())
    for section, values in overrides.items():
        data[section] = {**data.get(section, {}), **values} if isinstance(values, dict) else values
    return HouseModel.model_validate(data)


def model_root(cfg: HouseModel, config_path: str | pathlib.Path = DEFAULT_PATH) -> pathlib.Path:
    return (pathlib.Path(config_path).resolve().parent / cfg.site.model_dir).resolve()


def facade_azimuths(cfg: HouseModel) -> dict[str, float]:
    """Compass bearing each side faces, clockwise from true north."""
    return {s: (cfg.site.front_azimuth_deg + SIDE_OFFSET_DEG[s]) % FULL_TURN_DEG for s in SIDES}


def enu_to_model(cfg: HouseModel, east, north, up):
    """Rotate east/north/up vectors into the model frame (x right, y up, z toward the street)."""
    phi = math.radians(cfg.site.front_azimuth_deg)
    east, north = np.asarray(east, float), np.asarray(north, float)
    return np.stack([north * math.sin(phi) - east * math.cos(phi), np.broadcast_to(up, east.shape), east * math.sin(phi) + north * math.cos(phi)], axis=-1)


def sun_direction(cfg: HouseModel, altitude_deg, azimuth_deg):
    """Unit vector toward the sun in the model frame."""
    alt, az = np.radians(altitude_deg), np.radians(azimuth_deg)
    return enu_to_model(cfg, np.cos(alt) * np.sin(az), np.cos(alt) * np.cos(az), np.sin(alt))


# --------------------------------------------------------------------------------------------- the model
@dataclasses.dataclass(frozen=True)
class Opening:
    name: str
    side: str
    kind: str                 # window | door | passage
    boundary: str             # outdoors | house_sunroom | sunroom_outdoors | interior | basement
    area_ft2: float
    sill_ft: float
    origin: tuple             # lower corner on the wall's outer plane, model metres
    along: tuple              # unit vector along the width
    width_m: float
    height_m: float

    @property
    def normal(self):
        return np.array(NORMALS[self.side], float)


@dataclasses.dataclass(frozen=True)
class Component:
    name: str
    boundary: str
    ua: float                 # Btu/h·°F
    area_ft2: float | None = None
    u: float | None = None
    side: str | None = None


def _boundary(o: dict, sun: Sunroom, heated: bool, first_floor_ft: float) -> str:
    if o["type"] == "passage":
        return INTERIOR
    if o["z"] + o["h"] <= first_floor_ft:
        return BASEMENT
    tol = PLANE_TOLERANCE_FT
    within = lambda a, b: a >= sun.left_ft - tol and b <= sun.right_ft + tol
    low = o["z"] < first_floor_ft + sun.ceiling_ft
    shell = low and ((o["side"] == "front" and o["plane"] < sun.depth_ft - tol and within(o["u"], o["u"] + o["w"]))
                     or (o["side"] in ("left", "right") and within(o["plane"], o["plane"]) and o["u"] + o["w"] <= sun.depth_ft + tol))
    divider = low and o["side"] == "front" and abs(o["plane"] - sun.depth_ft) <= tol and within(o["u"], o["u"] + o["w"])
    if shell:
        return OUTDOORS if heated else SUNROOM_OUTDOORS
    if divider:
        return INTERIOR if heated else HOUSE_SUNROOM
    return OUTDOORS


def _rectangle(o: dict):
    plane, u, z = (o[k] * M_PER_FT for k in ("plane", "u", "z"))
    if o["side"] in ("front", "back"):
        return (u, z, -plane), (1.0, 0.0, 0.0)
    return (plane, z, -u), (0.0, 0.0, -1.0)


class Building:
    """One phase of the house as exported: openings, wall layers and areas, and the 3D mesh."""

    def __init__(self, cfg: HouseModel, phase: str, root: pathlib.Path):
        self.cfg, self.phase, self.folder = cfg, phase, root / phase
        read = lambda name: json.loads((self.folder / name).read_text())
        checks = read(GEOMETRY_CHECKS)["parameters"]
        self.first_floor_ft = checks["first_floor_ft"]
        self.second_floor_ft = checks["second_floor_ft"]
        self.masonry_wall_ft = checks["masonry_wall_ft"]
        heated = cfg.sunroom.heated[phase]
        self.openings = [Opening(o["name"], o["side"], o["type"], _boundary(o, cfg.sunroom, heated, self.first_floor_ft),
                                 o["w"] * o["h"], o["z"], *_rectangle(o), o["w"] * M_PER_FT, o["h"] * M_PER_FT)
                         for o in read(OPENINGS)]
        self.wall_layers: dict[str, list[tuple[str, float]]] = {}
        self.wall_areas: dict[str, dict[tuple[str, str], float]] = {}
        for layer in read(WALL_LAYERS)["layers"]:
            self.wall_layers.setdefault(layer["system"], []).append((layer["layer"], layer["inches"]))
            for label, area in layer["boundary_ft2"].items():
                boundary, side = (s.strip() for s in label.split("/"))
                self.wall_areas.setdefault(layer["system"], {})[(BOUNDARY_LABELS[boundary], side.lower())] = area

    @functools.cached_property
    def scene(self):
        import trimesh
        return trimesh.load(self.folder / GLB, force="scene")

    def node_meshes(self, prefix: str = ""):
        out = []
        for name in self.scene.graph.nodes_geometry:
            if name.startswith(prefix):
                transform, geometry = self.scene.graph[name]
                out.append(self.scene.geometry[geometry].copy().apply_transform(transform))
        return out

    @functools.cached_property
    def mesh(self):
        import trimesh
        return trimesh.util.concatenate(self.node_meshes())

    @functools.cached_property
    def roof(self) -> dict:
        """Eave and ridge heights above grade from the roof meshes, and the centre (x, z) of the brick shell,
        which is the main block whose roof the county footprints outline."""
        import trimesh
        top = trimesh.util.concatenate(self.node_meshes(ROOF_NODE_PREFIX)).bounds
        shell = trimesh.util.concatenate(self.node_meshes(MAIN_WALLS_NODE)).bounds
        return dict(eave_m=float(top[0, 1]), ridge_m=float(top[1, 1]),
                    centre_xz=(float(shell[:, 0].mean()), float(shell[:, 2].mean())),
                    shell_m=(float(np.ptp(shell[:, 0])), float(np.ptp(shell[:, 2]))))


_BUILDINGS: dict[tuple[str, str, str], Building] = {}
_SHADING: dict[tuple[str, str, str], "ShadingTable"] = {}


def building(cfg: HouseModel, phase: str | None = None, config_path=DEFAULT_PATH) -> Building:
    """The exported model of one phase, read once per configuration."""
    phase = phase or cfg.phase.installed
    root = model_root(cfg, config_path)
    key = (cfg.model_dump_json(), phase, str(root))
    if key not in _BUILDINGS:
        _BUILDINGS[key] = Building(cfg, phase, root)
    return _BUILDINGS[key]


# ------------------------------------------------------------------------------------- envelope heat loss
def chosen(cfg: HouseModel, **options) -> dict[str, str]:
    """The scenario: the base case from [scenario], with any unknown set to another of its options."""
    return {**cfg.scenario.model_dump(), **{k: v for k, v in options.items() if v is not None}}


def _paths(cfg: HouseModel, layers: list[tuple[str, float]], choice: dict) -> tuple[float, float, bool]:
    """Series R of a layer stack, without air films, through the studs and through the cavities."""
    stud = cavity = 0.0
    framed = False
    for name, inches in layers:
        spec = cfg.layers[name]
        if spec.r_per_inch is not None or spec.r is not None:
            r = spec.r_per_inch * inches if spec.r_per_inch is not None else spec.r
            stud, cavity = stud + r, cavity + r
        else:
            framed = True
            stud += cfg.framing.stud_r_per_inch * inches
            cavity += spec.cavity_r if spec.cavity_r is not None else getattr(cfg.unknowns, spec.cavity)[choice[spec.cavity]]
    return stud, cavity, framed


def wall_u(cfg: HouseModel, layers: list[tuple[str, float]], choice: dict | None = None) -> float:
    """U-value of a wall by the parallel-path method: a framed layer is stud over `framing.fraction` of the
    wall and cavity fill elsewhere; every other layer is in series in both paths, with both air films."""
    stud, cavity, framed = _paths(cfg, layers, choice or chosen(cfg))
    films = cfg.films.outside_r + cfg.films.inside_r
    if not framed:
        return 1 / (films + cavity)
    f = cfg.framing.fraction
    return f / (films + stud) + (1 - f) / (films + cavity)


def layers_r(cfg: HouseModel, layers: list[tuple[str, float]], choice: dict | None = None) -> float:
    """R of a layer stack without air films, the parallel paths combined into one value."""
    stud, cavity, framed = _paths(cfg, layers, choice or chosen(cfg))
    f = cfg.framing.fraction if framed else 0.0
    return 1 / (f / stud + (1 - f) / cavity) if framed else cavity


def basement_components(cfg: HouseModel, b: Building, choice: dict) -> list[Component]:
    """The basement under the brick shell, inside the heated envelope. Below grade, ISO 13370's heated-basement
    method (clause 9.3 of the 2007 edition): with B′ = A / (P/2), floor equivalent thickness
    d_t = w + λ(R_si + R_f + R_se) and wall equivalent thickness d_w = λ(R_si + R_w + R_se),
      floor  U_bf = 2λ / (πB′ + d_t + z/2) · ln(πB′ / (d_t + z/2) + 1)  if d_t + z/2 < B′, else λ / (0.457B′ + d_t + z/2)
      walls  U_bw = 2λ / (πz) · (1 + 0.5·d_t / (d_t + z)) · ln(z / d_w + 1), with d_w in place of d_t when d_w < d_t.
    Between grade and the first floor, the foundation is an ordinary wall to outdoor air."""
    g = cfg.basement
    lam = g.ground_conductivity_w_per_m_k
    width, length = b.roof["shell_m"]
    area, perimeter = width * length, 2 * (width + length)
    z = cfg.unknowns.basement_depth_ft[choice["basement_depth_ft"]] * M_PER_FT
    wall = [(u.layer, u.inches) for u in cfg.unknowns.foundation_wall[choice["foundation_wall"]]
            + cfg.unknowns.basement_insulation[choice["basement_insulation"]]]
    floor = [(u.layer, u.inches) for u in g.floor]
    d_t = b.masonry_wall_ft * M_PER_FT + lam * (g.inside_r_floor_m2k_per_w + layers_r(cfg, floor, choice) * R_SI_PER_R_US + g.outside_r_m2k_per_w)
    d_w = lam * (g.inside_r_wall_m2k_per_w + layers_r(cfg, wall, choice) * R_SI_PER_R_US + g.outside_r_m2k_per_w)
    b_dim = area / (perimeter / 2)
    if d_t + z / 2 < b_dim:
        u_floor = 2 * lam / (math.pi * b_dim + d_t + z / 2) * math.log(math.pi * b_dim / (d_t + z / 2) + 1)
    else:
        u_floor = lam / (ISO13370_INSULATED_FLOOR * b_dim + d_t + z / 2)
    d = min(d_t, d_w)
    u_wall = 2 * lam / (math.pi * z) * (1 + 0.5 * d / (d + z)) * math.log(z / d_w + 1)
    to_us = BTUH_PER_W / F_PER_K                                    # W/K → Btu/h·°F
    strip_ft = b.first_floor_ft
    cut = sum(max(0.0, min(o.sill_ft + o.height_m / M_PER_FT, strip_ft) - max(o.sill_ft, 0.0)) * o.width_m / M_PER_FT
              for o in b.openings if o.kind != "passage")
    above = perimeter / M_PER_FT * strip_ft - cut
    u_above = wall_u(cfg, wall, choice)
    return [Component("basement walls above grade", OUTDOORS, above * u_above, above, u_above),
            Component("basement walls below grade", OUTDOORS, z * perimeter * u_wall * to_us, z * perimeter / M2_PER_FT2, u_wall * R_SI_PER_R_US),
            Component("basement floor", OUTDOORS, area * u_floor * to_us, area / M2_PER_FT2, u_floor * R_SI_PER_R_US)]


def components(cfg: HouseModel, phase: str, config_path=DEFAULT_PATH, **options) -> list[Component]:
    """Every heat path of the above-grade walls, windows, doors, the sunroom and the basement, for one phase.
    `options` sets unknowns away from the base case, e.g. basement_insulation="spray_foam_2in". The main roof
    and the main house's air leakage are not in the model's schedules and are left out."""
    b = building(cfg, phase, config_path)
    choice = chosen(cfg, **options)
    window = cfg.unknowns.windows[choice["windows"]]
    out = []
    for system, layers in b.wall_layers.items():
        u = wall_u(cfg, layers, choice)
        for (boundary, side), area in b.wall_areas.get(system, {}).items():
            name = f"{system} wall, {side}" + ("" if boundary == OUTDOORS else f" ({boundary.replace('_', ' to ')})")
            out.append(Component(name, boundary, area * u, area, u, side))
    for o in b.openings:
        if o.boundary in (OUTDOORS, HOUSE_SUNROOM, SUNROOM_OUTDOORS, BASEMENT):
            u = window.u if o.kind == "window" else cfg.doors.u
            kind = f"basement {o.kind}" if o.boundary == BASEMENT else o.kind
            out.append(Component(f"{kind}: {o.name}", OUTDOORS if o.boundary == BASEMENT else o.boundary, o.area_ft2 * u, o.area_ft2, u))
    s = cfg.sunroom
    shell = OUTDOORS if s.heated[phase] else SUNROOM_OUTDOORS
    plan = (s.right_ft - s.left_ft) * s.depth_ft
    out += [Component("sunroom roof", shell, plan * s.roof_u[phase], plan, s.roof_u[phase]),
            Component("sunroom floor", shell, plan * s.floor_u[phase], plan, s.floor_u[phase]),
            Component("sunroom air leakage", shell, s.air_changes_per_hour[phase] * plan * s.ceiling_ft * AIR_BTU_PER_FT3_F)]
    return out + basement_components(cfg, b, choice)


def heat_loss(parts: list[Component]) -> dict:
    """Totals by boundary and the house's effective heat-loss coefficient, with an unheated sunroom counted
    through its ISO 13789 adjustment factor b."""
    h = {k: sum(c.ua for c in parts if c.boundary == k) for k in (OUTDOORS, HOUSE_SUNROOM, SUNROOM_OUTDOORS)}
    b = h[SUNROOM_OUTDOORS] / (h[HOUSE_SUNROOM] + h[SUNROOM_OUTDOORS]) if h[HOUSE_SUNROOM] else 0.0
    return dict(direct=h[OUTDOORS], into_sunroom=h[HOUSE_SUNROOM], sunroom_out=h[SUNROOM_OUTDOORS], b=b,
                through_sunroom=h[HOUSE_SUNROOM] * b, total=h[OUTDOORS] + h[HOUSE_SUNROOM] * b)


def breakdown(cfg: HouseModel, phase: str, config_path=DEFAULT_PATH, **options) -> dict[str, float]:
    """Effective UA by element group (Btu/h·°F): walls by system, windows, doors, the sunroom and the basement."""
    parts = components(cfg, phase, config_path, **options)
    totals = heat_loss(parts)
    groups: dict[str, float] = {}
    for c in parts:
        if c.boundary != OUTDOORS:
            continue
        key = c.name.split(",")[0].split(":")[0]
        key = {"window": "windows", "door": "doors", "basement window": "basement windows"}.get(key, key)
        key = "sunroom roof, floor and air" if key.startswith("sunroom") else key
        groups[key] = groups.get(key, 0.0) + c.ua
    if totals["into_sunroom"]:
        groups["through the unheated sunroom"] = totals["through_sunroom"]
    groups["total"] = totals["total"]
    return groups


def compare(cfg: HouseModel, config_path=DEFAULT_PATH) -> pd.DataFrame:
    """Effective UA by element group for every phase under every option of each unknown, the others at base."""
    cases = [("base", {})]
    for name, base in cfg.scenario.model_dump().items():
        cases += [(f"{name}: {option}", {name: option}) for option in getattr(cfg.unknowns, name) if option != base]
    rows = [dict(case=label, phase=phase, **breakdown(cfg, phase, config_path, **options))
            for label, options in cases for phase in cfg.phase.compare]
    return pd.DataFrame(rows).fillna(0.0)


# --------------------------------------------------------------------------------------------- shading
def _gable_box(corners_xz: np.ndarray, eave: float, ridge: float):
    """Convex gabled box on a footprint rectangle (4 × (x, z)), ridge along the long side."""
    import trimesh
    a, b, c, d = corners_xz
    if np.linalg.norm(b - a) < np.linalg.norm(c - b):
        a, b, c, d = b, c, d, a
    ridge_ends = [(a + d) / 2, (b + c) / 2]
    pts = [(p[0], h, p[1]) for p in corners_xz for h in (0.0, eave)] + [(p[0], ridge, p[1]) for p in ridge_ends]
    return trimesh.convex.convex_hull(np.array(pts))


def surroundings_mesh(cfg: HouseModel, b: Building, config_path=DEFAULT_PATH):
    """Neighbouring buildings as gabled boxes in the model frame, or None when switched off."""
    import trimesh
    if not cfg.shading.include_surroundings:
        return None
    data = json.loads((model_root(cfg, config_path) / cfg.shading.surroundings).read_text())
    roof = b.roof
    cx, cz = roof["centre_xz"]
    boxes = []
    for bldg in data["buildings"]:
        ring = np.array(bldg["footprint"], float)
        transform, extents = trimesh.bounds.oriented_bounds_2D(ring)
        half = np.asarray(extents) / 2
        local = np.array([[-half[0], -half[1]], [half[0], -half[1]], [half[0], half[1]], [-half[0], half[1]]])
        enu = trimesh.transform_points(local, np.linalg.inv(transform))
        xyz = enu_to_model(cfg, enu[:, 0], enu[:, 1], 0.0)
        corners = np.c_[xyz[:, 0] + cx, xyz[:, 2] + cz]
        scale = bldg["relative_height"] / data["this_house_relative_height"]
        boxes.append(_gable_box(corners, roof["eave_m"] * scale, roof["ridge_m"] * scale))
    return trimesh.util.concatenate(boxes)


@dataclasses.dataclass
class ShadingTable:
    altitude_deg: np.ndarray     # grid centres
    azimuth_deg: np.ndarray
    sunlit: dict                 # opening name → (n_alt, n_az) sunlit share of the window
    sky: dict                    # opening name → share of the unobstructed sky the window still sees


def shading_table(cfg: HouseModel, phase: str | None = None, config_path=DEFAULT_PATH) -> ShadingTable:
    """Sunlit share of every window over a grid of sun positions, computed once per configuration."""
    phase = phase or cfg.phase.installed
    key = (cfg.model_dump_json(), phase, str(pathlib.Path(config_path).resolve()))
    if key not in _SHADING:
        _SHADING[key] = _shading_table(cfg, phase, config_path)
    return _SHADING[key]


def _shading_table(cfg: HouseModel, phase: str, config_path) -> ShadingTable:
    import trimesh
    b = building(cfg, phase, config_path)
    s = cfg.shading
    around = surroundings_mesh(cfg, b, config_path)
    scene = trimesh.util.concatenate([b.mesh, around]) if around is not None else b.mesh
    alt = np.arange(s.altitude_step_deg / 2, RIGHT_ANGLE_DEG, s.altitude_step_deg)
    az = np.arange(0.0, FULL_TURN_DEG, s.azimuth_step_deg)
    A, Z = np.meshgrid(alt, az, indexing="ij")
    dirs = sun_direction(cfg, A.ravel(), Z.ravel())
    weight = np.cos(np.radians(A.ravel()))                  # solid angle of each grid cell
    grid = (np.arange(s.points_per_side) + 0.5) / s.points_per_side
    sunlit, sky = {}, {}
    for o in b.openings:
        if o.kind == "passage":
            continue
        n = o.normal
        up = np.array([0.0, 1.0, 0.0])
        pts = np.array([np.array(o.origin) + i * o.width_m * np.array(o.along) + j * o.height_m * up for i in grid for j in grid])
        pts = pts + s.surface_offset_m * n
        facing = dirs @ n
        front = np.flatnonzero(facing > 0)
        origins = np.repeat(pts, len(front), axis=0)
        rays = np.tile(dirs[front], (len(pts), 1))
        blocked = scene.ray.intersects_any(origins, rays).reshape(len(pts), len(front)).mean(axis=0)
        lit = np.zeros(len(dirs))
        lit[front] = 1 - blocked
        sunlit[o.name] = lit.reshape(A.shape)
        w = weight[front] * facing[front]
        sky[o.name] = float((lit[front] * w).sum() / w.sum())
    return ShadingTable(alt, az, sunlit, sky)


def unshaded(table: ShadingTable) -> ShadingTable:
    """The same grid with every window fully sunlit and seeing the whole sky in front of it."""
    return ShadingTable(table.altitude_deg, table.azimuth_deg, {k: np.ones_like(v) for k, v in table.sunlit.items()},
                        {k: 1.0 for k in table.sky})


def sunlit_share(table: ShadingTable, name: str, altitude_deg, azimuth_deg) -> np.ndarray:
    """Sunlit share of a window for given sun positions, interpolated on the table (zero below the horizon)."""
    from scipy.interpolate import RegularGridInterpolator
    az = np.r_[table.azimuth_deg, table.azimuth_deg[0] + FULL_TURN_DEG]
    values = table.sunlit[name]
    f = RegularGridInterpolator((table.altitude_deg, az), np.c_[values, values[:, :1]])
    alt = np.asarray(altitude_deg, float)
    q = np.c_[np.clip(alt, table.altitude_deg[0], table.altitude_deg[-1]), np.mod(azimuth_deg, FULL_TURN_DEG)]
    return np.where(alt > 0, f(q), 0.0)


# ------------------------------------------------------------------------------------------ solar gain
def read_weather_csv(path) -> pd.DataFrame:
    """A weather CSV with a UTC time column and ghi, dni, dhi in W/m² (Open-Meteo's names are accepted)."""
    df = pd.read_csv(path)
    df = df.rename(columns={"shortwave_radiation": "ghi", "direct_normal_irradiance": "dni", "diffuse_radiation": "dhi"})
    df.index = pd.to_datetime(df.pop("time"), utc=True)
    return df[["ghi", "dni", "dhi"]]


def solar_gains(cfg: HouseModel, weather: pd.DataFrame, phase: str | None = None, config_path=DEFAULT_PATH,
                table: ShadingTable | None = None) -> pd.DataFrame:
    """Solar heat through each window (BTU/h, columns by opening name) for hourly ghi/dni/dhi in W/m².
    `table` replaces the ray-cast shading, e.g. with unshaded() to see what shading costs."""
    import pvlib
    phase = phase or cfg.phase.installed
    b = building(cfg, phase, config_path)
    table = table or shading_table(cfg, phase, config_path)
    half = pd.Timedelta(minutes=cfg.weather.interval_minutes / 2)
    middle = weather.index + {"start": half, "center": pd.Timedelta(0), "end": -half}[cfg.weather.label]
    sun = pvlib.solarposition.get_solarposition(middle, cfg.site.latitude_deg, cfg.site.longitude_deg)
    zenith, azimuth = sun["apparent_zenith"].to_numpy(), sun["azimuth"].to_numpy()
    altitude = RIGHT_ANGLE_DEG - zenith
    shgc = cfg.unknowns.windows[chosen(cfg)["windows"]].shgc
    k = cfg.openings.incidence_b
    diffuse_iam = pvlib.iam.marion_diffuse("ashrae", RIGHT_ANGLE_DEG, b=k)
    bearings = facade_azimuths(cfg)
    out = {}
    for side in SIDES:
        poa = pvlib.irradiance.get_total_irradiance(RIGHT_ANGLE_DEG, bearings[side], zenith, azimuth, weather["dni"].to_numpy(),
                                                    weather["ghi"].to_numpy(), weather["dhi"].to_numpy(), albedo=cfg.site.ground_albedo)
        aoi = pvlib.irradiance.aoi(RIGHT_ANGLE_DEG, bearings[side], zenith, azimuth)
        beam = np.nan_to_num(np.asarray(poa["poa_direct"], float)) * pvlib.iam.ashrae(aoi, b=k)
        sky = np.nan_to_num(np.asarray(poa["poa_sky_diffuse"], float)) * diffuse_iam["sky"]
        ground = np.nan_to_num(np.asarray(poa["poa_ground_diffuse"], float)) * diffuse_iam["ground"]
        for o in b.openings:
            if o.side != side or o.kind != "window":
                continue
            glass = o.area_ft2 * M2_PER_FT2 * cfg.openings.glazed_fraction
            lit = sunlit_share(table, o.name, altitude, azimuth)
            out[o.name] = glass * shgc * (beam * lit + sky * table.sky[o.name] + ground) * BTUH_PER_W
    return pd.DataFrame(out, index=weather.index)


def interval_start(cfg: HouseModel, index: pd.DatetimeIndex) -> pd.DatetimeIndex:
    """Time stamps moved to the start of the interval they cover, the convention of the hourly rollups."""
    step = pd.Timedelta(minutes=cfg.weather.interval_minutes)
    return index - {"start": pd.Timedelta(0), "center": step / 2, "end": step}[cfg.weather.label]


def house_solar(cfg: HouseModel, per_window: pd.DataFrame, phase: str | None = None, config_path=DEFAULT_PATH) -> pd.Series:
    """Solar heat entering the heated house, basement included; an unheated sunroom's glass heats the sunroom."""
    b = building(cfg, phase or cfg.phase.installed, config_path)
    names = [o.name for o in b.openings if o.boundary in (OUTDOORS, BASEMENT) and o.name in per_window]
    return per_window[names].sum(axis=1)


def zone_solar(cfg: HouseModel, per_window: pd.DataFrame) -> pd.DataFrame:
    """Solar heat per thermostat zone from the [zones] map; a mapped name that is not a window is an error."""
    unknown = sorted({n for names in cfg.zones.values() for n in names} - set(per_window))
    if unknown:
        raise ValueError(f"[zones] names no window in this phase: {unknown}")
    return pd.DataFrame({zone: per_window[names].sum(axis=1) for zone, names in cfg.zones.items()}, index=per_window.index)


def openings_table(cfg: HouseModel, phase: str | None = None, config_path=DEFAULT_PATH) -> pd.DataFrame:
    """Every opening with the bearing it faces, its boundary and size, for filling in [zones]."""
    b = building(cfg, phase or cfg.phase.installed, config_path)
    bearing = facade_azimuths(cfg)
    return pd.DataFrame([dict(name=o.name, side=o.side, faces_deg=round(bearing[o.side]), kind=o.kind, boundary=o.boundary,
                              sill_ft=o.sill_ft, area_ft2=round(o.area_ft2, 1)) for o in b.openings])
