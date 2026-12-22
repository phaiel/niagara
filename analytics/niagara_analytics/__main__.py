"""Command line: the same commands for synthetic data, a CSV export and the live database.

  python -m niagara_analytics backtest --source timescale:"host=... dbname=niagara" --start 2026-12-01 --days 45
  python -m niagara_analytics backtest --source csv:export.csv --start 2026-12-01 --days 45 --set sensors.heat=boiler_modulation
  python -m niagara_analytics tune --source csv:export.csv --start 2026-12-01 --days 45 --write config/tuned.toml
  python -m niagara_analytics export --source timescale:"..." --start 2026-12-01 --days 45 --to export.csv
"""
from __future__ import annotations
import argparse
import datetime as dt
import json
import pathlib
import tomllib
from . import config, evaluate, house as HS, sources, tune as T
from .house import signals_needed, groups


def parse_set(pairs):
    """--set section.key=value (value parsed as TOML) → {'section.key': value}."""
    out = {}
    for p in pairs or []:
        key, _, raw = p.partition("=")
        out[key] = tomllib.loads(f"v = {raw}")["v"] if raw[:1] in "0123456789-[{tf" else raw
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(prog="niagara_analytics")
    ap.add_argument("command", choices=["backtest", "tune", "export"])
    ap.add_argument("--source", required=True, help="csv:PATH or timescale:CONNINFO")
    ap.add_argument("--start", required=True, type=dt.date.fromisoformat, help="first local day")
    ap.add_argument("--days", required=True, type=int)
    ap.add_argument("--config", default=str(config.DEFAULT_PATH))
    ap.add_argument("--overrides", help="TOML overrides file, e.g. the output of tune")
    ap.add_argument("--set", nargs="*", help="section.key=value overrides")
    ap.add_argument("--events", help="JSON file of owner events (the AI layer's output)")
    ap.add_argument("--write", help="tune: write the best values here as TOML")
    ap.add_argument("--to", help="export: CSV path")
    a = ap.parse_args(argv)
    cfg = config.load(a.config, overrides_path=a.overrides)
    if a.set:
        cfg = config.with_values(cfg, parse_set(a.set))
    src = sources.open_source(a.source); house = HS.load(cfg)
    events = json.loads(pathlib.Path(a.events).read_text())["events"] if a.events else None
    if a.command == "export":
        starts = __import__("niagara_analytics.windows", fromlist=["day_starts"]).day_starts(cfg, a.start, a.days + 1)
        ids = sorted({x for g in groups(house, cfg) for v in signals_needed(house, g, cfg).values() for x in v if x})
        sources.export_csv(src, ids, starts[0], starts[-1], a.to)
        return
    run = lambda c: [evaluate.backtest(c, src, house, a.start, a.days, events=events)]
    if a.command == "backtest":
        print(json.dumps(run(cfg)[0], indent=1, default=float))
    else:
        best, study = T.tune(cfg, run)
        print(json.dumps(dict(best=best, value=study.best_value), indent=1))
        if a.write:
            pathlib.Path(a.write).write_text(T.overrides_toml(best))


if __name__ == "__main__":
    main()
