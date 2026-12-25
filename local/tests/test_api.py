import pathlib, sys, unittest, json, datetime as dt, contextlib

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import api as api
import home_assistant as ha

MODEL = json.loads((ROOT / "config/system.json").read_text())


@contextlib.contextmanager
def connection():
    yield None


def model(_):
    return MODEL


class ContractTests(unittest.TestCase):
    def test_cursor(self):
        a, status, h = api.route("/api/assets", "per_page=2", connection, model)
        self.assertEqual(status, 200)
        self.assertEqual(len(a), 2)
        b, _, _ = api.route("/api/assets", "per_page=2&after_cursor=" + h["X-After-Cursor"], connection, model)
        self.assertLess(b[0]["id"], a[-1]["id"])
        with self.assertRaises(api.APIError):
            api.route("/api/assets", "per_page=101", connection, model)

    def test_nesting(self):
        a, _, _ = api.route("/api/assets/boiler", "", connection, model)
        self.assertTrue(a["ports"])
        self.assertTrue(a["signals"])
        children, _, _ = api.route("/api/assets/boiler/ports", "", connection, model)
        self.assertEqual(a["ports"], children)
        z, _, _ = api.route("/api/zones/living", "", connection, model)
        self.assertEqual(z["room"]["id"], "room_living")
        self.assertNotIn("zones", z["room"])
        bare, _, _ = api.route("/api/assets/boiler", "include=none", connection, model)
        self.assertNotIn("ports", bare)
        with self.assertRaises(api.APIError):
            api.route("/api/assets/boiler", "include=unknown", connection, model)

    def test_range(self):
        a, _, _ = api.route("/api/signals", "expected_seconds[gte]=120&expected_seconds[lte]=180", connection, model)
        self.assertTrue(a)
        self.assertTrue(all(120 <= x["expected_seconds"] <= 180 for x in a))
        a, _, _ = api.route("/api/signals", "expected_seconds[gte]=180&expected_seconds[lte]=120", connection, model)
        self.assertEqual(a, [])

    def test_relative(self):
        anchor = dt.datetime(2026, 3, 31, tzinfo=dt.timezone.utc)
        conds = api.ranges(
            "observations",
            {"observed_at[in_the_last][amount]": "1", "observed_at[in_the_last][unit]": "months"},
            anchor,
        )
        self.assertEqual(conds[0][2].day, 28)

    def test_dry_runs_share_the_preview_the_server_returns(self):
        body = dict(from_port_id="boiler.supply", to_port_id="radpump.in", kind="supply")
        before = json.dumps(MODEL)
        a, _, _ = api.route("/api/connections", "simulate=true", connection, model, body, "POST")
        self.assertEqual(
            (a["object"], a["simulated"], a["resource"]["to_port_id"]), ("configuration_simulation", True, "radpump.in")
        )
        self.assertEqual(a["connection"], a["resource"])
        self.assertEqual(before, json.dumps(MODEL))
        for query, bad, status in (("simulate=true", dict(body, kind="control"), 422), ("", body, 405)):
            with self.assertRaises(api.APIError) as e:
                api.route("/api/connections", query, connection, model, bad, "POST")
            self.assertEqual(e.exception.status, status)

    def test_ha(self):
        spec = dict(data_type="number", unit="°F", binding=dict(attribute="current_temperature", unit="°C"))
        entity = dict(state="heat", attributes=dict(current_temperature=20, hvac_action="idle"))
        self.assertEqual(ha.normalize(entity, spec), 68)
        call = dict(
            data_type="boolean",
            binding=dict(attribute="hvac_action", value_map=dict(heating=True, idle=False, off=False)),
        )
        self.assertIs(ha.normalize(entity, call), False)
        self.assertIsNone(ha.normalize(dict(entity, state="unavailable"), call))
        self.assertIsNone(ha.normalize(entity, dict(spec, binding=dict(attribute="current_temperature"))))


class AnalyticsSnapshotTests(unittest.TestCase):
    BUNDLED = {
        "envelope": dict(
            kind="envelope",
            source="house_model",
            schema_version=1,
            computed_at="2026-12-22T18:00:00+00:00",
            data={"total": 1},
        ),
        "rooms": dict(
            kind="rooms",
            source="simulation",
            schema_version=1,
            computed_at="2026-12-22T18:00:00+00:00",
            data={"rooms": []},
        ),
    }

    def test_bundled_snapshots_are_served_and_simulations_are_not(self):
        listed, status, _ = api.route("/api/analytics_snapshots", "", connection, model, bundled=lambda: self.BUNDLED)
        self.assertEqual(status, 200)
        self.assertEqual([x["kind"] for x in listed], ["envelope"])
        self.assertNotIn("data", listed[0])
        one, _, _ = api.route("/api/analytics_snapshots/envelope", "", connection, model, bundled=lambda: self.BUNDLED)
        self.assertEqual(
            (one["object"], one["source"], one["data"]), ("analytics_snapshot", "house_model", {"total": 1})
        )
        for kind in ("rooms", "weather"):
            with self.assertRaises(api.APIError) as e:
                api.route("/api/analytics_snapshots/" + kind, "", connection, model, bundled=lambda: self.BUNDLED)
            self.assertEqual(e.exception.status, 404)

    def test_database_snapshot_wins_over_bundled(self):
        class C:
            def execute(self, sql, *a):
                assert "analytics_snapshot" in sql
                return [
                    dict(
                        kind="envelope",
                        computed_at=dt.datetime(2026, 12, 23, tzinfo=dt.timezone.utc),
                        source="house_model",
                        schema_version=1,
                        payload={"total": 2},
                    )
                ]

        @contextlib.contextmanager
        def db():
            yield C()

        one, _, _ = api.route("/api/analytics_snapshots/envelope", "", db, model, bundled=lambda: self.BUNDLED)
        self.assertEqual(one["data"], {"total": 2})
        self.assertTrue(one["computed_at"].startswith("2026-12-23"))

    def test_shipped_snapshots_match_their_kinds(self):
        for path in sorted((ROOT.parent / "dist/analytics").glob("*.json")):
            d = json.loads(path.read_text())
            self.assertEqual(path.name.split(".")[0], d["kind"])
            self.assertEqual(d["schema_version"], 1)
            self.assertEqual(path.name.count(".") == 2, d["source"] == "simulation")


if __name__ == "__main__":
    unittest.main()
