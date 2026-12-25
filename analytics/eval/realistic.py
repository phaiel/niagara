"""Run the full pipeline (house → source → windows → learner → backtest) on the realistic synthetic house."""

import datetime as dt, sys, pathlib

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from niagara_analytics import house as HS, evaluate, sources
from tests.fixtures import realistic_house as RH


def run(
    cfg, seed=21, days=45, mismatch=None, excitation=None, house_overrides=None, report_events=True, spec_overrides=None
):
    s = RH.spec()
    s["seed"] = seed
    if mismatch is not None:
        s["mismatch"] = {**s["mismatch"], **mismatch}
    for section, values in (spec_overrides or {}).items():
        s[section] = {**s[section], **values}
    e = cfg.excitation
    t = cfg.training
    frame_for, reported, _ = RH.simulate(
        days + 1,
        s,
        dict(cfg.physics.manifold_emitter_type),
        excitation,
        (e.window_start_hour, e.window_hours),
        (t.quiet_start_hour, t.quiet_end_hour),
    )
    frame, truth = frame_for(dict(cfg.physics.emitter_exponent))
    house = HS.load(cfg)
    return evaluate.backtest(
        cfg,
        sources.FrameSource(frame),
        house,
        dt.date.fromisoformat(s["start_local_date"]),
        days,
        events=reported if report_events else None,
        truth=truth,
    )
