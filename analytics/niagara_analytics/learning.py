"""Bayesian grey-box learning with memory: a two-node (air + structure) model per room.

Model, per room, in continuous time (the "TiTe" model of the building-identification literature):
    C_air  dT_air  = UA_air·(T_out − T_air) + H·(T_mass − T_air) + f·q + s·S·solar + G   + noise
    C_mass dT_mass = UA_mass·(T_out − T_mass) + H·(T_air − T_mass) + (1−f)·q + (1−s)·S·solar + noise
The thermostat measures T_air with noise; T_mass is never measured. q = K·(T_water − T_air)^n while
the valve is open, f and s are the shares of emitter and solar heat that land in the air (by emitter
type, from config), S scales the solar gain computed from geometry, and G is a constant internal gain.
The heat meter observes Σq. The room's steady-state heat loss is UA = UA_air + H·UA_mass/(H + UA_mass).

The dynamics are discretised exactly (matrix exponential, zero-order hold) and the likelihood of the
air temperatures comes from a Kalman filter (dynamax), which tracks the hidden structure temperature.
MAP by scipy trust-region Newton-CG with JAX gradients and Hessians, then a Laplace posterior.

Memory (moving-horizon estimation with an arrival-cost prior): the last replay_nights windows are
refitted jointly every night; older nights are folded into a Gaussian anchor that is the prior for
that refit. Updates that don't converge or whose Hessian isn't positive definite are rejected.
"""

from __future__ import annotations
from dataclasses import dataclass, fields
import functools
import numpy as np
import jax
import jax.numpy as jnp
from jax.scipy.linalg import expm
from scipy.optimize import minimize
from scipy.stats import norm
from dynamax.linear_gaussian_ssm.inference import (
    lgssm_filter,
    ParamsLGSSM,
    ParamsLGSSMInitial,
    ParamsLGSSMDynamics,
    ParamsLGSSMEmissions,
)
from .config import Config, HOURS_PER_DAY

jax.config.update("jax_enable_x64", True)
PARAM_NAMES = ("UA_air", "UA_mass", "H", "C_air", "C_mass", "K", "S", "G")
NOISE_NAMES = ("process_air", "process_mass", "measurement", "meter")
STATES = 2  # air, structure
INPUTS = 4  # outdoor temperature, emitter heat, solar gain, constant 1 (for G)
STEP_HOURS = 1.0
METER_FLOOR = 3  # position of the meter floor in the compiled constants tuple


class LearningError(RuntimeError):
    """An update that would corrupt memory; the previous posterior is kept."""


@dataclass(frozen=True)
class Window:
    """Hourly data for the rooms on one heat meter over h consecutive hours."""

    T: np.ndarray  # (n, h) room air temperature, hourly mean, °F
    T_next: np.ndarray  # (n, h) the following hour's mean, °F
    Q: np.ndarray  # (h,) metered heat, hourly mean, BTU/h
    open: np.ndarray  # (n, h) fraction of the hour each valve was open, 0..1
    T_out: np.ndarray  # (h,) outdoor temperature, °F
    solar: np.ndarray  # (n, h) solar gain computed from geometry and weather, BTU/h
    T_water: np.ndarray  # (n, h) mean water temperature in each room's emitter, °F
    hour: np.ndarray  # (h,) local hour of day
    mask: np.ndarray  # (n, h) room-hours whose next-hour temperature constrains the fit
    meter_mask: np.ndarray  # (h,) hours whose meter reading constrains the fit
    observed: np.ndarray  # (n, h) room-hours whose temperatures were actually measured

    def arrays(self):
        return tuple(jnp.asarray(getattr(self, f.name)) for f in fields(self))

    @staticmethod
    def join(windows):
        return Window(
            **{f.name: np.concatenate([getattr(w, f.name) for w in windows], axis=-1) for f in fields(Window)}
        )

    def padded(self, hours: int):
        """Extend with hours that constrain nothing, so one compiled model serves every night."""
        extra = hours - self.Q.shape[-1]
        if extra <= 0:
            return self

        def pad(a):
            fill = False if a.dtype == bool else 0
            return np.concatenate([a, np.full(a.shape[:-1] + (extra,), fill, dtype=a.dtype)], axis=-1)

        return Window(**{f.name: pad(getattr(self, f.name)) for f in fields(self)})

    def finite(self):
        return all(
            np.isfinite(np.asarray(getattr(self, k), float)).all()
            for k in ("T", "T_next", "Q", "open", "T_out", "solar", "T_water")
        )


