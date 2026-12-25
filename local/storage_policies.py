"""Apply the TimescaleDB policies in config/storage.json. Idempotent: replaces existing policies so edits take effect."""

import json, pathlib

CONFIG = pathlib.Path(__file__).parent / "config" / "storage.json"


def load(path=CONFIG):
    return json.loads(pathlib.Path(path).read_text())


def apply(conn, cfg=None):
    """conn: a psycopg connection in autocommit mode."""
    cfg = cfg or load()
    r, c = cfg["rollup_refresh"], cfg["compression"]
    conn.execute("SELECT remove_continuous_aggregate_policy('obs_hourly', if_exists => TRUE)")
    conn.execute(
        "SELECT add_continuous_aggregate_policy('obs_hourly', start_offset => %s::interval, end_offset => %s::interval, "
        "schedule_interval => %s::interval)",
        (r["start_offset"], r["end_offset"], r["schedule_interval"]),
    )
    conn.execute("SELECT remove_compression_policy('observation', if_exists => TRUE)")
    conn.execute("SELECT add_compression_policy('observation', %s::interval)", (c["compress_after"],))
