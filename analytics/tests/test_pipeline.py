"""House mapping, data sources and window building: the layer that makes synthetic and real data interchangeable."""

import datetime as dt, pathlib, sys, tempfile, unittest
import numpy as np, pandas as pd

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from niagara_analytics import config, house as HS, sources, windows
from tests.fixtures import realistic_house as RH

CFG = config.load()
_FRAME = None


def frame():
    global _FRAME
    if _FRAME is None:
        s = RH.spec()
        frame_for, _, _ = RH.simulate(3, s, dict(CFG.physics.manifold_emitter_type))
        _FRAME = frame_for(dict(CFG.physics.emitter_exponent))[0]
    return _FRAME


class HouseTests(unittest.TestCase):
    def test_house_from_system_json(self):
        h = HS.load(CFG)
        self.assertEqual(len(h.rooms), 7)
        self.assertEqual([g.id for g in HS.groups(h, CFG)], ["radman", "ufman"])
        boiler = config.with_values(CFG, {"sensors.heat": "boiler_meter"})
        self.assertEqual([len(g.rooms) for g in HS.groups(h, boiler)], [7])

    def test_missing_signal_is_named(self):
        h = HS.load(CFG)
        g = HS.groups(h, CFG)[0]
        stripped = HS.House(
            h.rooms,
            {m: {k: v for k, v in sig.items() if k != "return_temperature"} for m, sig in h.manifolds.items()},
            h.boiler,
            h.outdoor_local,
        )
        with self.assertRaises(HS.HouseError):
            HS.signals_needed(stripped, g, CFG)
        HS.signals_needed(stripped, g, config.with_values(CFG, {"sensors.water_temperature": "supply_only"}))


class SourceAndWindowTests(unittest.TestCase):
    def test_csv_round_trip(self):
        f = frame()
        src = sources.FrameSource(f)
        ids = list(f.columns[:6])
        with tempfile.TemporaryDirectory() as d:
            path = pathlib.Path(d) / "export.csv"
            sources.export_csv(src, ids, f.index[0], f.index[-1], path)
            back = sources.CsvSource(path).hourly(ids, f.index[0], f.index[-1])
        pd.testing.assert_frame_equal(
            back, src.hourly(ids, f.index[0], f.index[-1]), check_freq=False, check_names=False
        )

    def test_missing_readings_are_masked_not_invented(self):
        f = frame().copy()
        h = HS.load(CFG)
        g = HS.groups(h, CFG)[0]
        start = windows.day_starts(CFG, dt.date(2026, 1, 5), 1)[0]
        f.loc[start + pd.Timedelta(hours=3), "living.temperature"] = np.nan
        f.loc[start + pd.Timedelta(hours=7), "rad.supply"] = np.nan
        w, report, observed = windows.build(h, g, f, CFG, start)
        self.assertTrue(w.finite())
        self.assertFalse(w.mask[0, 3])
        self.assertFalse(w.mask[0, 2])  # the hour and the one whose next hour is missing
        self.assertFalse(w.mask[:, 7].any())
        self.assertFalse(w.meter_mask[7])  # a shared input missing drops the whole hour
        self.assertTrue(w.mask[1, 3])

    def test_owner_events_exclude_hours(self):
        h = HS.load(CFG)
        g = HS.groups(h, CFG)[0]
        start = windows.day_starts(CFG, dt.date(2026, 1, 5), 1)[0]
        ev = [
            dict(
                kind="guests",
                room_ids=["living"],
                start="2026-01-05T18:00:00-05:00",
                end="2026-01-05T23:00:00-05:00",
                exclude_from_training=True,
                note="",
            )
        ]
        w, report, _ = windows.build(h, g, frame(), CFG, start, ev)
        self.assertFalse(w.mask[0, 18:23].any())
        self.assertTrue(w.mask[1, 18:23].all())
        self.assertEqual(report["room_hours_excluded_by_events"], 5)

    def test_sensor_profiles_change_inputs(self):
        h = HS.load(CFG)
        g = HS.groups(h, CFG)[0]
        start = windows.day_starts(CFG, dt.date(2026, 1, 5), 1)[0]
        base, _, _ = windows.build(h, g, frame(), CFG, start)
        call, _, _ = windows.build(h, g, frame(), config.with_values(CFG, {"sensors.valve_state": "call"}), start)
        nometer, _, _ = windows.build(h, g, frame(), config.with_values(CFG, {"sensors.heat": "none"}), start)
        self.assertFalse(np.array_equal(base.open, call.open))
        self.assertFalse(nometer.meter_mask.any())


if __name__ == "__main__":
    unittest.main()