class Layout:
    """Where each quantity sits in the parameter vector for n rooms."""

    def __init__(self, n_rooms: int):
        self.n = n_rooms
        self.phys = len(PARAM_NAMES) * n_rooms
        self.noise0 = self.phys
        self.size = self.phys + len(NOISE_NAMES)

    def block(self, name):
        i = PARAM_NAMES.index(name) * self.n
        return slice(i, i + self.n)

    def noise(self, name):
        return self.noise0 + NOISE_NAMES.index(name)


def initial_prior(cfg: Config, emitter_types, centers: dict | None = None, log_sd: dict | None = None):
    """Prior from config; centers / log_sd may override per parameter (arrays per room), e.g. from geometry."""
    n = len(emitter_types)
    lay, p = Layout(n), cfg.priors
    base = {
        "UA_air": (p.ua_air_btuh_per_f, p.parameter_log_sd),
        "UA_mass": (p.ua_mass_btuh_per_f, p.parameter_log_sd),
        "H": (p.air_mass_coupling_btuh_per_f, p.parameter_log_sd),
        "C_air": (p.capacity_air_btu_per_f, p.parameter_log_sd),
        "C_mass": (p.capacity_mass_btu_per_f, p.parameter_log_sd),
        "K": ([p.emitter_k[t] for t in emitter_types], p.parameter_log_sd),
        "S": (1.0, cfg.solar.input_log_sd),
        "G": (cfg.gains.constant_btuh, cfg.gains.constant_log_sd),
    }
    loc = np.zeros(lay.size)
    var = np.zeros(lay.size)
    for name, (center, sd) in base.items():
        loc[lay.block(name)] = np.log(np.broadcast_to(np.asarray((centers or {}).get(name, center), float), (n,)))
        var[lay.block(name)] = np.broadcast_to(np.asarray((log_sd or {}).get(name, sd), float), (n,)) ** 2
    nz = cfg.noise
    for name, (center, sd) in {
        "process_air": (nz.process_air_f, nz.process_log_sd),
        "process_mass": (nz.process_mass_f, nz.process_log_sd),
        "measurement": (nz.room_sensor_f, nz.room_sensor_log_sd),
        "meter": (nz.meter_fraction, nz.meter_fraction_log_sd),
    }.items():
        loc[lay.noise(name)], var[lay.noise(name)] = np.log(center), sd**2
    return jnp.asarray(loc), jnp.asarray(np.diag(var))


def params(theta, lay: Layout):
    p = jnp.exp(theta)
    return {name: p[lay.block(name)] for name in PARAM_NAMES} | {name: p[lay.noise(name)] for name in NOISE_NAMES}


def steady_ua(theta, lay: Layout):
    p = params(theta, lay)
    return p["UA_air"] + p["H"] * p["UA_mass"] / (p["H"] + p["UA_mass"])


def discrete(p, f_air, s_air):
    """Exact zero-order-hold discretisation per room: F (n,2,2), B (n,2,4)."""

    def one(ua_a, ua_m, h, c_a, c_m, s, g, f, sa):
        A = jnp.array([[-(ua_a + h) / c_a, h / c_a], [h / c_m, -(ua_m + h) / c_m]])
        Bc = jnp.array(
            [[ua_a / c_a, f / c_a, sa * s / c_a, g / c_a], [ua_m / c_m, (1 - f) / c_m, (1 - sa) * s / c_m, 0.0]]
        )
        M = expm(jnp.block([[A, Bc], [jnp.zeros((INPUTS, STATES)), jnp.zeros((INPUTS, INPUTS))]]) * STEP_HOURS)
        return M[:STATES, :STATES], M[:STATES, STATES:]

    return jax.vmap(one)(
        p["UA_air"],
        p["UA_mass"],
        p["H"],
        p["C_air"],
        p["C_mass"],
        p["S"],
        p["G"],
        jnp.asarray(f_air),
        jnp.asarray(s_air),
    )


