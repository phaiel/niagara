"""Learning experiments on the synthetic manifold, using the package and its config.
Usage: python -m eval.learning_experiments [E1 E2 ...]   (from analytics/). Writes eval/results/*.json."""
import sys, json, time, pathlib
import numpy as np
from niagara_analytics import config, learning as L, design as D, drift as DR
from tests.fixtures import synthetic_house as SH

OUT = pathlib.Path(__file__).parent / "results"; OUT.mkdir(exist_ok=True)
S = SH.spec(); ROOMS = [r["id"] for r in S["room"]]; TYPES = [S["emitter_type"]] * len(ROOMS)
TRUTH = SH.truth(S); N = len(ROOMS)
LINKED = (1, 2)
CONF = [i + k * N for k in (0, 2) for i in LINKED]      # UA and K of the linked rooms


def cfg_with(**over):
    return config.load(**over)


def sim(cfg, days, **kw):
    e = cfg.excitation
    return SH.simulate(days, S, exponent=cfg.physics.emitter_exponent[S["emitter_type"]],
                       excitation_window=(e.window_start_hour, e.window_hours), **kw)


def learn(cfg, data, nights, learner=None, start=0, every=None):
    lr = learner or L.Learner(cfg, TYPES); out = {}
    for day in range(start, start + nights):
        lr.update(SH.window(data, day, lambda h: L.fit_mask(cfg, h, N)))
        if every and (day + 1) in every:
            out[day + 1] = snapshot(lr)
    return lr, out


def snapshot(lr, truth=TRUTH):
    s = lr.summary(); err = (s["mean"] / truth - 1) * 100
    cov = (truth >= s["lo"]) & (truth <= s["hi"])
    return dict(err=err.round(2).tolist(), ua_k_max=float(np.abs(err[list(range(N)) + list(range(2 * N, 3 * N))]).max()),
                a_max=float(np.abs(err[3 * N:]).max()), covered=int(cov.sum()), of=len(cov),
                ua_published=s["ua_published"].tolist(), ua_width=s["ua_relative_width"].round(3).tolist())


def save(name, obj):
    (OUT / f"{name}.json").write_text(json.dumps(obj, indent=1, default=float))
    print(name, json.dumps(obj, default=float)[:1200], flush=True)


def E1_memory():
    """Nightly updates with memory vs one fit on all the data; accuracy by nights learned."""
    cfg = cfg_with(); d = sim(cfg, 31)
    seq, curve = learn(cfg, d, 30, every=(1, 3, 7, 14, 30))
    batch = L.Learner(cfg, TYPES); batch.update(SH.window(d, 0, lambda h: L.fit_mask(cfg, h, N), days=30))
    save("E1_memory", dict(curve=curve, batch_30=snapshot(batch),
                           seq_sd=seq.summary()["sd_log"].round(4).tolist(), batch_sd=batch.summary()["sd_log"].round(4).tolist()))


def E2_calibration():
    """Across weather/noise seeds: how often do 90% intervals contain the truth?"""
    cfg = cfg_with(); hits = total = 0; per = []
    for seed in range(8):
        s2 = dict(S); s2["seed"] = 200 + seed; s2["weather"] = {**S["weather"], "seed": 300 + seed}
        d = SH.simulate(15, s2, exponent=1.3)
        lr = L.Learner(cfg, TYPES)
        for day in range(14): lr.update(SH.window(d, day, lambda h: L.fit_mask(cfg, h, N)))
        sm = lr.summary(); c = (TRUTH >= sm["lo"]) & (TRUTH <= sm["hi"])
        hits += c.sum(); total += c.size; per.append(int(c.sum()))
    save("E2_calibration", dict(coverage=hits / total, covered_per_seed_of_12=per))


