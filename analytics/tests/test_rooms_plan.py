"""Rooms on the plans: the config holds together, every room sits inside its floor's walls without overlapping
another, the zones it names exist, and the page reads every setting the library passes it."""

import json
import pathlib
import re
import unittest

from niagara_analytics import geometry as G, rooms_plan as RP, snapshot as S

ROOT = pathlib.Path(__file__).resolve().parents[2]
SYSTEM = json.loads((ROOT / "local" / "config" / "system.json").read_text())
# Every script index.html loads.
APP = "\n".join(
    (ROOT / "dist" / f).read_text()
    for f in re.findall(r'<script src="\./([^"]+\.js)"', (ROOT / "dist" / "index.html").read_text())
)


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

    def test_each_floor_has_walls_and_rooms_sit_inside_the_house(self):
        from shapely.geometry import Polygon
        from shapely.ops import unary_union

        for phase, levels in self.drawings.items():
            footprint = unary_union(
                [Polygon(list(zip(p[0][::2], p[0][1::2]))) for d in levels.values() for p in d["walls"]]
            ).envelope
            for level, d in levels.items():
                self.assertTrue(d["walls"], f"{phase} {level}")
            for r in self.plan.room:
                if r.phase == phase:
                    self.assertTrue(footprint.contains(RP.outline(r)), f"{phase} {r.id} outside the walls")

    def test_rooms_cover_each_floor(self):
        """A gap or an overlap between rooms is an error, so no interior space goes without a temperature."""
        for edge, error in ((21.0, "belongs to no room"), (23.0, "overlap")):
            data = self.plan.model_dump()
            closet = next(r for r in data["room"] if r["id"] == "closet1")
            x0, d0, _, d1 = closet["rects_ft"][0]
            closet["rects_ft"] = [(x0, d0, edge, d1)]
            with self.assertRaisesRegex(ValueError, error):
                RP.RoomsPlan.model_validate(data)

    def test_a_wall_belongs_to_the_room_behind_it(self):
        rooms = [r for r in self.plan.room if r.phase == "current"]
        for level, side, plane, u, want in (
            (1, "left", 0.0, 29.0, "living"),
            (1, "back", 50.5, 20.0, "rear"),
            (1, "front", 8.833, 24.0, "living"),
            (1, "back", 50.5, 9.5, "laundry"),
            (2, "back", 50.5, 26.0, None),
        ):  # the gable over the eaves has none
            self.assertEqual(RP.owner(rooms, level, side, plane, u), want, (level, side, u))

    def test_heat_grid_holds_every_room_with_its_walls_and_doorways(self):
        house = S.house_snapshot(self.hm)
        marks = "0123456789abcdefghijklmnopqrstuvwxyz"
        for phase, p in house["phases"].items():
            grid, rooms = p["heat_grid"], [r for r in self.plan.room if r.phase == phase]
            for i, room in enumerate(rooms):
                if room.attic:
                    self.assertNotIn(
                        marks[i],
                        "".join(grid["levels"][str(room.level)]["rooms"]),
                        "the attic is not part of the house",
                    )
                    continue
                cells = sum(row.count(marks[i]) for row in grid["levels"][str(room.level)]["rooms"])
                self.assertAlmostEqual(
                    cells * grid["cell_ft"] ** 2,
                    RP.outline(room).area,
                    delta=RP.outline(room).length * grid["cell_ft"] / 2,
                    msg=f"{phase} {room.id}",
                )
        rooms = [r.id for r in self.plan.room if r.phase == "current"]
        bed, hall = marks[rooms.index("left_bed")], marks[rooms.index("hallway")]
        level = house["phases"]["current"]["heat_grid"]["levels"]["2"]
        between = {
            level["right"][j][i]
            for j, row in enumerate(level["rooms"])
            for i in range(len(row) - 1)
            if row[i] + row[i + 1] == bed + hall
        }
        self.assertEqual(between, {RP.PARTITION}, "a wall right across; the doorway in it is listed on its own")
        doors = {frozenset(o["rooms"]): o for o in house["phases"]["current"]["heat_grid"]["doorways"]}
        door = doors[frozenset(("left_bed", "hallway"))]
        self.assertAlmostEqual(door["width_ft"], 2.7, delta=0.2)
        self.assertEqual(door["axis"], "right")
        self.assertFalse(doors[frozenset(("hallway", "hall2"))]["closed"], "the hallway door stands open")
        shut = {tuple(sorted(k)) for k, o in doors.items() if o["closed"]}
        self.assertEqual(
            shut,
            {
                ("hall1", "rear"),
                ("hallway", "left_bed"),
                ("hallway", "right_bed"),
                ("front_bed", "hallway"),
                ("closet1", "living"),
                ("closet4", "left_bed"),
                ("rear", "rear_closet"),
                ("front_bed", "front_closet_n"),
                ("front_bed", "front_closet_s"),
            },
            "bedrooms and closets; baths and the fridge stand open",
        )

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
        for bad in (
            {**good, "rects_ft": [[5, 5, 1, 9]]},
            {**good, "zone": None, "name": None},
            {**good, "radiant": "warmboard", "emitters": "zone"},
            {**good, "level": 3},
        ):
            with self.assertRaises(ValueError):
                RP.Room.model_validate(bad)
        data = self.plan.model_dump()
        data["room"][0]["radiant"] = "no_such_floor"
        with self.assertRaises(ValueError):
            RP.RoomsPlan.model_validate(data)

    def test_config_rejects_bad_plan_view_settings(self):
        data = self.plan.model_dump()
        for path, value in (
            (("view", "cover_with", "height_in"), "99"),
            (("view", "cover_with", "type"), "panel"),
            (("supply_range_f",), (190, 90)),
            (("default_supply_f", "radiators"), 200),
        ):
            bad = json.loads(json.dumps(data))
            node = bad["design"]
            for k in path[:-1]:
                node = node[k]
            node[path[-1]] = value
            with self.assertRaises(ValueError, msg=str(path)):
                RP.RoomsPlan.model_validate(bad)

    def test_heat_map_settings_are_checked(self):
        for name, value in (
            ("color_tail", 0.6),
            ("sight_rays", 0),
            ("air_share", 1.5),
            ("cell_ft", 0.0),
            ("closed_door_btuh_per_f", 0.0),
            ("spread_share", 1.5),
        ):
            data = self.plan.model_dump()
            data["heat_map"][name] = value
            with self.assertRaises(ValueError, msg=name):
                RP.RoomsPlan.model_validate(data)

    def test_the_page_reads_every_setting_in_the_library(self):
        lib = RP.library(self.plan)
        names = set()

        def walk(d, skip=False):
            for k, v in d.items():
                if not skip:
                    names.add(k)
                walk(
                    v,
                    skip=k
                    in (
                        "types",
                        "edr_per_section",
                        "derate",
                        "radiant",
                        "ceiling_height_ft",
                        "people_share",
                        "default_supply_f",
                        "current",
                        "renovated",
                        "column",
                        "tube",
                    ),
                ) if isinstance(v, dict) else None

        walk({k: v for k, v in lib.items() if k != "source"})
        unread = sorted(n for n in names if not re.search(r"\b" + re.escape(n) + r"\b", APP))
        self.assertEqual(unread, [], "settings nothing on the page reads")

    def test_house_snapshot_carries_the_plan(self):
        house = S.house_snapshot(self.hm)
        for phase in self.hm.phase.compare:
            self.assertEqual(set(house["phases"][phase]["plan"]), {"1", "2"})
            self.assertEqual(
                [r["id"] for r in house["phases"][phase]["rooms"]], [r.id for r in self.plan.room if r.phase == phase]
            )
        self.assertEqual(house["rooms_library"]["emitters"]["edr_btuh_per_ft2"], self.plan.emitters.edr_btuh_per_ft2)


if __name__ == "__main__":
    unittest.main()