def emitter_heat(p, exponent, T_air, opened, T_water):
    return p["K"][:, None] * jnp.clip(T_water - T_air, 0) ** jnp.asarray(exponent)[:, None] * opened


def room_inputs(T_out, q, solar):
    """(n, h, 4) inputs per room-hour: outdoor temperature, emitter heat, solar, constant."""
    n, h = q.shape
    return jnp.stack([jnp.broadcast_to(T_out, (n, h)), q, solar, jnp.ones((n, h))], axis=-1)


def _filter_rooms(theta, lay, consts, T, T_next, opened, T_out, solar, T_water, mask, observed):
    """Run each room's Kalman filter; returns (log-likelihoods, last filtered states, emitter heat)."""
    exponent, f_air, s_air, _, missing_var, init_sd = consts
    p = params(theta, lay)
    q = emitter_heat(p, exponent, T, opened, T_water) * observed
    F, B = discrete(p, f_air, s_air)
    u = jnp.concatenate(
        [jnp.zeros((lay.n, 1, INPUTS)), room_inputs(T_out, q, solar)], axis=1
    )  # inputs[t] drive t-1 → t
    y = jnp.concatenate([T[:, :1], T_next], axis=1)
    R = jnp.where(jnp.concatenate([observed[:, :1], mask], axis=1), p["measurement"] ** 2, missing_var)[..., None, None]
    Qp = jnp.diag(jnp.stack([p["process_air"], p["process_mass"]]) ** 2 * STEP_HOURS)

    def one(F_r, B_r, y_r, R_r, u_r):
        prm = ParamsLGSSM(
            initial=ParamsLGSSMInitial(mean=jnp.stack([y_r[0], y_r[0]]), cov=jnp.eye(STATES) * init_sd**2),
            dynamics=ParamsLGSSMDynamics(weights=F_r, bias=jnp.zeros(STATES), input_weights=B_r, cov=Qp),
            emissions=ParamsLGSSMEmissions(
                weights=jnp.array([[1.0, 0.0]]), bias=jnp.zeros(1), input_weights=jnp.zeros((1, INPUTS)), cov=R_r
            ),
        )
        post = lgssm_filter(prm, y_r[:, None], u_r)
        return post.marginal_loglik, post.filtered_means

    ll, means = jax.vmap(one)(F, B, y, R, u)
    return ll, means, q


def one_step_innovations(learner, theta, w: Window):
    """Each hour's next-hour air temperature minus the filter's one-step prediction, and its standard deviation.
    w is padded to the replay horizon so one compiled function serves every call."""
    h = w.Q.shape[-1]
    innov, sd = _helpers(learner.lay.n, learner._consts())["innov"](theta, w.padded(learner.horizon()).arrays())
    return np.asarray(innov)[:, :h], float(sd)


def log_likelihood(theta, data, lay: Layout, consts):
    """Kalman-filter likelihood of the air temperatures plus the meter likelihood."""
    T, T_next, Q, opened, T_out, solar, T_water, hour, mask, meter_mask, observed = data
    meter_floor = consts[METER_FLOOR]
    ll, _, q = _filter_rooms(theta, lay, consts, T, T_next, opened, T_out, solar, T_water, mask, observed)
    sd_q = jnp.exp(theta[lay.noise("meter")]) * jnp.clip(Q, meter_floor)
    ll_meter = jnp.sum(
        jnp.where(meter_mask, -0.5 * ((q.sum(0) - Q) / sd_q) ** 2 - jnp.log(sd_q) - 0.5 * jnp.log(2 * jnp.pi), 0.0)
    )
    return ll.sum() + ll_meter