def E3_linked_priors():
    """Rooms 2 and 3 always call together: generic priors vs geometry-like priors (20 draws)."""
    cfg = cfg_with(); d = sim(cfg, 31, linked=LINKED)
    lr, _ = learn(cfg, d, 30); generic = snapshot(lr)
    gp = S["geometry_prior"]; rng = np.random.default_rng(gp["seed"]); errs = []; cover = []
    for _ in range(gp["draws"]):
        c = TRUTH * rng.uniform(1 - gp["max_relative_error"], 1 + gp["max_relative_error"], len(TRUTH))
        centers = {k: c[i * N:(i + 1) * N] for i, k in enumerate(L.PARAM_NAMES)}
        prior = L.initial_prior(cfg, N, centers)
        lr = L.Learner(cfg, TYPES, prior=(prior[0], prior[1] * (np.log(1 + gp["max_relative_error"]) / cfg.priors.parameter_log_sd) ** 2))
        lr, _ = learn(cfg, d, 30, learner=lr); sn = snapshot(lr)
        errs += [abs(sn["err"][i]) for i in CONF]; cover.append(sn["covered"])
    save("E3_linked_priors", dict(generic=generic, geometry=dict(median=float(np.median(errs)), p90=float(np.percentile(errs, 90)),
                                                                worst=float(np.max(errs)), mean_covered_of_12=float(np.mean(cover)))))


def excitation(strategy, warm=14, nights=7):
    cfg = cfg_with(); e = cfg.excitation; exc = {}; log = []
    d = sim(cfg, warm + nights + 1, linked=LINKED, excitation=exc)
    lr, _ = learn(cfg, d, warm)
    rotation = [f"{r} alone" for r in (ROOMS[1], ROOMS[2], ROOMS[0])]
    designs = D.candidate_designs(cfg, ROOMS)
    for n in range(nights):
        day = warm + n; choice = scores = None
        if strategy == "rotate":
            choice = rotation[n % len(rotation)]
        elif strategy == "eig":
            hrs = slice(24 * day + e.window_start_hour, 24 * day + e.window_start_hour + e.window_hours)
            T0 = d["Tm"][:, 24 * (day - 1) + e.window_start_hour]
            choice, scores = D.choose_design(lr, ROOMS, T0, d["T_out"][hrs], d["T_water"][hrs])
        if choice:
            exc[day] = designs[choice].tolist(); d = sim(cfg, warm + nights + 1, linked=LINKED, excitation=exc)
        lr.update(SH.window(d, day, lambda h: L.fit_mask(cfg, h, N)))
        sn = snapshot(lr); sd = lr.summary()["sd_log"]
        log.append(dict(night=n + 1, design=choice, eig={k: round(v, 2) for k, v in (scores or {}).items()},
                        linked_err_max=float(max(abs(sn["err"][i]) for i in CONF)), linked_sd_mean=float(sd[CONF].mean()),
                        covered=sn["covered"]))
    return log


def E4_excitation():
    save("E4_excitation", {s: excitation(s) for s in ("none", "rotate", "eig")})


def E5_gains():
    """Unmeasured evening gains in room 1: ignore, learn a daily profile, or fit quiet hours only."""
    variants = {"no gain model": dict(gains={"enabled": False}),
                "learned gain profile": dict(gains={"enabled": True}),
                "quiet hours only": dict(gains={"enabled": False}, training={"room_hours": "quiet"})}
    res = {}
    for name, over in variants.items():
        cfg = cfg_with(**over); d = sim(cfg, 31, gains=True)
        lr, curve = learn(cfg, d, 30, every=(3, 7, 14, 30))
        res[name] = {k: dict(UA1=v["err"][0], A1=v["err"][3 * N]) for k, v in curve.items()}
        if lr.gain_profile() is not None:
            g = S["gains"]; gp = lr.gain_profile()[g["evening_room"]]; ev = slice(g["evening_start_hour"], g["evening_end_hour"])
            res["learned profile, room 1"] = dict(evening_mean=float(gp[ev].mean()),
                                                  evening_truth=float(g["evening_btuh"] * d["daily_gain_factor"][:30].mean()),
                                                  other_hours_mean=float(np.delete(gp, range(ev.start, ev.stop)).mean()),
                                                  rooms_2_3_mean=float(lr.gain_profile()[1:].mean()))
    save("E5_gains", res)


