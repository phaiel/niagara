"""Where hourly data comes from. Every source returns the same thing: an hourly UTC-indexed frame with
one column per signal id (booleans as the fraction of the hour they were true), so the learner, the
backtest and tuning run unchanged on synthetic data, a CSV export or the live TimescaleDB."""

from __future__ import annotations
import datetime as dt
import pathlib
from typing import Protocol
import pandas as pd

HOUR = "1h"


class Source(Protocol):
    def hourly(self, signal_ids: list[str], start: dt.datetime, end: dt.datetime) -> pd.DataFrame: ...


class FrameSource:
    """An hourly frame already in memory (the synthetic house, or tests)."""

    def __init__(self, frame: pd.DataFrame):
        self.frame = frame

    def hourly(self, signal_ids, start, end):
        cols = [c for c in signal_ids if c in self.frame.columns]
        return self.frame.loc[(self.frame.index >= start) & (self.frame.index < end), cols].reindex(columns=signal_ids)


class CsvSource:
    """A long CSV export (time, signal_id, value) at any cadence, averaged to hours."""

    def __init__(self, path: str | pathlib.Path):
        raw = pd.read_csv(path, parse_dates=["time"])
        raw["time"] = pd.to_datetime(raw["time"], utc=True)
        raw["value"] = pd.to_numeric(raw["value"].replace({"true": 1, "false": 0, True: 1, False: 0}), errors="coerce")
        self.frame = raw.pivot_table(
            index=pd.Grouper(key="time", freq=HOUR), columns="signal_id", values="value", aggfunc="mean"
        )

    def hourly(self, signal_ids, start, end):
        return FrameSource(self.frame).hourly(signal_ids, start, end)


class TimescaleSource:
    """The live database, through the obs_hourly rollup (good and estimated readings only)."""

    def __init__(self, conninfo: str):
        self.conninfo = conninfo

    def hourly(self, signal_ids, start, end):
        import psycopg

        with psycopg.connect(self.conninfo) as c:
            rows = c.execute(
                "SELECT bucket, signal_id, coalesce(mean, duty) FROM obs_hourly "
                "WHERE signal_id = ANY(%s) AND bucket >= %s AND bucket < %s",
                (list(signal_ids), start, end),
            ).fetchall()
        frame = pd.DataFrame(rows, columns=["time", "signal_id", "value"])
        if frame.empty:
            return pd.DataFrame(columns=signal_ids, dtype=float)
        frame["time"] = pd.to_datetime(frame["time"], utc=True)
        return (
            frame.pivot_table(index="time", columns="signal_id", values="value")
            .reindex(columns=signal_ids)
            .astype(float)
        )


def export_csv(source: Source, signal_ids, start, end, path):
    """Write a long CSV that CsvSource reads back: for tuning offline on a copy of real data."""
    wide = source.hourly(signal_ids, start, end)
    wide.index.name = "time"
    wide.reset_index().melt(id_vars="time", var_name="signal_id", value_name="value").dropna().to_csv(path, index=False)


def open_source(spec: str) -> Source:
    """'csv:PATH' or 'timescale:CONNINFO'. The synthetic house is built in code (see tests/fixtures)."""
    kind, _, arg = spec.partition(":")
    if kind == "csv":
        return CsvSource(arg)
    if kind == "timescale":
        return TimescaleSource(arg)
    raise ValueError(f"unknown source {spec!r}; use csv:PATH or timescale:CONNINFO")