def _simulate_core(theta, lay: Layout, f_air, s_air, exponent, x0, opened, T_out, solar, T_water):
    p = params(theta, lay)
    F, B = discrete(p, f_air, s_air)

    def step(x, k):
        q = p["K"] * jnp.clip(T_water[:, k] - x[:, 0], 0) ** exponent * opened[:, k]
        u = jnp.stack([jnp.broadcast_to(T_out[k], (lay.n,)), q, solar[:, k], jnp.ones(lay.n)], axis=-1)
        x = jnp.einsum("nij,nj->ni", F, x) + jnp.einsum("nij,nj->ni", B, u)
        return x, (x[:, 0], q)

    _, (temps, heat) = jax.lax.scan(step, x0, jnp.arange(opened.shape[1]))
    return temps.T, heat.T


@functools.lru_cache(maxsize=None)
def _helpers(n_rooms, consts_key):
    """Filtering, innovations and simulation, jitted once per model shape (closures would recompile every call)."""
    lay = Layout(n_rooms)
    consts = tuple(jnp.asarray(c) for c in consts_key)
    exponent, f_air, s_air = consts[0], consts[1], consts[2]

    def end_state(theta, data, last):
        T, T_next, Q, opened, T_out, solar, T_water, hour, mask, meter_mask, observed = data
        _, means, _ = _filter_rooms(theta, lay, consts, T, T_next, opened, T_out, solar, T_water, mask, observed)
        return jnp.take(means, last, axis=1)

    def innovations(theta, data):
        T, T_next, Q, opened, T_out, solar, T_water, hour, mask, meter_mask, observed = data
        p = params(theta, lay)
        _, means, q = _filter_rooms(theta, lay, consts, T, T_next, opened, T_out, solar, T_water, mask, observed)
        F, B = discrete(p, f_air, s_air)
        pred = jnp.einsum("nij,ntj->nti", F, means[:, :-1, :]) + jnp.einsum(
            "nij,ntj->nti", B, room_inputs(T_out, q, solar)
        )
        return T_next - pred[..., 0], jnp.sqrt(p["measurement"] ** 2 + p["process_air"] ** 2 * STEP_HOURS)

    def simulate(theta, x0, opened, T_out, solar, T_water):
        return _simulate_core(theta, lay, f_air, s_air, exponent, x0, opened, T_out, solar, T_water)

    return dict(end=jax.jit(end_state), innov=jax.jit(innovations), sim=jax.jit(simulate))


@functools.lru_cache(maxsize=None)
def _objective(n_rooms, consts_key):
    """Negative log posterior with gradient and Hessian, compiled once per model shape and shared."""
    lay = Layout(n_rooms)
    consts = tuple(jnp.asarray(c) for c in consts_key)

    def neg(theta, data, loc, cov):
        d = theta - loc
        return -(log_likelihood(theta, data, lay, consts) - 0.5 * d @ jnp.linalg.solve(cov, d))

    return dict(f=jax.jit(neg), g=jax.jit(jax.grad(neg)), h=jax.jit(jax.hessian(neg)))


