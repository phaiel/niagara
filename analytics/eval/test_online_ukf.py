"""Online version: a filterpy UKF updates the 12 room parameters every hour instead of a batch refit.
Reuses the synthetic manifold from test_manifold_split.py. State = log(UA, C, K, A) as a slow random walk;
measurement each hour = next-hour room temperatures (3) + metered manifold heat (1)."""
import time, numpy as np, sys
src = open("test_manifold_split.py").read().split("truth_vec =")[0]
ms = type(sys)("ms"); exec(src, ms.__dict__)
from filterpy.kalman import UnscentedKalmanFilter, MerweScaledSigmaPoints

truth_vec = np.r_[ms.truth["UA"], ms.truth["C"], ms.truth["K"], ms.truth["A"]]


def run(Tm, Q, opened, x0, p0_sd):
    k_now = {"k": 0}
    def hx(x):
        k = k_now["k"]; p = np.exp(x)
        UA, C, K, A = p[0:3], p[3:6], p[6:9], p[9:12]
        dTw = np.clip(ms.T_sw[k] - 8 - Tm[:, k], 0, None)
        q = K * dTw ** ms.n_exp * opened[:, k]
        T_next = Tm[:, k] + (q - UA * (Tm[:, k] - ms.T_out[k]) + A * ms.facade[:, k]) / C
        return np.r_[T_next, q.sum()]
    pts = MerweScaledSigmaPoints(12, alpha=0.3, beta=2.0, kappa=0.0)
    ukf = UnscentedKalmanFilter(dim_x=12, dim_z=4, dt=1.0, fx=lambda x, dt: x, hx=hx, points=pts)
    ukf.x = np.log(x0); ukf.P = np.diag(np.full(12, p0_sd ** 2)); ukf.Q = np.eye(12) * 1e-7
    hist = []
    for k in range(Tm.shape[1] - 1):
        k_now["k"] = k
        ukf.R = np.diag([0.15 ** 2] * 3 + [(0.03 * max(Q[k], 2000)) ** 2])
        ukf.predict(); ukf.update(np.r_[Tm[:, k + 1], Q[k]])
        hist.append(np.exp(ukf.x))
    return np.array(hist)


def report(label, hist, idx=(0, 1, 2, 6, 7, 8)):
    err = np.abs(hist[:, idx] / truth_vec[list(idx)] - 1)
    within = np.where((err < 0.10).all(1))[0]
    stays = next((i for i in range(len(err)) if (err[i:] < 0.10).all()), None)
    final = (hist[-1] / truth_vec - 1) * 100
    print(f"{label}: UA/K all within 10% from hour {stays} (day {stays/24:.1f})" if stays is not None else f"{label}: never settles within 10%")
    print("   final error %  UA", np.round(final[0:3], 1), " K", np.round(final[6:9], 1), " A", np.round(final[9:12], 1))


t = time.time()
TmA, QA, oA = ms.simulate(ms.thermostat(np.array([68., 70., 66.])))
report("Case A online, generic start (+/-100%)", run(TmA, QA, oA, np.r_[[200]*3, [3000]*3, [60]*3, [8]*3], 1.0))
TmB, QB, oB = ms.simulate(ms.thermostat(np.array([68., 70., 66.]), linked=True))
report("Case B online, generic start", run(TmB, QB, oB, np.r_[[200]*3, [3000]*3, [60]*3, [8]*3], 1.0))
prior = truth_vec * np.exp(np.random.default_rng(3).normal(0, np.log(1.4), 12))
report("Case B online, 3D-model prior start (+/-40%)", run(TmB, QB, oB, prior, np.log(1.4)))
print(f"total {time.time()-t:.1f}s for 3 x {TmA.shape[1]} hourly updates")

errs = []
for s in range(20):
    prior = truth_vec * np.random.default_rng(100 + s).uniform(0.6, 1.4, 12)   # same draws as the batch Case C
    h = run(TmB, QB, oB, prior, np.log(1.4))
    errs.append(np.abs(h[-1][[1, 2, 7, 8]] / truth_vec[[1, 2, 7, 8]] - 1) * 100)
errs = np.array(errs)
print(f"Case B online over 20 prior draws (same metric as batch Case C): confounded-room UA/K error median {np.median(errs):.1f}%, p90 {np.percentile(errs,90):.1f}%, worst {errs.max():.1f}%")
