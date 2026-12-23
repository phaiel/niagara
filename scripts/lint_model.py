#!/usr/bin/env python3
"""Check the shipped system model, its copy in dist/, and the analytics snapshots.

The NAS seeds from local/config/system.json. The dashboard and the hosted worker
seed from dist/system.json. Those files have to stay the same document, and the
document has to satisfy the same references the API enforces on a write.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / "local/config/system.json"
DIST = ROOT / "dist/system.json"
SNAPSHOTS = {
    "house": ROOT / "dist/analytics/house.json",
    "envelope": ROOT / "dist/analytics/envelope.json",
    "solar": ROOT / "dist/analytics/solar.json",
    "rooms": ROOT / "dist/analytics/rooms.simulation.json",
}


def load(path):
    return json.loads(path.read_text())


def problems():
    found = []
    if LOCAL.read_bytes() != DIST.read_bytes():
        found.append("local/config/system.json and dist/system.json differ")
    model = load(LOCAL)
    ids = {key: {row["id"] for row in model.get(key, [])} for key in
           ("assets", "ports", "connections", "rooms", "zones", "signals", "sources", "circuits")}
    port_asset = {port["id"]: port["asset_id"] for port in model.get("ports", [])}

    def need(kind, value, owner):
        if value and value not in ids[kind]:
            found.append(f"{owner} references missing {kind[:-1]} {value}")

    for port in model.get("ports", []):
        need("assets", port.get("asset_id"), f"port {port['id']}")
    for connection in model.get("connections", []):
        need("ports", connection.get("from_port"), f"connection {connection['id']}")
        need("ports", connection.get("to_port"), f"connection {connection['id']}")
        if connection.get("from_port") == connection.get("to_port"):
            found.append(f"connection {connection['id']} loops to one port")
        elif port_asset.get(connection.get("from_port")) == port_asset.get(connection.get("to_port")):
            found.append(f"connection {connection['id']} joins two ports on the same asset")
    for zone in model.get("zones", []):
        need("rooms", zone.get("room_id"), f"zone {zone['id']}")
        for field in ("manifold_id", "thermostat_id", "valve_id"):
            need("assets", zone.get(field), f"zone {zone['id']}")
        need("assets", (zone.get("meta") or {}).get("emitter_id"), f"zone {zone['id']}")
    for signal in model.get("signals", []):
        need("assets", signal.get("asset_id"), f"signal {signal['id']}")
        need("zones", signal.get("zone_id"), f"signal {signal['id']}")
        need("sources", signal.get("source_id"), f"signal {signal['id']}")
        if not (signal.get("meta") or {}).get("role"):
            found.append(f"signal {signal['id']} has no meta.role")
        if signal.get("source_id") != "derived" and not signal.get("asset_id") and not signal.get("zone_id"):
            found.append(f"signal {signal['id']} belongs to no asset or zone")
    for calculation in model.get("calculations", []):
        need("signals", calculation.get("id"), f"calculation {calculation['id']}")
        for signal_id in calculation.get("inputs", []):
            need("signals", signal_id, f"calculation {calculation['id']}")
    for kind, path in SNAPSHOTS.items():
        if not path.exists():
            found.append(f"missing snapshot {path.relative_to(ROOT)}")
            continue
        snap = load(path)
        if snap.get("kind") != kind:
            found.append(f"{path.name} kind is {snap.get('kind')!r}, expected {kind!r}")
        if not isinstance(snap.get("schema_version"), int):
            found.append(f"{path.name} has no integer schema_version")
        if "data" not in snap:
            found.append(f"{path.name} has no data")
    return found


def main():
    found = problems()
    if found:
        print("\n".join(found), file=sys.stderr)
        return 1
    print("model lint: system.json copies match, references hold, snapshots are present")
    return 0


if __name__ == "__main__":
    sys.exit(main())
