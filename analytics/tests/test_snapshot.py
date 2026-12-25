"""Analytics snapshots: what the app reads must agree with the analytics that produced it."""

import json, pathlib, random, subprocess, sys, tempfile, unittest
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from niagara_analytics import geometry as G, snapshot as S

DIST = ROOT.parent / "dist" / "analytics"


class EnvelopeSnapshotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.hm = G.load()
        cls.data = S.envelope_snapshot(cls.hm)

    def test_every_combination_is_tabulated_and_groups_add_up(self):
        """The page adds the elements up for any choice of the unknowns; the base case is written out to check it against."""
        for phase, p in self.data["phases"].items():
            for el in p["elements"]:
                self.assertEqual(
                    len(el["values"]),
                    np.prod([len(self.data["unknowns"][d]) for d in el["depends"]], dtype=int),
                    el["name"],
                )
                self.assertIn(el["group"], self.data["groups"])
            parts = G.breakdown(self.hm, phase)
            self.assertAlmostEqual(sum(v for k, v in parts.items() if k != "total"), p["total"], places=2)
            self.assertAlmostEqual(parts["total"], p["total"], places=2)

    def test_the_ceilings_and_the_air_are_in_the_total(self):
        table = G.compare(self.hm)
        for phase in self.data["phases"]:
            base = table[(table.case == "base") & (table.phase == phase)].iloc[0]
            for part in ("ceilings", "knee walls", "air leakage"):
                self.assertGreater(base[part], 0, f"{phase} {part}")

    def test_element_lookups_reproduce_the_components(self):
        rng = random.Random(7)
        unknowns = self.data["unknowns"]
        for phase, p in self.data["phases"].items():
            for _ in range(6):
                choice = {k: rng.choice(v) for k, v in unknowns.items()}
                parts = {c.name: c for c in G.components(self.hm, phase, **choice)}
                for el in p["elements"]:
                    v = el["values"]["|".join(choice[d] for d in el["depends"])]
                    self.assertAlmostEqual(v["ua"], parts[el["name"]].ua, places=2, msg=el["name"])

    def test_dependencies_are_the_physical_ones(self):
        els = {e["key"]: e for e in self.data["phases"]["current"]["elements"]}
        self.assertEqual(els["masonry:left"]["depends"], [])
        self.assertEqual(els["window:left3"]["depends"], ["windows"])
        self.assertEqual(
            sorted(els["basement_below"]["depends"]), ["basement_depth_ft", "basement_insulation", "foundation_wall"]
        )
        self.assertEqual(
            [els["roof:front"]["depends"], els["knee_walls:rear"]["depends"]], [[], ["vented_attic_insulation"]]
        )
        self.assertEqual(els["air_leakage"]["depends"], [])
        self.assertEqual(els["basement_air_leakage"]["depends"], ["basement_depth_ft"])
        self.assertEqual(els["first_floor"]["depends"], [])
        self.assertEqual(els["basement_floor"]["depends"], ["basement_depth_ft"])


