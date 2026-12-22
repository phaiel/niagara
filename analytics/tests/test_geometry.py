"""The house model: config guards, agreement between the schedules and the 3D model, envelope arithmetic,
shading physics and the solar signal the learner reads."""
import ast, pathlib, subprocess, sys, tomllib, unittest
import numpy as np
import pandas as pd
ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from niagara_analytics import geometry as G, sources

SOURCE = "\n".join((ROOT / "niagara_analytics" / f).read_text() for f in ("geometry.py", "snapshot.py"))
# Tables keyed by data (layer names, option names, zone ids) rather than by settings.
DATA_TABLES = {"layers", "zones"}


def january_weather():
    sys.path.insert(0, str(ROOT))
    from eval.solar_january import read_compact
    return read_compact()[["ghi", "dni", "dhi"]]


class ConfigTests(unittest.TestCase):
    def test_loads_and_validates(self):
        cfg = G.load()
        self.assertEqual(cfg.phase.installed, "current")
        for overrides in ({"scenario": {"windows": "triple"}}, {"layers": {"Siding": {"r": 1.0, "r_per_inch": 1.0}}},
                          {"scenario": {"basement_insulation": "fibreglass"}}, {"basement": {"floor": [{"layer": "Granite", "inches": 4.0}]}},
                          {"unknowns": {"basement_depth_ft": {"slab": 0.0}}},
                          {"sunroom": {"roof_u": {"current": 0.3}}}, {"site": {"front_azimuth_deg": 400.0}}, {"site": {"unexpected": 1}}):
            with self.subTest(overrides=overrides), self.assertRaises(ValueError):
                G.load(**overrides)

    def test_every_setting_is_read(self):
        data = tomllib.loads(G.DEFAULT_PATH.read_text())
        keys = [k for section, values in data.items() if section not in DATA_TABLES | {"unknowns"} for k in values]
        keys += [k for spec in data["layers"].values() for k in spec]
        keys += [k for option in data["unknowns"]["windows"].values() for k in option]
        # Scenario keys and the [unknowns] tables of the same names are read together, by name, through chosen().
        generic = set(G.Scenario.model_fields)
        self.assertEqual(set(data["unknowns"]), generic)
        self.assertEqual(sorted({k for k in keys if f".{k}" not in SOURCE and k not in generic}), [])

    def test_every_wall_layer_has_an_r_value_and_every_r_value_is_used(self):
        cfg = G.load()
        used = {u.layer for u in cfg.basement.floor}
        used |= {u.layer for stacks in (cfg.unknowns.basement_insulation, cfg.unknowns.foundation_wall) for stack in stacks.values() for u in stack}
        for phase in cfg.phase.compare:
            for layers in G.building(cfg, phase).wall_layers.values():
                used |= {name for name, _ in layers}
        self.assertEqual(used, set(cfg.layers))


class OrientationTests(unittest.TestCase):
    def test_sides_follow_the_front(self):
        cfg = G.load()
        self.assertEqual(G.facade_azimuths(cfg), {"front": 91.0, "right": 1.0, "back": 271.0, "left": 181.0})

    def test_compass_directions_land_on_the_matching_faces(self):
        cfg = G.load(site={"front_azimuth_deg": 90.0})
        np.testing.assert_allclose(G.enu_to_model(cfg, 1.0, 0.0, 0.0), [0, 0, 1], atol=1e-12)    # east → front
        np.testing.assert_allclose(G.enu_to_model(cfg, 0.0, 1.0, 0.0), [1, 0, 0], atol=1e-12)    # north → right
        np.testing.assert_allclose(G.sun_direction(cfg, 0.0, 180.0), [-1, 0, 0], atol=1e-12)     # south → left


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
        walls = [m.bounds for m in b.node_meshes("Wood - Siding") if np.ptp(m.bounds[:, 0]) < 0.01 and m.bounds[1, 2] > -0.01]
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
        self.assertGreater(G.wall_u(cfg, current), G.wall_u(cfg, current, G.chosen(cfg, existing_cavity="r13_dense_pack")))

    def test_unheated_sunroom_is_a_buffer(self):
        cfg = G.load()
        now = G.heat_loss(G.components(cfg, "current"))
        self.assertTrue(0 < now["b"] < 1)
        self.assertLess(now["through_sunroom"], now["into_sunroom"])
        after = G.heat_loss(G.components(cfg, "renovated"))
        self.assertEqual((after["into_sunroom"], after["b"]), (0, 0.0))

    def test_comparison_covers_every_option(self):
        cfg = G.load()
        table = G.compare(cfg)
        cases = 1 + sum(len(getattr(cfg.unknowns, name)) - 1 for name in cfg.scenario.model_dump())
        self.assertEqual(len(table), cases * len(cfg.phase.compare))
        base = table[table.case == "base"].set_index("phase")
        self.assertLess(base.loc["renovated", "Wood wall"], base.loc["current", "Wood wall"])


