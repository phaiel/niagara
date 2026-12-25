"""The house model: config guards, agreement between the schedules and the 3D model, envelope arithmetic,
shading physics and the solar signal the learner reads."""

import dataclasses, pathlib, subprocess, sys, tomllib, unittest
import numpy as np
import pandas as pd

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from niagara_analytics import geometry as G, sources

SOURCE = "\n".join(
    (ROOT / "niagara_analytics" / f).read_text() for f in ("geometry.py", "rooms_plan.py", "snapshot.py")
)
# Tables keyed by data (layer names, option names, zone ids) rather than by settings.
DATA_TABLES = {"layers", "zones", "heat_capacity_btu_per_ft3_f", "absorptance"}


def january_weather():
    sys.path.insert(0, str(ROOT))
    from eval.solar_january import read_compact

    return read_compact()[["ghi", "dni", "dhi"]]


class ConfigTests(unittest.TestCase):
    def test_loads_and_validates(self):
        cfg = G.load()
        self.assertEqual(cfg.phase.installed, "current")
        for overrides in (
            {"scenario": {"windows": "triple"}},
            {"layers": {"Siding": {"r": 1.0, "r_per_inch": 1.0}}},
            {"scenario": {"basement_insulation": "fibreglass"}},
            {"basement": {"floor": [{"layer": "Granite", "inches": 4.0}]}},
            {"unknowns": {"basement_depth_ft": {"slab": 0.0}}},
            {"sunroom": {"floor_u": {"current": 0.3}}},
            {"heat_capacity_btu_per_ft3_f": {"Granite": 30.0}},
            {"scenario": {"vented_attic_insulation": "r60"}},
            {"site": {"front_azimuth_deg": 400.0}},
            {"site": {"unexpected": 1}},
        ):
            with self.subTest(overrides=overrides), self.assertRaises(ValueError):
                G.load(**overrides)

    def test_every_setting_is_read(self):
        data = tomllib.loads(G.DEFAULT_PATH.read_text())
        keys = [k for section, values in data.items() if section not in DATA_TABLES | {"unknowns"} for k in values]
        keys += [k for spec in data["layers"].values() for k in spec]
        keys += [
            k
            for option in [*data["unknowns"]["windows"].values(), *data["attic"]["space"], *data["attic"]["patch"]]
            for k in option
        ]
        # Scenario keys and the [unknowns] tables of the same names are read together, by name, through chosen().
        generic = set(G.Scenario.model_fields)
        self.assertEqual(set(data["unknowns"]), generic)
        self.assertEqual(sorted({k for k in keys if f".{k}" not in SOURCE and k not in generic}), [])

    def test_every_wall_layer_has_an_r_value_and_every_r_value_is_used(self):
        cfg = G.load()
        used = {
            u.layer
            for u in [
                *cfg.basement.floor,
                *cfg.attic.lining,
                *cfg.roof.layers,
                *(x.fill for x in [*cfg.attic.space, *cfg.attic.patch] if x.fill),
            ]
        }
        used |= {
            u.layer
            for stacks in (cfg.unknowns.basement_insulation, cfg.unknowns.foundation_wall)
            for stack in stacks.values()
            for u in stack
        }
        for phase in cfg.phase.compare:
            for layers in G.building(cfg, phase).wall_layers.values():
                used |= {name for name, _ in layers}
        self.assertEqual(used, set(cfg.layers))


class AtticAndAirTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cfg = G.load()

    def test_u_values_by_hand(self):
        front, rear = G.attics(self.cfg, "current")
        joists = lambda other, inches, r: 0.1 / (other + 1.25 * inches) + 0.9 / (other + r * inches)
        self.assertAlmostEqual(front.roof_u, joists(0.61 + 0.75 * 1.25 + 0.44 + 0.17 + 0.45, 5, 6.5))
        bare, batts, knee = rear.covers
        self.assertAlmostEqual(bare.u, 1 / (0.61 + 0.45 + 0.61))
        self.assertAlmostEqual(batts.u, joists(0.61 + 0.45 + 0.61, 12, 3.2))
        self.assertAlmostEqual(knee.u, 1 / (0.68 + 0.45 + 0.68))
        self.assertAlmostEqual(G.attics(self.cfg, "renovated")[1].covers[0].u, 1 / (0.61 + 0.45 + 30 + 0.61))

    def test_every_ceiling_is_under_the_attic_the_owner_described(self):
        from niagara_analytics import rooms_plan as RP

        plan, space = RP.load(), RP.enclosure(self.cfg, "current")
        area = {r.id: RP.outline(r).area for r in plan.room if r.phase == "current"}
        over = {}
        for c in space.ceilings:
            over.setdefault(c.room, {})[c.cover] = c.area_ft2
        foam, open_, batts = "Foam-insulated roof", "Vented attic", "Vented attic, batts"
        for room in ("front_bed", "front_closet_n", "left_bed", "right_bed", "hallway"):
            self.assertEqual(set(over[room]), {foam}, room)
        for room in ("bath2", "stairs", "hall2", "closet4"):
            self.assertEqual(set(over[room]), {open_}, room)
        for room in ("front_bed", "bath2", "stairs"):
            self.assertAlmostEqual(sum(over[room].values()), area[room], places=3)
        self.assertEqual(
            [r for r, c in over.items() if batts in c], ["laundry"], "the batts protect the laundry and nothing else"
        )
        self.assertTrue(
            100 < sum(over["living"].values()) < area["living"] / 2,
            "part of the living space reaches past the second floor",
        )
        for room in ("closet3", "sunroom", "hall1", "bath1"):  # the attic, a room with its own roof, two under others
            self.assertNotIn(room, over)
        knee = {(k.room, k.cover) for k in space.knee_walls}
        self.assertIn(("front_bed", foam), knee)
        self.assertIn(("stairs", open_), knee)

    def test_each_attic_loses_by_its_own_path(self):
        """Insulated at the roof, only the roof counts, and its knee walls are inside; vented, every ceiling and knee wall
        faces an attic that the rooms below keep above outdoors; closed up without insulation at the roof, the roof is in
        series."""
        parts = {c.name: c.ua for c in G.house_components(self.cfg, "current")}
        front, rear = G.attics(self.cfg, "current")
        self.assertAlmostEqual(parts["ceilings: Foam-insulated roof"], front.roof_u * front.roof_ft2)
        self.assertEqual(parts["knee walls: Foam-insulated roof"], 0.0)
        self.assertAlmostEqual(sum(v for k, v in parts.items() if "Vented" in k), rear.rooms * rear.winter_share)
        self.assertTrue(0 < rear.winter_share < 1)
        insulated = G.attics(self.cfg, "current", vented_attic_insulation="r49")[1]
        self.assertGreater(insulated.winter_share, 0.9, "over insulated ceilings a vented attic is nearly outdoors")
        shut = dataclasses.replace(rear, vent=0.0)
        self.assertAlmostEqual(1 / (shut.rooms * shut.winter_share), 1 / shut.rooms + 1 / shut.roof)
        with self.assertRaises(ValueError):
            G.load(
                attic={
                    "space": [
                        s.model_dump() | {"d_ft": (0.0, 30.0)} if s.id == "front" else s.model_dump()
                        for s in self.cfg.attic.space
                    ]
                }
            )

    def test_attic_balance_agrees_with_ashraes_ventilated_attics(self):
        """ASHRAE Fundamentals tabulates an effective attic resistance R for summer: the heat through the ceiling is
        (sol-air − room) / (ceiling R + R). The attic's heat balance, which also works in January, has to agree
        within a tenth."""
        room, roof_r = 75.0, 1.9  # the table's roof, from its row without ventilation
        for vent, air, sol_air, ceiling, table in (
            (0.1, 80, 120, 10, 2.8),
            (0.1, 80, 160, 10, 2.8),
            (0.1, 80, 120, 20, 3.4),
            (0.1, 90, 140, 10, 2.6),
            (0.1, 100, 160, 20, 3.2),
        ):
            u, up, flow = 1 / ceiling, 1 / roof_r, vent * G.AIR_BTUH_PER_CFM_F
            attic = (up * sol_air + flow * air + u * room) / (up + flow + u)
            self.assertAlmostEqual(
                (attic - room) * u,
                (sol_air - room) / (ceiling + table),
                delta=0.1 * (sol_air - room) / (ceiling + table),
            )

    def test_a_blower_door_result_replaces_the_assumption(self):
        volume = G.house_volume(self.cfg, "current")
        self.assertEqual(
            (G.design_air(self.cfg, "current", volume)["ach"], G.design_air(self.cfg, "current", volume)["source"]),
            (0.6, "assumed"),
        )
        tested = G.load(air_leakage={"blower_door": {"current": {"cfm50": 3000.0, "date": "2027-01-15"}}})
        q4 = 3000 * 0.3048**3 / 60 * (4 / 50) ** 0.65
        area = q4 / (8 / 1.2) ** 0.5 * 1e4
        flow = area / 1000 * (0.000290 * 78 / 1.8 + 0.000137 * (15 * 0.44704) ** 2) ** 0.5
        air = G.design_air(tested, "current", volume)
        self.assertAlmostEqual(air["ach"], flow * 3600 / (volume * 0.3048**3))
        self.assertEqual(air["source"], "blower_door")
        leak = lambda cfg: next(c.ua for c in G.components(cfg, "current") if c.name == "air leakage")
        self.assertAlmostEqual(leak(tested) / leak(self.cfg), air["ach"] / 0.6)
        self.assertEqual(G.design_air(tested, "renovated", volume)["source"], "assumed")


class OpaqueSunTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cfg, cls.weather = G.load(), january_weather()
        cls.gains = G.opaque_gains(cls.cfg, cls.weather, "current")

    def test_nothing_at_night_and_more_on_the_south_brick(self):
        self.assertEqual(self.gains[self.weather["ghi"] == 0].to_numpy().max(), 0.0)
        self.assertGreater(self.gains["masonry:left"].sum(), 2 * self.gains["masonry:right"].sum())
        self.assertGreater(self.gains["roof:front"].sum(), 0)

    def test_panels_shade_the_roof_and_attic_insulation_keeps_the_heat_out(self):
        half = G.load(roof={"panel_share": {"current": 0.5, "renovated": 0.0}})
        np.testing.assert_allclose(
            G.opaque_gains(half, self.weather, "current")["roof:rear"], self.gains["roof:rear"] / 2
        )
        front, rear = G.attics(self.cfg, "current")
        self.assertEqual(front.sun_share, 1.0)
        self.assertTrue(0.4 < rear.sun_share < 0.7, "bare ceilings pass on much of what the attic gets")
        self.assertLess(G.attics(self.cfg, "current", vented_attic_insulation="r38")[1].sun_share, 0.2)

    def test_brick_holds_the_sun_back(self):
        """A pulse of sun comes out whole over a day: hours later through brick, at once through a wall that stores nothing."""
        brick = G._time_series(
            ((0.725, 6.9, 7), (0.075, 0.7, 1), (0.725, 6.9, 7), (0.9, 0.0, 1), (0.45, 0.54, 1)), 0.17, 0.68
        )
        light = G._time_series(((1.0, 0.0, 1),), 0.17, 0.68)
        self.assertAlmostEqual(sum(brick), 1.0)
        self.assertIn(int(np.argmax(brick)), range(3, 8))
        self.assertGreater(light[0], 0.99)
        felt = G.delayed(self.cfg, self.gains, "current")
        self.assertAlmostEqual(felt.to_numpy().sum() / self.gains.to_numpy().sum(), 1.0, delta=0.02)
        noon = lambda f: f["masonry:left"].groupby(f.index.hour).mean().idxmax()
        self.assertGreaterEqual((noon(felt) - noon(self.gains)) % 24, 3)


class OrientationTests(unittest.TestCase):
    def test_sides_follow_the_front(self):
        cfg = G.load()
        self.assertEqual(G.facade_azimuths(cfg), {"front": 91.0, "right": 1.0, "back": 271.0, "left": 181.0})

    def test_compass_directions_land_on_the_matching_faces(self):
        cfg = G.load(site={"front_azimuth_deg": 90.0})
        np.testing.assert_allclose(G.enu_to_model(cfg, 1.0, 0.0, 0.0), [0, 0, 1], atol=1e-12)  # east → front
        np.testing.assert_allclose(G.enu_to_model(cfg, 0.0, 1.0, 0.0), [1, 0, 0], atol=1e-12)  # north → right
        np.testing.assert_allclose(G.sun_direction(cfg, 0.0, 180.0), [-1, 0, 0], atol=1e-12)  # south → left


