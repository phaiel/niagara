import sys, pathlib, unittest, datetime as dt

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import resource_api as api


class Resources(unittest.TestCase):
    def test_intervals_reusable(self):
        profile = dict(id="pump", state_signal="pump.running", max_gap_seconds=100, short_seconds=600)
        at = dt.datetime(2026, 12, 21, tzinfo=dt.timezone.utc)
        rows = [
            dict(time=at + dt.timedelta(seconds=t), signal_id="pump.running", value_bool=v, quality="good")
            for t, v in [(0, False), (10, True), (20, True), (30, False)]
        ]
        result = api.interval_query(rows, profile)
        self.assertEqual(result["summary"]["count"], 1)
        self.assertEqual(result["cycles"][0]["duration_seconds"], 20)
        self.assertEqual(result["cycles"][0]["completeness"], "observed")


if __name__ == "__main__":
    unittest.main()
