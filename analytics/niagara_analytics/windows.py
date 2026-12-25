"""Hourly frames to learner windows, following the configured sensor set.

Missing readings never reach the learner as numbers: an hour with a missing room temperature drops
that room's equation for the hour, an hour with a missing shared input (water or outdoor temperature,
valve state, meter) drops the meter reading and every room equation for that hour.
"""

from __future__ import annotations
import datetime as dt
import numpy as np
import pandas as pd
from .config import Config, HOURS_PER_DAY
from .house import House, MeterGroup, signals_needed
from .learning import Window, fit_mask
from . import ai

PERCENT = 100.0


def day_starts(cfg: Config, first_local_day: dt.date, days: int):
    """UTC start of each local calendar day."""
    import zoneinfo

    tz = zoneinfo.ZoneInfo(cfg.house.time_zone)
    return [
        pd.Timestamp(dt.datetime.combine(first_local_day + dt.timedelta(days=d), dt.time(), tz)).tz_convert("UTC")
        for d in range(days)
    ]


def build(house: House, group: MeterGroup, frame: pd.DataFrame, cfg: Config, start, events=None):
    """One local day of the group's data as a Window, a report of what was masked and why, and the
    (rooms × hours) mask of hours whose temperatures were actually observed (for scoring forecasts)."""
    need = signals_needed(house, group, cfg)
    idx = pd.date_range(start, periods=HOURS_PER_DAY + 1, freq="1h")
    f = frame.reindex(idx)
    col = lambda sid: f[sid].to_numpy(float) if sid in f.columns else np.full(len(idx), np.nan)
    n, s = len(group.rooms), cfg.sensors
    temps = np.stack([col(x) for x in need["room_temperature"]])
    T, T_next = temps[:, :HOURS_PER_DAY], temps[:, 1:]
    opened = np.clip(np.stack([col(x) for x in need["valve"]])[:, :HOURS_PER_DAY], 0, 1)
    if s.heat == "none":
        Q = np.zeros(HOURS_PER_DAY)
    elif s.heat == "boiler_modulation":
        Q = col(need["meter"][0])[:HOURS_PER_DAY] / PERCENT * s.boiler_rated_input_btuh * s.boiler_efficiency
    else:
        Q = col(need["meter"][0])[:HOURS_PER_DAY]
    drop = cfg.physics.emitter_mean_below_supply_f
    water = []
    for r in group.rooms:
        m = house.manifolds[r.manifold]
        if s.water_temperature == "supply_return":
            water.append((col(m["supply_temperature"]) + col(m["return_temperature"])) / 2)
        elif s.water_temperature == "supply_only":
            water.append(col(m["supply_temperature"]) - drop)
        else:
            water.append(col(house.boiler["supply_temperature"]) - drop)
    T_water = np.stack(water)[:, :HOURS_PER_DAY]
    T_out = col(need["outdoor"][0])[:HOURS_PER_DAY]
    solar_cols = [c for c in need["solar"] if c in f.columns]
    solar = (
        np.nan_to_num(np.stack([col(x) for x in need["solar"]])[:, :HOURS_PER_DAY])
        if solar_cols
        else np.zeros((n, HOURS_PER_DAY))
    )
    local = idx[:HOURS_PER_DAY].tz_convert(cfg.house.time_zone)
    hour = np.asarray(local.hour)

    shared_ok = np.isfinite(opened).all(0) & np.isfinite(T_water).all(0) & np.isfinite(T_out)
    room_ok = np.isfinite(T) & np.isfinite(T_next) & shared_ok[None, :]
    keep = ai.exclusion_mask(list(local.to_pydatetime()), group.room_ids, events or [])
    mask = fit_mask(cfg, hour, n) & room_ok & keep
    meter_mask = (s.heat != "none") & np.isfinite(Q) & shared_ok & np.isfinite(T).all(0) & keep.all(0)
    clean = lambda a: np.nan_to_num(a, nan=0.0)
    w = Window(
        T=clean(T),
        T_next=clean(T_next),
        Q=clean(Q),
        open=clean(opened),
        T_out=clean(T_out),
        solar=solar,
        T_water=clean(T_water),
        hour=hour,
        mask=mask,
        meter_mask=np.asarray(meter_mask),
        observed=room_ok,
    )
    report = dict(
        start=str(start),
        room_hours_used=int(mask.sum()),
        meter_hours_used=int(np.asarray(meter_mask).sum()),
        room_hours_missing=int((~room_ok).sum()),
        room_hours_excluded_by_events=int((~keep).sum()),
        solar_input=bool(solar_cols),
    )
    return w, report, room_ok