class ModelAgreementTests(unittest.TestCase):
    """The schedules, the config and the 3D model describe the same house."""

    def test_window_rectangles_sit_on_the_model_glass(self):
        cfg = G.load()
        for phase in cfg.phase.compare:
            b = G.building(cfg, phase)
            glass = np.vstack([m.triangles_center for m in b.node_meshes("Window and door glazing")])
            for o in b.openings:
                if o.kind != "window":
                    continue
                rel = glass - np.array(o.origin)
                along = rel @ np.array(o.along)
                up = rel[:, 1]
                depth = np.abs(rel @ o.normal)
                inside = (along > 0) & (along < o.width_m) & (up > 0) & (up < o.height_m) & (depth < 0.3)
                with self.subTest(phase=phase, window=o.name):
                    self.assertGreater(inside.sum(), 0)

    def test_sunroom_plan_matches_the_siding(self):
        cfg = G.load()
        b = G.building(cfg, "current")
        walls = [
            m.bounds for m in b.node_meshes("Wood - Siding") if np.ptp(m.bounds[:, 0]) < 0.01 and m.bounds[1, 2] > -0.01
        ]
        xs = sorted(round(w[0, 0] / G.M_PER_FT, 2) for w in walls)
        self.assertAlmostEqual(xs[0], cfg.sunroom.left_ft, delta=0.1)
        self.assertAlmostEqual(xs[-1], cfg.sunroom.right_ft, delta=0.1)
        self.assertAlmostEqual(-min(w[0, 2] for w in walls) / G.M_PER_FT, cfg.sunroom.depth_ft, delta=0.1)

    def test_brick_areas_agree_with_the_mesh(self):
        """The outermost brick plane on each side, measured on the GLB, agrees with wall-layers.json within 3%
        (openings are cut in both; small returns off the main plane are left out of the measurement)."""
        cfg = G.load()
        for phase in cfg.phase.compare:
            b = G.building(cfg, phase)
            mesh = b.node_meshes(G.MAIN_WALLS_NODE)[0]
            listed = {}
            for (boundary, side), area in b.wall_areas["Masonry"].items():
                listed[side] = listed.get(side, 0.0) + area
            centre = mesh.bounds.mean(axis=0)
            for side, normal in G.NORMALS.items():
                n = np.array(normal, float)
                # outward faces on this side's half: the outer face, not the inner face of the opposite wall
                offset = (mesh.triangles_center - centre) @ n
                facing = (mesh.face_normals @ n > 0.99) & (offset > offset.max() - 0.05)
                measured = mesh.area_faces[facing].sum() / G.M2_PER_FT2
                with self.subTest(phase=phase, side=side):
                    self.assertAlmostEqual(measured / listed[side], 1.0, delta=0.03)

    def test_openings_are_classified(self):
        cfg = G.load()
        now = {o.name: o.boundary for o in G.building(cfg, "current").openings}
        after = {o.name: o.boundary for o in G.building(cfg, "renovated").openings}
        self.assertEqual(now["Front TV triple window"], G.SUNROOM_OUTDOORS)
        self.assertEqual(after["Front TV triple window"], G.OUTDOORS)
        self.assertEqual(now["Existing main front door"], G.HOUSE_SUNROOM)
        self.assertEqual(after["Living room entry passage"], G.INTERIOR)
        self.assertEqual(now["Porch rear window"], G.OUTDOORS)
        self.assertTrue(all(v == G.BASEMENT for k, v in now.items() if "basement" in k))


