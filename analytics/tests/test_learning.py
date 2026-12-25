"""Learner acceptance on the realistic synthetic house, through the full pipeline. Tolerances live in
fixtures/realistic_house.toml [acceptance]. Runs the underfloor manifold (2 rooms) to stay fast."""

import datetime as dt, pathlib, sys, unittest
import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from niagara_analytics import config, house as HS, windows, learning as L, drift as DR, evaluate
from tests.fixtures import realistic_house as RH

MODELLED = {"two_node"}
S = RH.spec()
ACC = S["acceptance"]
CFG = config.load(drift={"enabled": False})
HOUSE = HS.load(CFG)
GROUP = next(g for g in HS.groups(HOUSE, CFG) if g.id == "ufman")


def simulate(days, mismatch_on=True, excitation=None, **spec_changes):
    """mismatch_on=False keeps only the effects the learner models (air and structure nodes), so the model is right."""
    s = RH.spec(**spec_changes)
    if not mismatch_on:
        s["mismatch"] = {k: k in MODELLED for k in s["mismatch"]}
    t = CFG.training
    e = CFG.excitation
    frame_for, events, _ = RH.simulate(
        days + 1,
        s,
        dict(CFG.physics.manifold_emitter_type),
        excitation,
        (e.window_start_hour, e.window_hours),
        quiet=(t.quiet_start_hour, t.quiet_end_hour),
    )
    frame, truth = frame_for(dict(CFG.physics.emitter_exponent))
    return frame, truth, events, windows.day_starts(CFG, dt.date.fromisoformat(S["start_local_date"]), days + 1)


def learn(frame, starts, nights, cfg=CFG, monitor=None):
    lr = L.Learner(cfg, GROUP.emitter_types, GROUP.room_ids)
    flags = []
    for d in range(nights):
        w, _, _ = windows.build(HOUSE, GROUP, frame, cfg, starts[d])
        if monitor is not None and lr.nights:
            f = monitor.observe(lr.prediction_error(w))
            if f:
                flags.append(d)
                lr.widen(f)
        lr.update(w)
    return lr, flags


class LearningTests(unittest.TestCase):
    def test_ideal_house_with_identification_nights_recovers_heat_loss(self):
        first, per_room = ACC["identification_first_night"], ACC["identification_nights_per_room"]
        rooms = GROUP.room_ids
        plan = {first + k: [rooms[k % len(rooms)]] for k in range(per_room * len(rooms))}
        frame, truth, _, starts = simulate(ACC["ideal_nights"], mismatch_on=False, excitation=plan)
        lr, _ = learn(frame, starts, ACC["ideal_nights"])
        errs = evaluate.score_parameters(CFG, lr, truth)
        for room, e in errs.items():
            self.assertLess(abs(e["UA_pct"]), ACC["ideal_ua_pct"], room)

    def test_realistic_forecast_beats_persistence(self):
        n = ACC["realistic_nights"]
        frame, truth, events, starts = simulate(n + 1)
        lr, _ = learn(frame, starts, n)
        w, _, observed = windows.build(HOUSE, GROUP, frame, CFG, starts[n])
        model = np.sqrt(np.nanmean(np.where(observed, lr.predict(w) - w.T_next, np.nan) ** 2))
        persistence = np.sqrt(np.nanmean(np.where(observed, w.T[:, :1] - w.T_next, np.nan) ** 2))
        self.assertLess(model, persistence)

    def test_memory_round_trip(self):
        frame, _, _, starts = simulate(4)
        lr, _ = learn(frame, starts, 2)
        clone = L.Learner.from_state(CFG, lr.state())
        w, _, _ = windows.build(HOUSE, GROUP, frame, CFG, starts[2])
        lr.update(w)
        clone.update(w)
        np.testing.assert_allclose(np.asarray(lr.loc), np.asarray(clone.loc), rtol=CFG.inference.accept_gradient_max)

    def test_bad_update_leaves_memory_untouched(self):
        frame, _, _, starts = simulate(3)
        lr, _ = learn(frame, starts, 1)
        before = lr.state()
        w, _, _ = windows.build(HOUSE, GROUP, frame, CFG, starts[1])
        broken = L.Window(**{**w.__dict__, "T_next": np.full_like(w.T_next, np.nan)})
        with self.assertRaises(L.LearningError):
            lr.update(broken)
        self.assertEqual(lr.state(), before)

    def test_drift_detects_a_real_change(self):
        ch = S["change"]
        within = ACC["drift_detect_within_nights"]
        frame, _, _, starts = simulate(ch["day"] + within + 1, change={**ch, "ua_factor": 0.7})
        cfg = config.load(drift={"enabled": True})
        _, flags = learn(frame, starts, ch["day"] + within, cfg, DR.DriftMonitor(cfg, len(GROUP.rooms)))
        self.assertTrue(any(ch["day"] <= f <= ch["day"] + within for f in flags), flags)


if __name__ == "__main__":
    unittest.main()