class Learner:
    """Memory = anchor posterior for nights older than the replay horizon, plus the recent windows.
    update() adds one night; the current posterior is a joint refit of the recent windows under the anchor."""

    def __init__(
        self,
        cfg: Config,
        emitter_types: list[str],
        room_ids: list[str] | None = None,
        prior=None,
        nights: int = 0,
        single_zone_hours=None,
        recent=None,
    ):
        self.cfg, self.emitter_types = cfg, list(emitter_types)
        self.room_ids = room_ids or [str(r + 1) for r in range(len(emitter_types))]
        self.lay = Layout(len(emitter_types))
        ph = cfg.physics
        self.exponent = np.array([ph.emitter_exponent[t] for t in emitter_types])
        self.f_air = np.array([ph.emitter_to_air_fraction[t] for t in emitter_types])
        self.s_air = np.full(len(emitter_types), cfg.solar.to_air_fraction)
        self.anchor = prior if prior is not None else initial_prior(cfg, emitter_types)
        self.loc, self.cov = self.anchor
        self.recent = list(recent or [])
        self.nights = nights
        self.single_zone_hours = (
            np.zeros(self.lay.n) if single_zone_hours is None else np.asarray(single_zone_hours, float)
        )

    def _consts(self):
        inf = self.cfg.inference
        return (
            tuple(self.exponent),
            tuple(self.f_air),
            tuple(self.s_air),
            self.cfg.noise.meter_floor_btuh,
            inf.missing_observation_variance,
            inf.initial_state_sd_f,
        )

    def _compiled(self):
        return _objective(self.lay.n, self._consts())

    def horizon(self):
        return self.cfg.training.replay_nights * HOURS_PER_DAY

    def _laplace(self, w: Window, loc, cov, start):
        fns, inf = self._compiled(), self.cfg.inference
        args = (w.arrays(), loc, cov)
        res = minimize(
            lambda t: float(fns["f"](t, *args)),
            np.asarray(start),
            jac=lambda t: np.asarray(fns["g"](t, *args)),
            hess=lambda t: np.asarray(fns["h"](t, *args)),
            method=inf.optimizer,
            options=dict(gtol=inf.gradient_tolerance, maxiter=inf.max_iterations),
        )
        H = np.asarray(fns["h"](res.x, *args))
        H = 0.5 * (H + H.T)
        eig = np.linalg.eigvalsh(H)
        grad_max = float(np.abs(np.asarray(fns["g"](res.x, *args))).max())
        if not np.isfinite(res.fun) or not (res.success or grad_max <= inf.accept_gradient_max) or eig.min() <= 0:
            raise LearningError(
                f"update rejected: {res.message} |grad|max={grad_max:.3g}, min Hessian eigenvalue {eig.min():.3g}"
            )
        c = np.linalg.inv(H)
        c = 0.5 * (c + c.T) + inf.covariance_jitter * np.eye(len(c))
        return jnp.asarray(res.x), jnp.asarray(c)

    def update(self, w: Window):
        if not w.finite():
            raise LearningError("window has missing values; fill short gaps or mask those hours before learning")
        recent = self.recent + [w]
        anchor = self.anchor
        if len(recent) > self.cfg.training.replay_nights:
            oldest, recent = recent[0], recent[1:]
            a_loc, a_cov = anchor
            anchor = self._laplace(oldest, a_loc, a_cov * (1 + self.cfg.training.forgetting_per_night), a_loc)
        horizon = self.horizon()
        loc, cov = self._laplace(Window.join(recent).padded(horizon), anchor[0], anchor[1], self.loc)
        # Robustness: hours the fitted model misses by more than outlier_sigma standard deviations are
        # treated as unreported events (an open window, guests) and dropped, then the recent nights are refitted.
        cleaned = [self._drop_outliers(r, loc) for r in recent]
        if any(c.mask.sum() < r.mask.sum() for c, r in zip(cleaned, recent)):
            recent = cleaned
            loc, cov = self._laplace(Window.join(recent).padded(horizon), anchor[0], anchor[1], loc)
        cov = cov * self._autocorrelation_inflation(recent, loc)
        self.anchor, self.recent, self.loc, self.cov = anchor, recent, loc, cov
        self.nights += 1
        self.single_zone_hours = self.single_zone_hours + single_zone_hours(w, self.cfg)
        return self

    def _autocorrelation_inflation(self, recent, theta):
        """Hourly errors are correlated, so each hour carries less than one hour of independent information.
        Inflate the posterior covariance by (1 + ρ)/(1 − ρ), ρ the lag-1 autocorrelation of the standardised
        one-step innovations (the AR(1) variance-inflation factor), capped at training.max_covariance_inflation."""
        t = self.cfg.training
        if not t.autocorrelation_inflation:
            return 1.0
        e, _ = one_step_innovations(self, theta, Window.join(recent))
        m = Window.join(recent).mask
        e = np.where(m, e - np.nanmean(np.where(m, e, np.nan), axis=1, keepdims=True), 0.0)
        pair = m[:, 1:] & m[:, :-1]
        rho = float(np.clip((e[:, 1:] * e[:, :-1] * pair).sum() / max((e**2 * m).sum(), np.finfo(float).tiny), 0, None))
        return float(min((1 + rho) / (1 - rho) if rho < 1 else t.max_covariance_inflation, t.max_covariance_inflation))

    def _drop_outliers(self, w: Window, theta):
        """w with room-hours removed whose one-step Kalman innovation exceeds training.outlier_sigma."""
        if not self.cfg.training.outlier_sigma:
            return w
        innov, sd = one_step_innovations(self, theta, w)
        bad = np.asarray(np.abs(innov) > self.cfg.training.outlier_sigma * sd) & w.mask
        if not bad.any():
            return w
        return Window(**{**{f.name: getattr(w, f.name) for f in fields(w)}, "mask": w.mask & ~bad})

    # ---- prediction ----
    def end_state(self):
        """Filtered (air, structure) temperatures at the end of memory, per room; None with no recent nights."""
        if not self.recent:
            return None
        w = Window.join(self.recent)
        return np.asarray(
            _helpers(self.lay.n, self._consts())["end"](self.loc, w.padded(self.horizon()).arrays(), w.Q.shape[-1])
        )

    def simulate(self, theta, x0, opened, T_out, solar, T_water, steps):
        """Mean open-loop air temperatures and emitter heat; emitter heat follows the simulated air temperature."""
        return _helpers(self.lay.n, self._consts())["sim"](
            theta, jnp.asarray(x0), opened[:, :steps], T_out[:steps], solar[:, :steps], T_water[:, :steps]
        )

    def predict(self, w: Window, steps: int | None = None, x0=None):
        """Open-loop forecast of air temperature over w, from the filtered state at the end of memory
        (or from the window's first reading when memory is empty)."""
        n_steps = steps or w.T.shape[1]
        x0 = self.end_state() if x0 is None else x0
        if x0 is None:
            x0 = np.stack([w.T[:, 0], w.T[:, 0]], axis=1)
        temps, _ = self.simulate(
            self.loc,
            x0,
            jnp.asarray(w.open),
            jnp.asarray(w.T_out),
            jnp.asarray(w.solar),
            jnp.asarray(w.T_water),
            n_steps,
        )
        return np.asarray(temps)

    def prediction_error(self, w: Window):
        """Mean error per room (°F) of the open-loop forecast over w, before learning from it (drift detection)."""
        err = np.where(w.mask, self.predict(w) - w.T_next, np.nan)
        return np.nanmean(err, axis=1)

    def widen(self, rooms):
        """A detected change: fold the recent nights into the anchor (they still inform the other rooms),
        then forget most of what is known about these rooms' envelope (drift.widen_parameters), and restart the horizon."""
        a_loc, a_cov = self.anchor
        for w in self.recent:
            a_loc, a_cov = self._laplace(w, a_loc, a_cov, a_loc)
        idx = [self.lay.block(n).start + r for n in self.cfg.drift.widen_parameters for r in rooms]
        f = np.ones(len(a_loc))
        f[idx] = np.sqrt(self.cfg.drift.widen_variance_factor)
        self.anchor = (a_loc, jnp.asarray(np.asarray(a_cov) * np.outer(f, f)))
        self.recent = []
        self.loc, self.cov = self.anchor

    # ---- reading the memory ----
    def summary(self):
        z = norm.ppf(0.5 + self.cfg.training.interval_level / 2)
        mu = np.asarray(self.loc)
        cov = np.asarray(self.cov)
        sd = np.sqrt(np.diag(cov))
        per = lambda arr, name: dict(zip(self.room_ids, np.asarray(arr)[self.lay.block(name)].tolist()))
        mean = {n: per(np.exp(mu), n) for n in PARAM_NAMES}
        lo = {n: per(np.exp(mu - z * sd), n) for n in PARAM_NAMES}
        hi = {n: per(np.exp(mu + z * sd), n) for n in PARAM_NAMES}
        log_ua = lambda th: jnp.log(steady_ua(th, self.lay))  # steady heat loss, interval by the delta method
        J = np.asarray(jax.jacfwd(log_ua)(jnp.asarray(mu)))
        ua = np.exp(np.asarray(log_ua(jnp.asarray(mu))))
        ua_sd = np.sqrt(np.einsum("ri,ij,rj->r", J, cov, J))
        mean["UA"], lo["UA"], hi["UA"] = (
            dict(zip(self.room_ids, v.tolist())) for v in (ua, ua * np.exp(-z * ua_sd), ua * np.exp(z * ua_sd))
        )
        width = (ua * np.exp(z * ua_sd) - ua * np.exp(-z * ua_sd)) / ua
        t = self.cfg.training
        published = (
            (self.nights >= t.min_nights_before_publish)
            & (width <= t.publish_max_relative_width)
            & (self.single_zone_hours >= t.min_single_zone_hours)
        )
        noise = {n: float(np.exp(mu[self.lay.noise(n)])) for n in NOISE_NAMES}
        return dict(
            rooms=self.room_ids,
            mean=mean,
            lo=lo,
            hi=hi,
            ua_relative_width=dict(zip(self.room_ids, width.tolist())),
            ua_published=dict(zip(self.room_ids, published.tolist())),
            single_zone_hours=dict(zip(self.room_ids, self.single_zone_hours.tolist())),
            noise=noise,
        )

    def state(self):
        """Persisted after each night: enough to resume learning on any machine."""
        return dict(
            room_ids=self.room_ids,
            emitter_types=self.emitter_types,
            anchor_loc=np.asarray(self.anchor[0]).tolist(),
            anchor_cov=np.asarray(self.anchor[1]).tolist(),
            loc=np.asarray(self.loc).tolist(),
            cov=np.asarray(self.cov).tolist(),
            nights=self.nights,
            single_zone_hours=self.single_zone_hours.tolist(),
            recent=[{f.name: np.asarray(getattr(w, f.name)).tolist() for f in fields(Window)} for w in self.recent],
        )

    @classmethod
    def from_state(cls, cfg: Config, state):
        recent = [Window(**{k: np.asarray(v) for k, v in w.items()}) for w in state["recent"]]
        lr = cls(
            cfg,
            state["emitter_types"],
            state["room_ids"],
            prior=(jnp.asarray(state["anchor_loc"]), jnp.asarray(state["anchor_cov"])),
            nights=state["nights"],
            single_zone_hours=state["single_zone_hours"],
            recent=recent,
        )
        lr.loc, lr.cov = jnp.asarray(state["loc"]), jnp.asarray(state["cov"])
        return lr


def single_zone_hours(w: Window, cfg: Config):
    """Hours each room heated alone on its meter (only hours with a meter reading count)."""
    t = cfg.training
    mine = w.open >= t.single_zone_min_open
    others = (w.open.sum(0)[None, :] - w.open) <= t.single_zone_max_other_open
    return (mine & others & w.meter_mask[None, :]).sum(1).astype(float)


def fit_mask(cfg: Config, hour: np.ndarray, n_rooms: int):
    """Room-hours that constrain the fit, per training.room_hours."""
    t = cfg.training
    keep = (
        np.ones_like(hour, bool) if t.room_hours == "all" else (hour >= t.quiet_start_hour) & (hour < t.quiet_end_hour)
    )
    return np.broadcast_to(keep, (n_rooms, len(hour))).copy()
