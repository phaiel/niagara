"""Integration tests for the migrations against a real TimescaleDB.

Skipped unless NIAGARA_TEST_PG is set to a libpq connection string for a server where the
user may create databases, e.g. NIAGARA_TEST_PG="host=/tmp port=5433 user=postgres".
Each run creates and drops its own database.
"""

import os, pathlib, sys, unittest, datetime as dt, uuid, json

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

DSN = os.getenv("NIAGARA_TEST_PG")
VECTORS = json.loads((pathlib.Path(__file__).resolve().parents[2] / "tests/contract-vectors.json").read_text())
MIGRATIONS = sorted((pathlib.Path(__file__).resolve().parents[1] / "migrations").glob("[0-9][0-9][0-9]_*.sql"))
OLD_LATEST = """SELECT DISTINCT ON (signal_id) signal_id,source_id,time,source_time,received_at,
  value_number,value_bool,value_text,quality FROM observation ORDER BY signal_id,time DESC,received_at DESC"""
UTC = dt.timezone.utc


@unittest.skipUnless(DSN, "set NIAGARA_TEST_PG to run TimescaleDB integration tests")
class TimeseriesMigrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import psycopg

        cls.psycopg = psycopg
        cls.db = "niagara_test_" + uuid.uuid4().hex[:8]
        with psycopg.connect(DSN, autocommit=True) as c:
            c.execute(f'CREATE DATABASE "{cls.db}"')
        cls.dsn = f"{DSN} dbname={cls.db}"
        cls.migrate()
        cls.migrate()  # every start re-runs all migrations; the second pass must be a no-op

    @classmethod
    def tearDownClass(cls):
        with cls.psycopg.connect(DSN, autocommit=True) as c:
            c.execute(f'DROP DATABASE IF EXISTS "{cls.db}" WITH (FORCE)')

    @classmethod
    def migrate(cls):
        with cls.psycopg.connect(cls.dsn) as c:
            for m in MIGRATIONS:
                c.execute(m.read_text(), prepare=False)

    def conn(self, **kw):
        return self.psycopg.connect(self.dsn, **kw)

    def seed(self, c, signals):
        c.execute("INSERT INTO source(id,label,kind) VALUES('s','test','mqtt') ON CONFLICT DO NOTHING")
        for sid, kind in signals:
            c.execute(
                "INSERT INTO signal(id,label,data_type,source_id) VALUES(%s,%s,%s,'s') ON CONFLICT DO NOTHING",
                (sid, sid, kind),
            )

    def test_01_latest_matches_old_definition(self):
        t0 = dt.datetime(2026, 1, 1, tzinfo=UTC)
        with self.conn() as c:
            self.seed(c, [("a", "number"), ("b", "boolean"), ("empty", "number")])
            for h in range(48):
                c.execute(
                    "INSERT INTO observation(time,signal_id,source_id,value_number,quality) VALUES(%s,'a','s',%s,'good')",
                    (t0 + dt.timedelta(hours=h), float(h)),
                )
                c.execute(
                    "INSERT INTO observation(time,signal_id,source_id,value_bool,quality) VALUES(%s,'b','s',%s,'good')",
                    (t0 + dt.timedelta(hours=h), h % 2 == 0),
                )
            c.execute(
                "UPDATE observation SET quality='invalid', value_number=NULL WHERE signal_id='a' AND time=%s",
                (t0 + dt.timedelta(hours=47),),
            )
            old = c.execute(OLD_LATEST + "").fetchall()
            new = c.execute("SELECT * FROM latest_observation ORDER BY signal_id").fetchall()
            self.assertEqual(sorted(old), sorted(new))
            self.assertNotIn("empty", [r[0] for r in new])  # signals with no data stay absent
            one = c.execute("SELECT quality FROM latest_observation WHERE signal_id='a'").fetchone()
            self.assertEqual(one[0], "invalid")  # newest row wins even when bad; nothing stale is promoted

    def test_02_filtered_lookup_probes_one_signal(self):
        with self.conn() as c:
            plan = "\n".join(r[0] for r in c.execute("EXPLAIN SELECT * FROM latest_observation WHERE signal_id='a'"))
            self.assertNotIn("Sort", plan.split("Limit")[0])  # no sort above the per-signal LIMIT 1

    def test_03_compressed_history_accepts_late_and_duplicate_rows(self):
        t0 = dt.datetime(2025, 6, 1, tzinfo=UTC)
        with self.conn() as c:
            self.seed(c, [("old", "number")])
            for h in range(24):
                c.execute(
                    "INSERT INTO observation(time,signal_id,source_id,value_number,quality) VALUES(%s,'old','s',%s,'good')",
                    (t0 + dt.timedelta(hours=h), 1.0),
                )
        with self.conn(autocommit=True) as c:
            n = c.execute(
                "SELECT count(compress_chunk(ch, true)) FROM show_chunks('observation', older_than => INTERVAL '7 days') ch"
            ).fetchone()[0]
            self.assertGreater(n, 0)
            dup = c.execute(
                "INSERT INTO observation(time,signal_id,source_id,value_number,quality) VALUES(%s,'old','s',99,'good') ON CONFLICT DO NOTHING RETURNING 1",
                (t0,),
            ).fetchone()
            self.assertIsNone(dup)  # primary key still enforced inside a compressed chunk
            late = c.execute(
                "INSERT INTO observation(time,signal_id,source_id,value_number,quality) VALUES(%s,'old','s',2,'good') ON CONFLICT DO NOTHING RETURNING 1",
                (t0 + dt.timedelta(minutes=30),),
            ).fetchone()
            self.assertEqual(late, (1,))
            latest = c.execute("SELECT value_number FROM latest_observation WHERE signal_id='old'").fetchone()[0]
            self.assertEqual(latest, 1.0)  # 23:00 row is still newest

    def test_05_policies_follow_config(self):
        import storage_policies

        cfg = storage_policies.load()
        with self.conn(autocommit=True) as c:
            storage_policies.apply(c)
            storage_policies.apply(c)  # re-applying replaces, never duplicates
            jobs = c.execute(
                "SELECT proc_name, schedule_interval::text, config FROM timescaledb_information.jobs "
                "WHERE proc_name IN ('policy_refresh_continuous_aggregate', 'policy_compression') ORDER BY proc_name"
            ).fetchall()
            self.assertEqual([j[0] for j in jobs], ["policy_compression", "policy_refresh_continuous_aggregate"])
            compress_after = c.execute("SELECT %s::interval", (cfg["compression"]["compress_after"],)).fetchone()[0]
            self.assertEqual(
                c.execute("SELECT (%s::jsonb->>'compress_after')::interval", (json.dumps(jobs[0][2]),)).fetchone()[0],
                compress_after,
            )
            schedule = c.execute("SELECT %s::interval::text", (cfg["rollup_refresh"]["schedule_interval"],)).fetchone()[
                0
            ]
            self.assertEqual(jobs[1][1], schedule)

    def test_04_hourly_rollup_matches_raw(self):
        with self.conn(autocommit=True) as c:
            c.execute("CALL refresh_continuous_aggregate('obs_hourly', NULL, now() - interval '1 hour')")
            got = c.execute(
                "SELECT mean, n FROM obs_hourly WHERE signal_id='old' AND bucket='2025-06-01 00:00+00'"
            ).fetchone()
            self.assertEqual(got, (1.5, 2))  # 00:00 value 1 plus the late 00:30 value 2
            duty = c.execute("SELECT avg(duty) FROM obs_hourly WHERE signal_id='b'").fetchone()[0]
            self.assertAlmostEqual(float(duty), 0.5)
            excluded = c.execute(
                "SELECT count(*) FROM obs_hourly WHERE signal_id='a' AND bucket='2026-01-02 23:00+00'"
            ).fetchone()[0]
            self.assertEqual(excluded, 0)  # invalid rows are not averaged

    def test_06_analytics_snapshots_round_trip(self):
        """Migration 004: the analytics package writes snapshots, the API serves the newest per kind,
        and the table refuses simulated ones."""
        import contextlib, api
        from psycopg.rows import dict_row

        sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "analytics"))
        from niagara_analytics import snapshot as S

        old = S.document("envelope", {"total": 1}, "house_model") | {"computed_at": "2026-12-20T00:00:00+00:00"}
        new = S.document("envelope", {"total": 2}, "house_model") | {"computed_at": "2026-12-21T00:00:00+00:00"}
        S.write_database([old, new], self.dsn)

        @contextlib.contextmanager
        def connection():
            with self.psycopg.connect(self.dsn, row_factory=dict_row) as c:
                yield c

        got, status, _ = api.route(
            "/api/analytics_snapshots/envelope", "", connection, lambda c: {}, bundled=lambda: {}
        )
        self.assertEqual((status, got["data"], got["source"]), (200, {"total": 2}, "house_model"))
        self.assertTrue(got["computed_at"].startswith("2026-12-21"))
        listed, _, _ = api.route("/api/analytics_snapshots", "", connection, lambda c: {}, bundled=lambda: {})
        self.assertEqual([x["kind"] for x in listed], ["envelope"])
        with self.assertRaises(self.psycopg.errors.CheckViolation), self.psycopg.connect(self.dsn) as c:
            c.execute("INSERT INTO analytics_snapshot VALUES ('rooms', now(), 'simulation', 1, '{}')")

    def test_07_radiator_sizes_persist(self):
        """Radiator positions and sizes entered on the House page are saved as the emitter's metadata, in the model
        document the server reads and in the asset table Grafana joins."""
        import mutations
        from psycopg.rows import dict_row

        m = json.loads((pathlib.Path(__file__).resolve().parents[1] / "config" / "system.json").read_text())
        units = {
            "units": [
                {
                    "id": "r1",
                    "floor": 1,
                    "wall": "left",
                    "x_ft": 1.35,
                    "d_ft": 33.08,
                    "length_ft": 2.0,
                    "rating": {"type": "cast_iron_column", "count": 3, "height_in": 26, "sections": 10},
                }
            ],
            "provisional": False,
        }
        with self.psycopg.connect(self.dsn, row_factory=dict_row) as c:
            meta = next(a for a in m["assets"] if a["id"] == "emit_dining")["meta"]
            emitter = mutations.candidate(m, "assets", "emit_dining", {"metadata": {**meta, "plan": units}}, "PATCH")
            mutations.persist(c, m, "assets", emitter, "PATCH")
            doc = c.execute("SELECT document FROM model_configuration WHERE id=1").fetchone()["document"]
            row = c.execute("SELECT meta FROM asset WHERE id='emit_dining'").fetchone()
        self.assertEqual(next(a for a in doc["assets"] if a["id"] == "emit_dining")["meta"]["plan"], units)
        self.assertEqual(row["meta"]["plan"]["units"][0]["rating"]["sections"], 10)

    def test_08_storage_vectors(self):
        """The same rows and tie-breaks run against SQLite in scripts/test-storage.mjs."""
        at = dt.datetime(2026, 2, 1, tzinfo=UTC)
        insert = """INSERT INTO observation(time,signal_id,source_id,received_at,value_number,value_bool,value_text,quality)
                    VALUES(%s,%s,%s,%s,%s,%s,%s,%s)"""
        with self.conn() as c:
            self.seed(c, [("v", "number")] + [(f"latest{i}", "number") for i in range(len(VECTORS["latest"]))])
            c.execute("INSERT INTO source(id,label,kind) VALUES('a','a','mqtt'),('b','b','mqtt')")
        for i, case in enumerate(VECTORS["storage"]):
            with self.subTest(case["name"]), self.conn(autocommit=True) as c:
                row = (at + dt.timedelta(seconds=i), "v", "s", at, *case["values"], case["quality"])
                if case["accepted"]:
                    c.execute(insert, row)
                else:
                    with self.assertRaises(self.psycopg.errors.CheckViolation):
                        c.execute(insert, row)
        for i, case in enumerate(VECTORS["latest"]):
            with self.subTest(case["name"]), self.conn() as c:
                for source, time, received in case["rows"]:
                    c.execute(
                        insert,
                        (
                            at + dt.timedelta(seconds=time),
                            f"latest{i}",
                            source,
                            at + dt.timedelta(seconds=received),
                            1.0,
                            None,
                            None,
                            "good",
                        ),
                    )
                got = c.execute(
                    "SELECT source_id FROM latest_observation WHERE signal_id=%s", (f"latest{i}",)
                ).fetchone()[0]
                self.assertEqual(got, case["source"])

    def test_09_integrity_upgrades_a_database_with_bad_compressed_rows(self):
        """005 on a store that already holds an empty good row in a compressed chunk."""
        bad = dt.datetime(2025, 3, 1, tzinfo=UTC)
        with self.conn(autocommit=True) as c:
            self.seed(c, [("legacy", "number")])
            c.execute("ALTER TABLE observation DROP CONSTRAINT observation_value_present")
            c.execute(
                "INSERT INTO observation(time,signal_id,source_id,quality) VALUES(%s,'legacy','s','good')", (bad,)
            )
            c.execute(
                "SELECT compress_chunk(x, true) FROM show_chunks('observation', older_than => '2025-04-01'::timestamptz) x"
            )
        self.migrate()
        self.migrate()
        with self.conn() as c:
            self.assertEqual(
                c.execute("SELECT quality FROM observation WHERE signal_id='legacy'").fetchone()[0], "invalid"
            )
            self.assertTrue(
                c.execute("SELECT 1 FROM pg_constraint WHERE conname='observation_value_present'").fetchone()
            )

    def test_10_seeding_is_repeatable_and_keeps_edits(self):
        import mutations

        model = json.loads((pathlib.Path(__file__).resolve().parents[1] / "config/system.json").read_text())
        with self.conn() as c:
            for _ in range(2):
                for collection in mutations.COLUMNS:
                    for record in model[collection]:
                        mutations.mirror(c, collection, record, on_conflict="keep")
                c.execute("UPDATE asset SET name='Edited' WHERE id='boiler'")
            self.assertEqual(c.execute("SELECT name FROM asset WHERE id='boiler'").fetchone()[0], "Edited")
            self.assertEqual(c.execute("SELECT count(*) FROM connection").fetchone()[0], len(model["connections"]))


if __name__ == "__main__":
    unittest.main()