class EnvelopeTests(unittest.TestCase):
    def test_brick_u_value_is_the_series_sum(self):
        cfg = G.load()
        layers = G.building(cfg, "current").wall_layers["Masonry"]
        r = 0.17 + 0.68 + 0.20 * (3.625 * 2 + 0.375) + 0.90 + 0.90 * 0.5
        self.assertAlmostEqual(G.wall_u(cfg, layers), 1 / r, places=6)

    def test_framed_wall_uses_parallel_paths(self):
        cfg = G.load()
        layers = G.building(cfg, "renovated").wall_layers["Wood"]
        common = 0.17 + 0.68 + 1.07 * 0.75 + 6.0 + 0.90 * 0.5
        expected = 0.25 / (common + 1.25 * 3.5) + 0.75 / (common + 15.0)
        self.assertAlmostEqual(G.wall_u(cfg, layers), expected, places=6)
        current = G.building(cfg, "current").wall_layers["Wood"]
        self.assertGreater(
            G.wall_u(cfg, current), G.wall_u(cfg, current, G.chosen(cfg, existing_cavity="r13_dense_pack"))
        )

    def test_unheated_spaces_are_buffers(self):
        """ISO 13789: at the temperature where what enters the space equals what leaves it, by hand."""
        cfg = G.load()
        sunroom, basement = "the unheated sunroom", "the basement"
        now = G.heat_loss(G.components(cfg, "current"))
        for space in (sunroom, basement):
            t = now["through"][space]
            between = 68 * t["into"] / (t["into"] + t["out"])  # the space, with 0 °F outdoors
            self.assertAlmostEqual(t["ua"] * 68, t["out"] * between)
            self.assertLess(t["ua"], t["into"])
        self.assertAlmostEqual(now["total"], now["direct"] + sum(t["ua"] for t in now["through"].values()))
        after = G.heat_loss(G.components(cfg, "renovated"))["through"]
        self.assertEqual((after[sunroom]["into"], after[sunroom]["b"]), (0, 0.0))
        self.assertGreater(after[basement]["ua"], 0)

    def test_the_boiler_calibrates_the_model(self):
        """The reading of 2026-12-21, by hand: gas burned, over the time and the temperature difference, with the gains."""
        cfg = G.load()
        k = G.calibration(cfg)
        self.assertAlmostEqual(k["ua"], (5.0 * 36600 * 0.95 / 15.07 + 3000 + 1800) / 31)
        self.assertAlmostEqual(k["factor"] * G.heat_loss(G.components(cfg, "current"))["total"], k["ua"])
        self.assertTrue(k["low"] < k["ua"] < k["high"] < k["model_ua"])

    def test_comparison_covers_every_option(self):
        cfg = G.load()
        table = G.compare(cfg)
        cases = 1 + sum(len(getattr(cfg.unknowns, name)) - 1 for name in cfg.scenario.model_dump())
        self.assertEqual(len(table), cases * len(cfg.phase.compare))
        base = table[table.case == "base"].set_index("phase")
        self.assertLess(base.loc["renovated", "Wood wall"], base.loc["current", "Wood wall"])


class BasementTests(unittest.TestCase):
    def ua(self, **options):
        return {
            c.name: c.ua
            for c in G.components(G.load(), "current", **options)
            if c.name.startswith("basement walls") or c.name == "basement floor"
        }

    def test_iso_13370_by_hand(self):
        """Base case worked independently in SI: 8″ block, uninsulated 4″ slab, floor 3 ft down, clay (λ = 1.5)."""
        lam, z, w = 1.5, 3.0 * 0.3048, 0.7395833 * 0.3048
        width, length = 28.75 * 0.3048, (50.5 - 8.833) * 0.3048
        area, perimeter = width * length, 2 * (width + length)
        d_t = w + lam * (0.17 + 4 * 0.08 * 0.17611 + 0.04)
        d_w = lam * (0.13 + 1.11 * 0.17611 + 0.04)
        b = area / (perimeter / 2)
        u_bf = 2 * lam / (np.pi * b + d_t + z / 2) * np.log(np.pi * b / (d_t + z / 2) + 1)
        u_bw = (
            2 * lam / (np.pi * z) * (1 + 0.5 * d_w / (d_w + z)) * np.log(z / d_w + 1)
        )  # d_w < d_t, so d_w replaces d_t
        w_per_k_to_us = 3.412142 / 1.8
        got = self.ua()
        self.assertAlmostEqual(got["basement floor"], area * u_bf * w_per_k_to_us, delta=0.5)
        self.assertAlmostEqual(got["basement walls below grade"], z * perimeter * u_bw * w_per_k_to_us, delta=0.5)
        strip = perimeter / 0.3048 * 3.0 - 8 * 2.8 * 1.4 - 2.3 * 3.0  # basement windows and the side door's lower part
        self.assertAlmostEqual(got["basement walls above grade"], strip / (0.17 + 0.68 + 1.11), delta=0.5)

    def test_insulation_cuts_the_walls_and_leaves_the_floor(self):
        bare, foam, both = (
            self.ua(),
            self.ua(basement_insulation="spray_foam_2in"),
            self.ua(basement_insulation="spray_foam_2in_rockwool_2x4"),
        )
        for part in ("basement walls above grade", "basement walls below grade"):
            self.assertGreater(bare[part], foam[part])
            self.assertGreater(foam[part], both[part])
        self.assertEqual(bare["basement floor"], foam["basement floor"])

    def test_deeper_basement_moves_loss_from_floor_to_walls(self):
        shallow, deep = self.ua(), self.ua(basement_depth_ft="seven_foot_ceiling")
        self.assertGreater(deep["basement walls below grade"], shallow["basement walls below grade"])
        self.assertLess(deep["basement floor"], shallow["basement floor"])


