"""Command line: the same commands for synthetic data, a CSV export and the live database.

  python -m niagara_analytics backtest --source timescale:"host=... dbname=niagara" --start 2026-12-01 --days 45
  python -m niagara_analytics backtest --source csv:export.csv --start 2026-12-01 --days 45 --set sensors.heat=boiler_modulation
  python -m niagara_analytics tune --source csv:export.csv --start 2026-12-01 --days 45 --write config/tuned.toml
  python -m niagara_analytics export --source timescale:"..." --start 2026-12-01 --days 45 --to export.csv

House model (config/house_model.toml and house_model/<phase>/):
  python -m niagara_analytics openings [--phase renovated]        # every window and door, to fill in [zones]
  python -m niagara_analytics envelope                            # wall, window, door and sunroom UA, current vs renovated
  python -m niagara_analytics air                                 # solve the air in 3D again; then rebuild the app snapshots
  python -m niagara_analytics shade                               # ray-cast the shade again for packages/physics/results
  python -m niagara_analytics solar --weather weather.csv --to solar.csv   # per-zone solar gain signals for the learner

App snapshots (served at /api/analytics_snapshots/{kind}):
  python -m niagara_analytics snapshot --weather weather.csv --to snapshots --database "host=... dbname=niagara"
  python -m niagara_analytics snapshot --kinds rooms --learner-state radman.json ufman.json --database "..."
"""
from __future__ import annotations
import argparse
import datetime as dt
import json
import pathlib
import tomllib
from . import config, evaluate, geometry as GEO, house as HS, sources, tune as T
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
    ap.add_argument("command", choices=["backtest", "tune", "export", "openings", "envelope", "solar", "snapshot", "air", "shade"])
    ap.add_argument("--source", help="csv:PATH or timescale:CONNINFO")
    ap.add_argument("--start", type=dt.date.fromisoformat, help="first local day")
    ap.add_argument("--days", type=int)
    ap.add_argument("--house-model", default=str(GEO.DEFAULT_PATH), help="house model config")
    ap.add_argument("--phase", help="house model phase (default: the installed one)")
    ap.add_argument("--weather", help="solar: CSV of UTC time, ghi, dni, dhi in W/m² (Open-Meteo names accepted)")
    ap.add_argument("--kinds", default="house,envelope,solar", help="snapshot: comma-separated kinds")
    ap.add_argument("--learner-state", nargs="*", help="snapshot rooms: learner state JSON files, one per meter group")
    ap.add_argument("--database", help="snapshot: write to analytics_snapshot in this TimescaleDB")
    ap.add_argument("--config", default=str(config.DEFAULT_PATH))
    ap.add_argument("--overrides", help="TOML overrides file, e.g. the output of tune")
    ap.add_argument("--set", nargs="*", help="section.key=value overrides")
    ap.add_argument("--events", help="JSON file of owner events (the AI layer's output)")
    ap.add_argument("--write", help="tune: write the best values here as TOML")
    ap.add_argument("--to", help="export: CSV path")
    a = ap.parse_args(argv)
    if a.command in ("openings", "envelope", "solar"):
        return house_model(a)
    if a.command == "snapshot":
        return snapshots(a)
    if a.command == "air":
        return solve_air(a)
    if a.command == "shade":
        from . import shade
        return print("wrote", shade.rebuild())
    if not (a.source and a.start and a.days):
        ap.error(f"{a.command} needs --source, --start and --days")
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


def snapshots(a):
    from . import snapshot as S, learning
    hm = GEO.load(a.house_model)
    kinds = [k for k in a.kinds.split(",") if k]
    docs = []
    if "house" in kinds:
        docs.append(S.document("house", S.house_snapshot(hm, a.house_model), "house_model"))
    if "envelope" in kinds:
        docs.append(S.document("envelope", S.envelope_snapshot(hm, a.house_model), "house_model"))
    if "solar" in kinds:
        if not a.weather:
            raise SystemExit("snapshot solar needs --weather")
        docs.append(S.document("solar", S.solar_snapshot(hm, GEO.read_weather_csv(a.weather), a.house_model), "house_model"))
    if "rooms" in kinds:
        if not a.learner_state:
            raise SystemExit("snapshot rooms needs --learner-state")
        cfg = config.load(a.config, overrides_path=a.overrides)
        learners = [learning.Learner.from_state(cfg, json.loads(pathlib.Path(p).read_text())) for p in a.learner_state]
        system = json.loads(config.resolve(cfg, cfg.house.system_json).read_text())
        docs.append(S.document("rooms", S.rooms_snapshot(cfg, system, learners), "live"))
    if a.to:
        for p in S.write_files(docs, a.to):
            print("wrote", p)
    if a.database:
        S.write_database(docs, a.database)
        print(f"stored {len(docs)} snapshots")


def solve_air(a):
    from . import air, rooms_plan, snapshot as S
    hm, cfg = GEO.load(a.house_model), config.load(a.config, overrides_path=a.overrides)
    system = json.loads(config.resolve(cfg, cfg.house.system_json).read_text())
    print("wrote", air.rebuild(system, S.house_snapshot(hm, a.house_model, air=False), S.envelope_snapshot(hm, a.house_model), rooms_plan.load(),
                               hm.calibration.people_btuh, print))


def house_model(a):
    hm = GEO.load(a.house_model)
    if a.command == "openings":
        print(GEO.openings_table(hm, a.phase, a.house_model).to_string(index=False))
    elif a.command == "envelope":
        print(GEO.compare(hm, a.house_model).round(1).to_string(index=False))
    else:
        if not (a.weather and a.to):
            raise SystemExit("solar needs --weather and --to")
        learning = config.load(a.config, overrides_path=a.overrides)
        weather = GEO.read_weather_csv(a.weather)
        per_window = GEO.solar_gains(hm, weather, a.phase, a.house_model)
        zones = GEO.zone_solar(hm, per_window)
        if zones.empty:
            print("No zones mapped in [zones] of the house model; writing the house total only.")
        zones[learning.house.solar_signal_template.format(zone="house")] = GEO.house_solar(
            hm, per_window, a.phase, a.house_model, GEO.delayed(hm, GEO.opaque_gains(hm, weather, a.phase, a.house_model), a.phase, a.house_model))
        zones = zones.rename(columns=lambda z: z if z.endswith(".solar") else learning.house.solar_signal_template.format(zone=z))
        zones.index = GEO.interval_start(hm, zones.index)      # hourly buckets are labelled by their start
        long = zones.rename_axis("time").reset_index().melt(id_vars="time", var_name="signal_id", value_name="value")
        long.to_csv(a.to, index=False)
        print(f"wrote {len(long)} rows for {zones.shape[1]} signals to {a.to}")


if __name__ == "__main__":
    main()
