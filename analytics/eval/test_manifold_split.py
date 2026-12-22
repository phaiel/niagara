"""Can per-room UA, C and emitter K be recovered from manifold heat + room temperatures?

Synthetic manifold with 3 rooms, hourly steps, 45 days. Truth is known; the fitter sees only
what Niagara measures: outdoor temp, solar on each facade, manifold supply temp, metered manifold
heat (with noise), room temperatures (with noise), and which valves were proven open.
Case A: rooms call independently (normal thermostat behaviour).
Case B: rooms 2 and 3 always call together (confounded).
Case C: case B plus geometry priors from a 3D model (+/-40%) as a penalty.
"""
import numpy as np
from scipy.optimize import least_squares

rng = np.random.default_rng(7)
H = 24 * 45
dt = 1.0  # hours
n_exp = 1.3
truth = dict(UA=np.array([310., 180., 120.]),      # BTU/h·°F
             C=np.array([4200., 2600., 1900.]),      # BTU/°F
             K=np.array([95., 52., 40.]),            # BTU/h·°F^n
             A=np.array([14., 4., 9.]))              # solar aperture, ft² (BTU/h per BTU/h·ft²)

t = np.arange(H)
T_out = 30 + 10 * np.sin(2 * np.pi * (t - 15) / 24) + 6 * np.sin(2 * np.pi * t / (24 * 9)) + rng.normal(0, 1.5, H)
sun = np.clip(np.sin(2 * np.pi * (t - 6) / 24), 0, None) * rng.uniform(0.1, 1.0, H // 24 + 1).repeat(24)[:H] * 90  # BTU/h·ft²
facade = np.stack([sun * 1.0, sun * 0.3, sun * 0.7])  # south, north, east-ish
T_sw = 150 - 1.2 * (T_out - 30)                          # outdoor reset supply water


def simulate(open_rule):
    T = np.zeros((3, H)); T[:, 0] = 68
    opened = np.zeros((3, H), bool); q = np.zeros((3, H))
    for k in range(H - 1):
        o = open_rule(k, T[:, k])
        opened[:, k] = o
        dTw = np.clip(T_sw[k] - 8 - T[:, k], 0, None)
        q[:, k] = truth["K"] * dTw ** n_exp * o
        dT = (q[:, k] - truth["UA"] * (T[:, k] - T_out[k]) + truth["A"] * facade[:, k]) / truth["C"]
        T[:, k + 1] = T[:, k] + dt * dT
    Q = q.sum(0) * (1 + rng.normal(0, 0.03, H))          # metered manifold heat, 3% noise
    Tm = T + rng.normal(0, 0.15, T.shape)                  # thermostat noise
    return Tm, Q, opened


def thermostat(setpoints, linked=False):
    state = np.zeros(3, bool)
    def rule(k, T):
        sp = setpoints + (-4 * ((k % 24) < 6))            # night setback
        for i in range(3):
            if T[i] < sp[i] - 0.5: state[i] = True
            elif T[i] > sp[i] + 0.5: state[i] = False
        if linked:
            state[1] = state[2] = state[1] or state[2]
        return state.copy()
    return rule


def residuals(p, Tm, Q, opened, prior=None, w_prior=0.0):
    Hn = Tm.shape[1]; T_sw_, T_out_, facade_ = T_sw[:Hn], T_out[:Hn], facade[:, :Hn]
    UA, C, K, A = p[0:3], p[3:6], p[6:9], p[9:12]
    dTw = np.clip(T_sw_ - 8 - Tm, 0, None)
    q = K[:, None] * dTw ** n_exp * opened
    pred = Tm[:, :-1] + dt * (q[:, :-1] - UA[:, None] * (Tm[:, :-1] - T_out_[:-1]) + A[:, None] * facade_[:, :-1]) / C[:, None]
    r_room = (pred - Tm[:, 1:]).ravel() / 0.15
    r_man = (q.sum(0) - Q) / (0.03 * np.maximum(Q, 2000))
    r = [r_room, r_man]
    if prior is not None:
        r.append(w_prior * (np.log(p) - np.log(prior)) / np.log(1.4))
    return np.concatenate(r)


def fit(Tm, Q, opened, prior=None):
    x0 = prior if prior is not None else np.full(12, 1.0) * np.r_[[200] * 3, [3000] * 3, [60] * 3, [8] * 3]
    res = least_squares(residuals, x0, args=(Tm, Q, opened, prior, 1.0 if prior is not None else 0.0),
                        bounds=(1e-3, np.inf), x_scale='jac')
    J = res.jac
    cov = np.linalg.pinv(J.T @ J)
    return res.x, np.sqrt(np.diag(cov))


truth_vec = np.r_[truth["UA"], truth["C"], truth["K"], truth["A"]]
names = [f"{k}{i+1}" for k in ("UA", "C", "K", "A") for i in range(3)]


def report(label, est, sd):
    err = (est - truth_vec) / truth_vec * 100
    print(f"\n{label}")
    for n, tv, e, s, pe in zip(names, truth_vec, est, sd, err):
        if n[0] in "UK":
            print(f"  {n:4s} truth {tv:7.1f}  est {e:7.1f} ± {s:6.1f}  error {pe:+6.1f}%")


sp = np.array([70., 68., 67.])
for label, linked, use_prior in [("A: independent calls", False, False),
                                  ("B: rooms 2+3 always call together", True, False),
                                  ("C: as B, plus 3D-model priors ±40%", True, True)]:
    Tm, Q, opened = simulate(thermostat(sp, linked))
    single = int(((opened.sum(0) == 1)).sum())
    prior = truth_vec * rng.uniform(0.7, 1.4, 12) if use_prior else None  # geometry prior, off by up to ±40%
    est, sd = fit(Tm, Q, opened, prior)
    print(f"[{label}] single-zone hours: {single}; room-2-alone hours: {int((opened[1] & ~opened[2] & ~opened[0]).sum())}")
    report(label, est, sd)

# Convergence with data length, case A
print("\nConvergence (case A): max |error| on UA and K by days of data")
Tm, Q, opened = simulate(thermostat(sp, False))
for days in (3, 7, 14, 30, 45):
    Hd = 24 * days
    est, sd = fit(Tm[:, :Hd], Q[:Hd], opened[:, :Hd])
    e = np.abs((est - truth_vec) / truth_vec * 100)
    print(f"  {days:2d} days: UA max error {e[0:3].max():5.1f}%   K max error {e[6:9].max():5.1f}%")

# Robustness of case C across 20 different geometry priors (each parameter off by up to ±40%)
Tm, Q, opened = simulate(thermostat(sp, True))
errs = []
for seed in range(20):
    r = np.random.default_rng(100 + seed)
    est, _ = fit(Tm, Q, opened, truth_vec * r.uniform(0.6, 1.4, 12))
    errs.append(np.abs((est - truth_vec) / truth_vec * 100)[[1, 2, 7, 8]])
errs = np.array(errs)
print(f"\nCase C over 20 prior draws: confounded-room UA/K error median {np.median(errs):.1f}%, 90th pct {np.percentile(errs, 90):.1f}%, worst {errs.max():.1f}%")

# Case D: unmeasured internal gains (people, cooking) in room 1, evenings only
gain = np.where(((t % 24) >= 17) & ((t % 24) <= 22), 1200.0, 0.0) * rng.uniform(0.3, 1.0, H)
def simulate_gains(open_rule):
    T = np.zeros((3, H)); T[:, 0] = 68; opened = np.zeros((3, H), bool); q = np.zeros((3, H))
    for k in range(H - 1):
        o = open_rule(k, T[:, k]); opened[:, k] = o
        q[:, k] = truth["K"] * np.clip(T_sw[k] - 8 - T[:, k], 0, None) ** n_exp * o
        extra = np.array([gain[k], 0, 0])
        T[:, k + 1] = T[:, k] + dt * (q[:, k] + extra - truth["UA"] * (T[:, k] - T_out[k]) + truth["A"] * facade[:, k]) / truth["C"]
    return T + rng.normal(0, 0.15, T.shape), q.sum(0) * (1 + rng.normal(0, 0.03, H)), opened
Tm, Q, opened = simulate_gains(thermostat(sp, False))
est, _ = fit(Tm, Q, opened)
print(f"Case D (unmodelled evening gains in room 1, all hours): UA1 error {(est[0]-310)/310*100:+.1f}%, A1 error {(est[9]-14)/14*100:+.1f}%")
night = ((t % 24) >= 0) & ((t % 24) < 6)
mask = np.zeros(H, bool); mask[:-1] = night[:-1]
def residuals_masked(p):
    r = residuals(p, Tm, Q, opened)
    n_room = 3 * (H - 1)
    room = r[:n_room].reshape(3, H - 1)[:, mask[:-1]].ravel()
    return np.concatenate([room, r[n_room:]])
est = least_squares(residuals_masked, np.r_[[200] * 3, [3000] * 3, [60] * 3, [8] * 3], bounds=(1e-3, np.inf), x_scale='jac').x
print(f"Case D fitted on midnight-6am room dynamics only: UA1 error {(est[0]-310)/310*100:+.1f}%")
