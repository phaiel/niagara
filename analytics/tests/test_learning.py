"""Acceptance tests for the learner on the synthetic manifold. Tolerances live in fixtures/synthetic_house.toml."""
import pathlib, sys, unittest
import numpy as np
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from niagara_analytics import config, learning as L, design as D, drift as DR
from tests.fixtures import synthetic_house as SH

S = SH.spec(); ACC = S["acceptance"]; ROOMS = [r["id"] for r in S["room"]]; N = len(ROOMS)
TYPES = [S["emitter_type"]] * N; TRUTH = SH.truth(S)
UA_K = list(range(N)) + list(range(2 * N, 3 * N))
LINKED = (1, 2)


def setup(**over):
    cfg = config.load(**over); e = cfg.excitation
    sim = lambda days, **kw: SH.simulate(days, S, exponent=cfg.physics.emitter_exponent[S["emitter_type"]],
                                         excitation_window=(e.window_start_hour, e.window_hours), **kw)
    win = lambda d, day: SH.window(d, day, lambda h: L.fit_mask(cfg, h, N))
    return cfg, sim, win


def err(lr):
    return (lr.summary()["mean"] / TRUTH - 1) * 100


class LearningTests(unittest.TestCase):
    def test_independent_rooms(self):
        cfg, sim, win = setup(); d = sim(ACC["independent_nights"] + 1); lr = L.Learner(cfg, TYPES)
        for day in range(ACC["independent_nights"]): lr.update(win(d, day))
        self.assertLess(np.abs(err(lr)[UA_K]).max(), ACC["independent_ua_k_pct"])
        s = lr.summary(); covered = ((TRUTH >= s["lo"]) & (TRUTH <= s["hi"])).mean()
        self.assertGreaterEqual(covered, ACC["coverage_min"])

    def test_memory_round_trip(self):
        cfg, sim, win = setup(); d = sim(4); lr = L.Learner(cfg, TYPES)
        for day in range(2): lr.update(win(d, day))
        clone = L.Learner.from_state(cfg, TYPES, lr.state())
        lr.update(win(d, 2)); clone.update(win(d, 2))
        np.testing.assert_allclose(lr.summary()["mean"], clone.summary()["mean"], rtol=cfg.inference.gradient_tolerance ** 0.5)
        self.assertEqual(clone.nights, lr.nights)

    def test_linked_rooms_are_not_published_without_single_zone_hours(self):
        cfg, sim, win = setup(); nights = cfg.training.min_nights_before_publish * 2
        d = sim(nights + 1, linked=LINKED); lr = L.Learner(cfg, TYPES)
        for day in range(nights): lr.update(win(d, day))
        published = lr.summary()["ua_published"]
        self.assertTrue(published[0]); self.assertFalse(published[1]); self.assertFalse(published[2])

    def test_identification_nights_separate_linked_rooms(self):
        cfg, sim, win = setup(); warm = cfg.training.min_nights_before_publish * 2; exc = {}
        designs = D.candidate_designs(cfg, ROOMS)
        d = sim(warm + N, linked=LINKED, excitation=exc); lr = L.Learner(cfg, TYPES)
        for day in range(warm): lr.update(win(d, day))
        e = cfg.excitation
        for k in range(len(LINKED)):
            day = warm + k; hrs = slice(24 * day + e.window_start_hour, 24 * day + e.window_start_hour + e.window_hours)
            choice, scores = D.choose_design(lr, ROOMS, d["Tm"][:, 24 * (day - 1) + e.window_start_hour], d["T_out"][hrs], d["T_water"][hrs])
            self.assertIn(choice, {f"{ROOMS[i]} alone" for i in LINKED})
            exc[day] = designs[choice].tolist(); d = sim(warm + N, linked=LINKED, excitation=exc)
            lr.update(win(d, day))
        linked_idx = [i + k * N for k in (0, 2) for i in LINKED]
        self.assertLess(np.abs(err(lr)[linked_idx]).max(), ACC["learning"]["identified_ua_k_pct"])

    def test_drift_is_flagged_and_relearned(self):
        cfg, sim, win = setup(); a = ACC["learning"]; change = a["drift_change_night"]
        d = sim(change + a["drift_detect_within_nights"] + 2, ua_change=(24 * change, [a["drift_ua_factor"], 1, 1]))
        lr = L.Learner(cfg, TYPES); mon = DR.DriftMonitor(cfg, N); flagged_at = None
        for day in range(change + a["drift_detect_within_nights"] + 1):
            w = win(d, day); flags = mon.observe(lr.prediction_error(w))
            if flags:
                self.assertEqual(flags, [0]); flagged_at = flagged_at or day + 1; lr.widen(flags)
            lr.update(w)
        self.assertIsNotNone(flagged_at)
        self.assertLessEqual(flagged_at - change, a["drift_detect_within_nights"])

    def test_bad_update_leaves_memory_untouched(self):
        cfg, sim, win = setup(); d = sim(3); lr = L.Learner(cfg, TYPES); lr.update(win(d, 0))
        before = lr.state(); w = win(d, 1)
        broken = L.Window(**{**w.__dict__, "T_next": np.full_like(w.T_next, np.nan)})
        with self.assertRaises(L.LearningError):
            lr.update(broken)
        self.assertEqual(lr.state(), before)


if __name__ == "__main__":
    unittest.main()