class BasementTests(unittest.TestCase):
    def ua(self, **options):
        return {c.name: c.ua for c in G.components(G.load(), "current", **options) if c.name.startswith("basement walls") or c.name == "basement floor"}

    def test_iso_13370_by_hand(self):
        """Base case worked independently in SI: 8″ block, uninsulated 4″ slab, floor 3 ft down, clay (λ = 1.5)."""
        lam, z, w = 1.5, 3.0 * 0.3048, 0.7395833 * 0.3048
        width, length = 28.75 * 0.3048, (50.5 - 8.833) * 0.3048
        area, perimeter = width * length, 2 * (width + length)
        d_t = w + lam * (0.17 + 4 * 0.08 * 0.17611 + 0.04)
        d_w = lam * (0.13 + 1.11 * 0.17611 + 0.04)
        b = area / (perimeter / 2)
        u_bf = 2 * lam / (np.pi * b + d_t + z / 2) * np.log(np.pi * b / (d_t + z / 2) + 1)
        u_bw = 2 * lam / (np.pi * z) * (1 + 0.5 * d_w / (d_w + z)) * np.log(z / d_w + 1)    # d_w < d_t, so d_w replaces d_t
        w_per_k_to_us = 3.412142 / 1.8
        got = self.ua()
        self.assertAlmostEqual(got["basement floor"], area * u_bf * w_per_k_to_us, delta=0.5)
        self.assertAlmostEqual(got["basement walls below grade"], z * perimeter * u_bw * w_per_k_to_us, delta=0.5)
        strip = perimeter / 0.3048 * 3.0 - 8 * 2.8 * 1.4 - 2.3 * 3.0          # basement windows and the side door's lower part
        self.assertAlmostEqual(got["basement walls above grade"], strip / (0.17 + 0.68 + 1.11), delta=0.5)

    def test_insulation_cuts_the_walls_and_leaves_the_floor(self):
        bare, foam, both = self.ua(), self.ua(basement_insulation="spray_foam_2in"), self.ua(basement_insulation="spray_foam_2in_rockwool_2x4")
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
        open_sky = G.solar_gains(self.cfg, self.weather, "current", table=G.unshaded(G.shading_table(self.cfg, "current")))
        self.assertTrue((open_sky.to_numpy() >= self.gains.to_numpy() - 1e-9).all())

    def test_house_total_counts_sunroom_glass_only_once_it_is_heated(self):
        now = G.house_solar(self.cfg, self.gains, "current")
        inside = [c for c in self.gains if c not in ("Front TV triple window", "right0", "Existing sunroom to living window")]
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
        subprocess.run([sys.executable, "-m", "niagara_analytics", "solar", "--weather", str(weather_csv), "--to", str(out)],
                       cwd=ROOT, check=True, capture_output=True)
        frame = sources.CsvSource(out).frame
        self.assertEqual(list(frame.columns), ["house.solar"])
        # Open-Meteo stamps the end of each hour; the rollups label hours by their start.
        self.assertEqual(frame.index[0], self.weather.index[0] - pd.Timedelta(hours=1))
        expected = G.house_solar(self.cfg, self.gains.iloc[:48], "current").to_numpy()
        np.testing.assert_allclose(frame["house.solar"].to_numpy(), expected)

    def _tmp(self):
        import tempfile
        d = tempfile.mkdtemp()
        self.addCleanup(__import__("shutil").rmtree, d)
        return d


if __name__ == "__main__":
    unittest.main()
