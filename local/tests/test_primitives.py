import unittest, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from primitives import coerce, water_heat_btu_per_hour, normalize_viessmann, counter_transition


class TestContracts(unittest.TestCase):
    def test_thermal(self):
        self.assertAlmostEqual(water_heat_btu_per_hour(1.65, 108.8, 95.8), 10725)
        self.assertEqual(water_heat_btu_per_hour(0, 100, 90), 0)
        self.assertEqual(water_heat_btu_per_hour(2, 95, 100), -5000)
        self.assertIsNone(water_heat_btu_per_hour(None, 100, 90))
        self.assertIsNone(water_heat_btu_per_hour(-1, 100, 90))

    def test_normalize(self):
        f = {"properties": {"value": {"value": 42.6, "unit": "celsius"}, "status": {"value": "connected"}}}
        self.assertAlmostEqual(normalize_viessmann(f, "value", "°F"), 108.68)
        self.assertIsNone(normalize_viessmann({"properties": {"status": {"value": "error"}}}, "value", "°F"))
        self.assertFalse(coerce("boolean", "OFF"))
        self.assertTrue(coerce("boolean", "ON"))
        self.assertRaises(ValueError, coerce, "number", True)
        self.assertRaises(ValueError, coerce, "number", float("inf"))

    def test_cycle_gaps(self):
        self.assertIsNone(counter_transition(13, 14, False, True))
        self.assertEqual(counter_transition(13, 14, True, True), "unobserved_start")
        self.assertEqual(counter_transition(13, 16, False, True), "unobserved_start")
        self.assertEqual(counter_transition(13, 2, True, False), "counter_reset")

    def test_model(self):
        m = json.loads((ROOT / "config/system.json").read_text())
        for k in m:
            self.assertEqual(len(m[k]), len({x["id"] for x in m[k]}), k)
        assets = {x["id"] for x in m["assets"]}
        ports = {x["id"]: x for x in m["ports"]}
        sources = {x["id"] for x in m["sources"]}
        zones = {x["id"] for x in m["zones"]}
        for p in ports.values():
            self.assertIn(p["asset_id"], assets)
        for e in m["connections"]:
            a, b = ports[e["from_port"]], ports[e["to_port"]]
            self.assertEqual(a["medium"], b["medium"])
            self.assertNotEqual(a["direction"], "in")
            self.assertNotEqual(b["direction"], "out")
        for s in m["signals"]:
            self.assertIn(s["source_id"], sources)
            if s["asset_id"] is not None:
                self.assertIn(s["asset_id"], assets)
            if s["zone_id"] is not None:
                self.assertIn(s["zone_id"], zones)
        self.assertEqual(sum(z["meta"]["emitter_count"] for z in m["zones"] if z["manifold_id"] == "radman"), 7)
        mappings = json.loads((ROOT / "config/mqtt-bindings.json").read_text())
        expected = {s["id"] for s in m["signals"] if s["source_id"] == "mqtt"}
        self.assertEqual({v["signal_id"] for v in mappings.values()}, expected)


if __name__ == "__main__":
    unittest.main()