def run_with_drift(cfg, d, nights, monitor=True):
    lr = L.Learner(cfg, TYPES); mon = DR.DriftMonitor(cfg, N) if monitor else None; flags = []
    for day in range(nights):
        w = SH.window(d, day, lambda h: L.fit_mask(cfg, h, N))
        if mon:
            flagged = mon.observe(lr.prediction_error(w))
            if flagged:
                lr.widen(flagged); flags.append((day + 1, [ROOMS[r] for r in flagged]))
        lr.update(w); yield day + 1, lr, flags


def E6_change():
    """UA of room 1 drops 15% on night 20 (say, new windows). Forgetting alone vs drift-triggered re-learning.
    Also counts false alarms on 40 nights with no change."""
    change_night, factor = 20, 0.85; res = {}
    variants = {"memory only": (dict(), False), "forgetting 0.05/night": (dict(training={"forgetting_per_night": 0.05}), False),
                "drift monitor": (dict(), True)}
    for name, (over, mon) in variants.items():
        cfg = cfg_with(**over); d = sim(cfg, 41, ua_change=(24 * change_night, [factor, 1, 1])); curve = {}
        for night, lr, flags in run_with_drift(cfg, d, 40, mon):
            if night in (20, 22, 25, 30, 40):
                truth = TRUTH[0] * (factor if night > change_night else 1); s = lr.summary()
                curve[night] = dict(UA1=round(float(s["mean"][0]), 1), err=round(float((s["mean"][0] / truth - 1) * 100), 1),
                                    inside_90=bool(s["lo"][0] <= truth <= s["hi"][0]))
        res[name] = dict(curve=curve, flags=flags)
    cfg = cfg_with(); d = sim(cfg, 41)
    for night, lr, flags in run_with_drift(cfg, d, 40): pass
    res["false alarms, 40 unchanged nights"] = flags
    save("E6_change", res)


def E7_linked_seeds():
    """Linked rooms across 8 weather/noise realisations: 14 normal nights, then 0, 1 or 2 identification nights
    for each linked room (alternating), all scored after night 18. Confounding is realisation-dependent;
    this measures how often it bites and how many identification nights remove it."""
    cfg = cfg_with(); res = {}; designs = D.candidate_designs(cfg, ROOMS); e = cfg.excitation
    warm, total = 14, 18
    for per_room in (0, 1, 2):
        errs, cover, published_wrong = [], [], 0
        order = [ROOMS[i] for i in LINKED] * per_room
        exc = {warm + k: designs[f"{r} alone"].tolist() for k, r in enumerate(order)}
        for seed in range(8):
            s2 = dict(S); s2["seed"] = 400 + seed; s2["weather"] = {**S["weather"], "seed": 500 + seed}
            d = SH.simulate(total + 1, s2, exponent=1.3, linked=LINKED, excitation=exc, excitation_window=(e.window_start_hour, e.window_hours))
            lr = L.Learner(cfg, TYPES)
            for day in range(total): lr.update(SH.window(d, day, lambda h: L.fit_mask(cfg, h, N)))
            sm = lr.summary(); err = np.abs(sm["mean"] / TRUTH - 1) * 100; c = (TRUTH >= sm["lo"]) & (TRUTH <= sm["hi"])
            errs.append(float(err[CONF].max())); cover.append(int(c.sum()))
            published_wrong += int(any(sm["ua_published"][i] and not c[i] for i in LINKED))
        res[f"{per_room} per linked room"] = dict(linked_err_max_per_seed=[round(x, 1) for x in errs], median=float(np.median(errs)),
                                                  worst=float(np.max(errs)), mean_covered_of_12=float(np.mean(cover)),
                                                  seeds_publishing_a_wrong_ua=published_wrong)
    save("E7_linked_seeds", res)


if __name__ == "__main__":
    names = sys.argv[1:] or [n for n in dict(globals()) if n.startswith("E")]
    for name in names:
        t = time.time(); globals()[name](); print(f"{name} done in {time.time()-t:.0f}s", flush=True)
