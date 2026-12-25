"""The house as the learner sees it, read from local/config/system.json (zones, manifolds, signal roles).

Rooms are grouped by the heat meter that observes them: one group per manifold with manifold meters,
or one group for the whole house with a boiler-level meter, modulation estimate, or no meter.
"""

from __future__ import annotations
import json
from dataclasses import dataclass, field
from .config import Config, resolve


class HouseError(ValueError):
    """The configured sensor set needs a signal the house doesn't have."""


@dataclass(frozen=True)
class Room:
    id: str
    manifold: str
    emitter_type: str
    signals: dict = field(default_factory=dict)  # role -> signal id (temperature, call, end_switch, setpoint)


@dataclass(frozen=True)
class MeterGroup:
    id: str
    rooms: tuple
    meter_signals: dict  # role -> signal id for the heat measurement, if any

    @property
    def room_ids(self):
        return [r.id for r in self.rooms]

    @property
    def emitter_types(self):
        return [r.emitter_type for r in self.rooms]


@dataclass(frozen=True)
class House:
    rooms: tuple
    manifolds: dict  # manifold id -> {role: signal id}
    boiler: dict  # role -> signal id
    outdoor_local: str | None

    def room(self, room_id):
        return next(r for r in self.rooms if r.id == room_id)


def load(cfg: Config, system=None) -> House:
    system = system or json.loads(resolve(cfg, cfg.house.system_json).read_text())
    by_zone, by_asset = {}, {}
    for s in system["signals"]:
        role = s.get("meta", {}).get("role")
        if s.get("zone_id"):
            by_zone.setdefault(s["zone_id"], {})[role] = s["id"]
        if s.get("asset_id"):
            by_asset.setdefault(s["asset_id"], {})[role] = s["id"]
    rooms = []
    for z in system["zones"]:
        manifold = z["manifold_id"]
        if manifold not in cfg.physics.manifold_emitter_type:
            raise HouseError(f"zone {z['id']}: manifold {manifold} has no entry in physics.manifold_emitter_type")
        rooms.append(Room(z["id"], manifold, cfg.physics.manifold_emitter_type[manifold], by_zone.get(z["id"], {})))
    manifolds = {m: by_asset.get(m, {}) for m in sorted({r.manifold for r in rooms})}
    outdoor = next((s["id"] for s in system["signals"] if s.get("meta", {}).get("role") == "outdoor_temperature"), None)
    return House(tuple(rooms), manifolds, by_asset.get("boiler", {}), outdoor)


def groups(house: House, cfg: Config) -> list[MeterGroup]:
    heat = cfg.sensors.heat
    if heat == "manifold_meter":
        out = []
        for m, sig in house.manifolds.items():
            if "heat_rate" not in sig:
                raise HouseError(f"sensors.heat = manifold_meter but manifold {m} has no heat_rate signal")
            out.append(MeterGroup(m, tuple(r for r in house.rooms if r.manifold == m), {"heat_rate": sig["heat_rate"]}))
        return out
    meter = {
        "boiler_meter": {"heat_rate": house.boiler.get("heat_rate")},
        "boiler_modulation": {"modulation": house.boiler.get("modulation")},
        "none": {},
    }[heat]
    if any(v is None for v in meter.values()):
        raise HouseError(f"sensors.heat = {heat} but the boiler has no {list(meter)} signal")
    return [MeterGroup("house", house.rooms, meter)]


def signals_needed(house: House, group: MeterGroup, cfg: Config) -> dict:
    """Every signal id the window builder will read for this group, by purpose."""
    s = cfg.sensors
    valve_role = s.valve_state
    need = {
        "room_temperature": [r.signals.get("temperature") for r in group.rooms],
        "valve": [r.signals.get(valve_role) for r in group.rooms],
        "meter": list(group.meter_signals.values()),
        "outdoor": [house.outdoor_local if s.outdoor == "local" else cfg.house.weather_api_signal],
        "solar": [cfg.house.solar_signal_template.format(zone=r.id) for r in group.rooms],
    }
    if s.water_temperature == "boiler_supply":
        need["water"] = [house.boiler.get("supply_temperature")]
    else:
        roles = (
            ["supply_temperature", "return_temperature"]
            if s.water_temperature == "supply_return"
            else ["supply_temperature"]
        )
        need["water"] = [
            house.manifolds[m].get(role) for m in sorted({r.manifold for r in group.rooms}) for role in roles
        ]
    missing = {k: v for k, v in need.items() if k != "solar" and any(x is None for x in v)}
    if missing:
        raise HouseError(f"sensor set {s.model_dump()} needs signals the house doesn't define: {sorted(missing)}")
    return need