class ShadingTests(unittest.TestCase):
    def test_south_neighbour_blocks_low_winter_sun_on_the_left_side(self):
        with_n = G.shading_table(G.load(), "current")
        without = G.shading_table(G.load(shading={"include_surroundings": False}), "current")
        self.assertEqual(G.sunlit_share(with_n, "left3", [10.0], [181.0])[0], 0.0)
        self.assertEqual(G.sunlit_share(without, "left3", [10.0], [181.0])[0], 1.0)
        self.assertLess(with_n.sky["left3"], without.sky["left3"])

    def test_eave_shades_a_high_window_under_a_high_sun(self):
        table = G.shading_table(G.load(shading={"include_surroundings": False}), "current")
        low, high = G.sunlit_share(table, "left1", [20.0, 65.0], [181.0, 181.0])
        self.assertEqual(low, 1.0)
        self.assertLess(high, 0.25)

    def test_no_sun_from_behind_or_below(self):
        table = G.shading_table(G.load(), "current")
        self.assertEqual(G.sunlit_share(table, "Back left", [30.0], [91.0])[0], 0.0)
        self.assertEqual(G.sunlit_share(table, "Back left", [-5.0], [271.0])[0], 0.0)


class SolarTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cfg = G.load()
        cls.weather = january_weather()
        cls.gains = G.solar_gains(cls.cfg, cls.weather, "current")

    def test_dark_hours_give_nothing_and_shading_only_removes_heat(self):
        night = (self.weather[["ghi", "dni", "dhi"]].sum(axis=1) == 0).to_numpy()
        self.assertTrue((self.gains.to_numpy()[night] == 0).all())
        open_sky = G.solar_gains(
            self.cfg, self.weather, "current", table=G.unshaded(G.shading_table(self.cfg, "current"))
        )
        self.assertTrue((open_sky.to_numpy() >= self.gains.to_numpy() - 1e-9).all())

    def test_house_total_counts_sunroom_glass_only_once_it_is_heated(self):
        now = G.house_solar(self.cfg, self.gains, "current")
        inside = [
            c for c in self.gains if c not in ("Front TV triple window", "right0", "Existing sunroom to living window")
        ]
        np.testing.assert_allclose(now, self.gains[inside].sum(axis=1))
        after = G.solar_gains(self.cfg, self.weather, "renovated")
        self.assertIn("Front TV triple window", after)
        np.testing.assert_allclose(G.house_solar(self.cfg, after, "renovated"), after.sum(axis=1))

    def test_zone_map_is_checked(self):
        cfg = G.load(zones={"living": ["Front TV triple window", "no such window"]})
        with self.assertRaises(ValueError):
            G.zone_solar(cfg, self.gains)
        cfg = G.load(zones={"living": ["left3"], "bed1": ["Left dormer triple"]})
        zones = G.zone_solar(cfg, self.gains)
        np.testing.assert_allclose(zones["living"], self.gains["left3"])

    def test_solar_command_writes_signals_the_sources_read(self):
        tmp = pathlib.Path(self._tmp())
        weather_csv, out = tmp / "weather.csv", tmp / "solar.csv"
        self.weather.iloc[:48].rename_axis("time").reset_index().to_csv(weather_csv, index=False)
        subprocess.run(
            [sys.executable, "-m", "niagara_analytics", "solar", "--weather", str(weather_csv), "--to", str(out)],
            cwd=ROOT,
            check=True,
            capture_output=True,
        )
        frame = sources.CsvSource(out).frame
        self.assertEqual(list(frame.columns), ["house.solar"])
        # Open-Meteo stamps the end of each hour; the rollups label hours by their start.
        self.assertEqual(frame.index[0], self.weather.index[0] - pd.Timedelta(hours=1))
        opaque = G.opaque_gains(self.cfg, january_weather().iloc[:48], "current")
        expected = G.house_solar(
            self.cfg, self.gains.iloc[:48], "current", opaque=G.delayed(self.cfg, opaque, "current")
        ).to_numpy()
        np.testing.assert_allclose(frame["house.solar"].to_numpy(), expected)

    def _tmp(self):
        import tempfile

        d = tempfile.mkdtemp()
        self.addCleanup(__import__("shutil").rmtree, d)
        return d


if __name__ == "__main__":
    unittest.main()
