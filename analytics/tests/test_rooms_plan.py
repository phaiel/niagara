"""Rooms on the plans: the config holds together, every room sits inside its floor's walls without overlapping
another, the zones it names exist, and the page reads every setting the library passes it."""
import json
import pathlib
import re
import unittest

from niagara_analytics import geometry as G, rooms_plan as RP, snapshot as S

ROOT = pathlib.Path(__file__).resolve().parents[2]
SYSTEM = json.loads((ROOT / "local" / "config" / "system.json").read_text())
# The page: app.js and the view scripts index.html loads after it (Plan mode reads the design.view settings).
APP = "\n".join((ROOT / "dist" / f).read_text() for f in ["app.js"] + re.findall(r'<script src="\./(views/[^"]+\.js)"', (ROOT / "dist" / "index.html").read_text()))


class RoomsPlanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.hm, cls.plan = G.load(), RP.load()
        cls.drawings = {phase: RP.plan_drawing(cls.hm, cls.plan, phase) for phase in cls.hm.phase.compare}

    def test_rooms_link_to_zones_and_emitters_that_exist(self):
        zones = {z["id"]: z for z in SYSTEM["zones"]}
        assets = {a["id"] for a in SYSTEM["assets"]}
        for r in self.plan.room:
            if r.zone:
                self.assertIn(r.zone, zones, r.id)
                self.assertIn(zones[r.zone]["meta"]["emitter_id"], assets, r.id)
        today = {r.zone for r in self.plan.room if r.phase == self.hm.phase.installed and r.zone}
        self.assertEqual(today, set(zones), "every zone heats a room on today's plan")

    def test_each_floor_has_walls_and_rooms_sit_inside_them_without_overlap(self):
        from shapely.geometry import box, Polygon
        from shapely.ops import unary_union
        for phase, levels in self.drawings.items():
            for level, d in levels.items():
                self.assertTrue(d["walls"], f"{phase} {level}")
                footprint = unary_union([Polygon(list(zip(p[0][::2], p[0][1::2]))) for p in d["walls"]]).envelope
                rooms = [r for r in self.plan.room if r.phase == phase and str(r.level) == level]
                shapes = {r.id: unary_union([box(*rect) for rect in r.rects_ft]) for r in rooms}
                for rid, shape in shapes.items():
                    self.assertTrue(footprint.contains(shape), f"{phase} {rid} outside the walls")
                ids = sorted(shapes)
                for i, a in enumerate(ids):
                    for b in ids[i + 1:]:
                        self.assertLess(shapes[a].intersection(shapes[b]).area, 0.01, f"{phase}: {a} overlaps {b}")

    def test_todays_plan_borrows_only_the_walls_the_renovation_keeps(self):
        today, renovated = self.drawings["current"], self.drawings["renovated"]
        bands = {r.level: r.d_ft for r in self.plan.plan.retained}
        for level in ("1", "2"):
            lo, hi = bands[int(level)]
            for poly in today[level]["partitions"]:
                ds = poly[0][1::2]
                self.assertTrue(lo - 1e-6 <= min(ds) and max(ds) <= hi + 1e-6)
        self.assertTrue(today["2"]["drawn_walls"])
        self.assertFalse(renovated["2"]["drawn_walls"])

    def test_config_rejects_bad_rooms(self):
        good = self.plan.room[0].model_dump()
        for bad in ({**good, "rects_ft": [[5, 5, 1, 9]]}, {**good, "zone": None, "name": None},
                    {**good, "radiant": "warmboard", "emitters": "zone"}, {**good, "level": 3}):
            with self.assertRaises(ValueError):
                RP.Room.model_validate(bad)
        data = self.plan.model_dump()
        data["room"][0]["radiant"] = "no_such_floor"
        with self.assertRaises(ValueError):
            RP.RoomsPlan.model_validate(data)

    def test_config_rejects_bad_plan_view_settings(self):
        data = self.plan.model_dump()
        for path, value in ((("view", "held_steps"), 0), (("view", "strip_tick_f"), -10), (("view", "supply_step_f"), 0),
                            (("view", "held_tolerance_f"), 0), (("view", "short_strong_f"), 0),
                            (("view", "cover_with", "height_in"), "99"), (("view", "cover_with", "type"), "panel"),
                            (("supply_range_f",), (190, 90)), (("default_supply_f", "radiators"), 200)):
            bad = json.loads(json.dumps(data))
            node = bad["design"]
            for k in path[:-1]:
                node = node[k]
            node[path[-1]] = value
            with self.assertRaises(ValueError, msg=str(path)):
                RP.RoomsPlan.model_validate(bad)

    def test_the_page_reads_every_setting_in_the_library(self):
        lib = RP.library(self.plan)
        names = set()
        def walk(d, skip=False):
            for k, v in d.items():
                if not skip:
                    names.add(k)
                walk(v, skip=k in ("types", "edr_per_section", "derate", "radiant", "ceiling_height_ft", "default_supply_f",
                                   "current", "renovated", "column", "tube")) if isinstance(v, dict) else None
        walk({k: v for k, v in lib.items() if k != "source"})
        unread = sorted(n for n in names if not re.search(r"\b" + re.escape(n) + r"\b", APP))
        self.assertEqual(unread, [], "settings nothing on the page reads")

    def test_house_snapshot_carries_the_plan(self):
        house = S.house_snapshot(self.hm)
        for phase in self.hm.phase.compare:
            self.assertEqual(set(house["phases"][phase]["plan"]), {"1", "2"})
            self.assertEqual([r["id"] for r in house["phases"][phase]["rooms"]], [r.id for r in self.plan.room if r.phase == phase])
        self.assertEqual(house["rooms_library"]["emitters"]["edr_btuh_per_ft2"], self.plan.emitters.edr_btuh_per_ft2)


if __name__ == "__main__":
    unittest.main()