class HouseSnapshotTests(unittest.TestCase):
    def test_every_surface_maps_to_an_envelope_element(self):
        hm = G.load()
        house, env = S.house_snapshot(hm), S.envelope_snapshot(hm)
        for phase, p in house["phases"].items():
            keys = {e["key"] for e in env["phases"][phase]["elements"]}
            shown = set(p["meshes"]) - {"context"}
            self.assertEqual(shown - keys, set(), phase)
            windows = {f"window:{o['name']}" for o in p["openings"] if o["kind"] == "window"}
            self.assertEqual(windows - set(p["meshes"]), set(), phase)
            for positions in p["meshes"].values():
                self.assertEqual(len(positions) % 9, 0)
                self.assertTrue(all(isinstance(v, int) for v in positions[:90]))
        self.assertEqual(set(house["basement_depth_m"]), set(hm.unknowns.basement_depth_ft))
        self.assertTrue(all(0 < p["altitude"] <= 90 for path in house["sun_paths"] for p in path["points"]))

    def test_wall_strips_add_up_to_the_wall_elements(self):
        """Per-room heat loss takes the strips a room touches, so the strips of a wall must add up to the
        wall the envelope uses: within a few percent, or one strip of a storey (a one-foot return on an
        eight-foot wall) on a small wall, for sampling noise and the returns at the wall's ends."""
        hm = G.load()
        house = S.house_snapshot(hm)
        tolerance, one_strip_ft2 = 0.04, 8.0
        for phase, p in house["phases"].items():
            strips = {}
            for floor, side, plane, u, key, area, boundary, _room in p["wall_strips"]:
                self.assertIn(floor, (1, 2))
                self.assertEqual(side, key.split(":")[1])
                strips[key, boundary] = strips.get((key, boundary), 0.0) + area
            model = {}
            for c in G.components(hm, phase):
                k = (S.element_key(c), c.boundary)
                if k[0] in {key for key, _ in strips}:
                    model[k] = model.get(k, 0.0) + c.area_ft2
            self.assertEqual(set(model), set(strips), phase)
            for k, area in strips.items():
                self.assertAlmostEqual(
                    area, model[k], delta=max(tolerance * model[k], one_strip_ft2), msg=f"{phase} {k}"
                )
            levels = [f["level"] for f in p["floors"]]
            self.assertEqual(levels, [1, 2])
            self.assertTrue(all(f["floor_ft"] < f["cut_ft"] for f in p["floors"]))
            by_name = {o["name"]: o for o in p["openings"]}
            # the schedule puts left3 on the left wall (x = 0) about 29 ft back from the street face
            self.assertAlmostEqual(by_name["left3"]["plane_ft"], 0.0, places=1)
            self.assertAlmostEqual(by_name["left3"]["u_mid_ft"], 29.2, delta=0.5)


class SolarAndRoomsTests(unittest.TestCase):
    def test_shipped_solar_is_ordered_by_shading(self):
        doc = json.loads((DIST / "solar.json").read_text())
        for phase, p in doc["data"]["phases"].items():
            for name, w in [*p["windows"].items(), *p["surfaces"].items()]:
                k = w["kwh"]
                self.assertGreaterEqual(k["open_sky"] + 1e-6, k["self_shaded"], name)
                self.assertGreaterEqual(k["self_shaded"] + 1e-6, k["with_neighbours"], name)
            self.assertLessEqual({"roof:front", "roof:rear"}, set(p["surfaces"]))
            glass = sum(
                w["kwh"]["with_neighbours"] for w in p["windows"].values() if w["boundary"] in ("outdoors", "basement")
            )
            solid = sum(x["kwh"]["with_neighbours"] for x in p["surfaces"].values())
            self.assertAlmostEqual(p["into_house_kwh"]["with_neighbours"], glass + solid, delta=0.1)

    def test_shipped_rooms_are_a_labelled_simulation_and_needs_explain_publishing(self):
        doc = json.loads((DIST / "rooms.simulation.json").read_text())
        self.assertEqual(doc["source"], "simulation")
        for r in doc["data"]["rooms"]:
            self.assertEqual(r["published"], not r["needs"], r["id"])
            self.assertLessEqual(r["ua"]["lo"], r["ua"]["mean"])
            self.assertLessEqual(r["ua"]["mean"], r["ua"]["hi"])


class OutputTests(unittest.TestCase):
    def test_documents_and_files(self):
        with self.assertRaises(ValueError):
            S.document("weather", {}, "house_model")
        with self.assertRaises(ValueError):
            S.document("rooms", {}, "guess")
        with tempfile.TemporaryDirectory() as d:
            paths = S.write_files(
                [S.document("solar", {"x": 1}, "house_model"), S.document("rooms", {"rooms": []}, "simulation")], d
            )
            self.assertEqual([p.name for p in paths], ["solar.json", "rooms.simulation.json"])
        with self.assertRaises(ValueError):
            S.write_database([S.document("rooms", {}, "simulation")], "")

    def test_cli_writes_snapshots(self):
        with tempfile.TemporaryDirectory() as d:
            subprocess.run(
                [sys.executable, "-m", "niagara_analytics", "snapshot", "--kinds", "envelope", "--to", d],
                cwd=ROOT,
                check=True,
                capture_output=True,
            )
            doc = json.loads((pathlib.Path(d) / "envelope.json").read_text())
            self.assertEqual(
                (doc["kind"], doc["source"], doc["schema_version"]), ("envelope", "house_model", S.SCHEMA_VERSION)
            )


if __name__ == "__main__":
    unittest.main()
