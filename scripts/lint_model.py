"""The shipped model and snapshots, checked with the rules every write passes plus the conventions a seed must keep.

python scripts/lint_model.py [model.json]    (default: local/config/system.json)
"""

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "local"))
from contract import CONTRACT, SNAPSHOTS  # noqa: E402
from model_rules import model_problems  # noqa: E402

SIMULATED = {"rooms"}  # the hosted site has no learner, so only a simulated copy ships


def convention_problems(model):
    """What a write may leave out but the seed may not: the UI finds signals by role and by place."""
    for signal in model["signals"]:
        if not signal.get("meta", {}).get("role"):
            yield f"signals/{signal['id']}: no meta.role"
        if signal["source_id"] != "derived" and not (signal.get("asset_id") or signal.get("zone_id")):
            yield f"signals/{signal['id']}: a measured signal needs an asset or a zone"
    for collection in model.keys() - CONTRACT["collections"].keys():
        yield f"{collection}: not a collection in the contract"


def snapshot_problems():
    for kind in SNAPSHOTS:
        name = f"{kind}.simulation.json" if kind in SIMULATED else f"{kind}.json"
        path = ROOT / "dist/analytics" / name
        if not path.exists():
            yield f"dist/analytics/{name}: missing"
            continue
        snapshot = json.loads(path.read_text())
        if snapshot["kind"] != kind or (snapshot["source"] == "simulation") != (kind in SIMULATED):
            yield f"dist/analytics/{name}: is {snapshot['source']} {snapshot['kind']}"


def main(path):
    model = json.loads(pathlib.Path(path).read_text())
    problems = [*model_problems(model), *convention_problems(model), *snapshot_problems()]
    if problems:
        sys.exit("\n".join(problems))
    print(f"PASS: {sum(map(len, model.values()))} model records and {len(SNAPSHOTS)} snapshots are valid")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ROOT / "local/config/system.json")
