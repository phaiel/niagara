"""The live-database path gives the learner the same windows as the in-memory path.

Skipped unless NIAGARA_TEST_PG is a libpq connection string for a TimescaleDB server where the user may
create databases. Creates its own database, runs the repo's migrations, writes three simulated days as
observations (booleans as 5-minute samples, as thermostats report them), refreshes obs_hourly, and checks
TimescaleSource against the simulator's own hourly frame, window by window.
"""

import datetime as dt, os, pathlib, sys, unittest, uuid
import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from niagara_analytics import config, house as HS, sources, windows
from tests.fixtures import realistic_house as RH

DSN = os.getenv("NIAGARA_TEST_PG")
MIGRATIONS = sorted(
    (pathlib.Path(__file__).resolve().parents[2] / "local" / "migrations").glob("[0-9][0-9][0-9]_*.sql")
)
SAMPLES_PER_HOUR = 12
BOOLEAN_ROLES = {"call", "end_switch"}
TOLERANCE = 1.0 / SAMPLES_PER_HOUR  # a duty fraction is only as fine as the samples behind it


@unittest.skipUnless(DSN, "set NIAGARA_TEST_PG to run the TimescaleDB source test")
class TimescaleSourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import psycopg

        cls.psycopg = psycopg
        cls.db = "niagara_src_" + uuid.uuid4().hex[:8]
        with psycopg.connect(DSN, autocommit=True) as c:
            c.execute(f'CREATE DATABASE "{cls.db}"')
        cls.dsn = f"{DSN} dbname={cls.db}"
        cls.cfg = config.load()
        frame_for, _, _ = RH.simulate(3, RH.spec(), dict(cls.cfg.physics.manifold_emitter_type))
        cls.frame = frame_for(dict(cls.cfg.physics.emitter_exponent))[0]
        sysj = RH.system()
        roles = {s["id"]: s.get("meta", {}).get("role") for s in sysj["signals"]}
        with psycopg.connect(cls.dsn) as c:
            for m in MIGRATIONS:
                c.execute(m.read_text(), prepare=False)
            c.execute("INSERT INTO source(id,label,kind) VALUES('sim','simulated','test')")
            for sid in cls.frame.columns:
                kind = "boolean" if roles.get(sid) in BOOLEAN_ROLES else "number"
                c.execute("INSERT INTO signal(id,label,data_type,source_id) VALUES(%s,%s,%s,'sim')", (sid, sid, kind))
            with c.cursor().copy(
                "COPY observation(time,signal_id,source_id,value_number,value_bool,quality) FROM STDIN"
            ) as cp:
                for sid in cls.frame.columns:
                    for t, v in cls.frame[sid].items():
                        if roles.get(sid) in BOOLEAN_ROLES:
                            on = int(round(v * SAMPLES_PER_HOUR))
                            for k in range(SAMPLES_PER_HOUR):
                                cp.write_row(
                                    (
                                        t + dt.timedelta(minutes=k * 60 // SAMPLES_PER_HOUR),
                                        sid,
                                        "sim",
                                        None,
                                        k < on,
                                        "good",
                                    )
                                )
                        else:
                            cp.write_row((t, sid, "sim", float(v), None, "good"))
        with psycopg.connect(cls.dsn, autocommit=True) as c:
            c.execute("CALL refresh_continuous_aggregate('obs_hourly', NULL, NULL)")

    @classmethod
    def tearDownClass(cls):
        with cls.psycopg.connect(DSN, autocommit=True) as c:
            c.execute(f'DROP DATABASE IF EXISTS "{cls.db}" WITH (FORCE)')

    def test_database_windows_match_simulator_windows(self):
        cfg, house = self.cfg, HS.load(self.cfg)
        db, mem = sources.TimescaleSource(self.dsn), sources.FrameSource(self.frame)
        start = windows.day_starts(cfg, dt.date.fromisoformat(RH.spec()["start_local_date"]), 2)
        for g in HS.groups(house, cfg):
            ids = sorted({x for v in HS.signals_needed(house, g, cfg).values() for x in v if x})
            a = windows.build(house, g, db.hourly(ids, start[0], start[1] + dt.timedelta(hours=1)), cfg, start[0])[0]
            b = windows.build(house, g, mem.hourly(ids, start[0], start[1] + dt.timedelta(hours=1)), cfg, start[0])[0]
            for name in ("T", "T_next", "Q", "T_out", "T_water", "solar"):
                np.testing.assert_allclose(
                    getattr(a, name), getattr(b, name), rtol=1e-9, atol=1e-9, err_msg=f"{g.id} {name}"
                )
            np.testing.assert_allclose(a.open, b.open, atol=TOLERANCE, err_msg=f"{g.id} open")
            np.testing.assert_array_equal(a.mask, b.mask)


if __name__ == "__main__":
    unittest.main()
