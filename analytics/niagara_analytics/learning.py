"""Bayesian grey-box learning with memory.

Model (NumPyro): each room on a manifold is a resistance-capacitance node,
    C·dT/dt = q_emitter − UA·(T − T_out) + A·I_facade + g(hour),
with emitter output q = K·(T_water − T)^n while its valve is proven open, and the manifold
meter observing Σq. Room heat loss UA, capacity C, emitter constant K, solar aperture A,
both noise levels and (optionally) a daily internal-gain profile g are learned jointly.

Memory (moving-horizon estimation with an arrival-cost prior): the most recent replay_nights
windows are kept and refitted jointly every night; nights older than that are folded one at a
time into a Gaussian "anchor" posterior that serves as the prior for the joint refit. Replaying
recent nights matters when rooms heat together: a Gaussian summary of confounded nights loses
information that a joint refit keeps. forgetting_per_night widens the anchor each night so the
model can follow real change; the drift monitor widens a single room's anchor when it detects one.

Inference: MAP by scipy's trust-region Newton-CG with exact JAX gradients and Hessians, then the
Laplace approximation at the mode. An update whose Hessian is not positive definite is rejected
and memory is left untouched.
"""
from __future__ import annotations
from dataclasses import dataclass
import functools
import numpy as np
import jax
import jax.numpy as jnp
import numpyro
import numpyro.distributions as dist
from numpyro.infer.util import log_density
from scipy.optimize import minimize
from scipy.stats import norm
from .config import Config, HOURS_PER_DAY, DAYS_PER_WEEK

jax.config.update("jax_enable_x64", True)
PARAM_NAMES = ("UA", "C", "K", "A")


class LearningError(RuntimeError):
    """An update that would corrupt memory; the previous posterior is kept."""


@dataclass(frozen=True)
class Window:
    """Hourly data for one manifold over h hours (not necessarily contiguous once joined)."""
    T: np.ndarray          # (n, h) room temperature at each hour, °F
    T_next: np.ndarray     # (n, h) room temperature one hour later, °F
    Q: np.ndarray          # (h,) metered manifold heat, BTU/h
    open: np.ndarray       # (n, h) valve proven open, 0/1
    T_out: np.ndarray      # (h,) outdoor temperature, °F
    facade: np.ndarray     # (n, h) solar irradiance on each room's glazing, BTU/h·ft²
    T_water: np.ndarray    # (h,) mean emitter water temperature, °F
    hour: np.ndarray       # (h,) hour of day
    mask: np.ndarray       # (n, h) which room-hours constrain the fit
    meter_mask: np.ndarray # (h,) which hours' meter readings constrain the fit

    def arrays(self):
        return tuple(jnp.asarray(a) for a in (self.T, self.T_next, self.Q, self.open, self.T_out, self.facade, self.T_water, self.hour,
                                              self.mask, self.meter_mask))

    @staticmethod
    def join(windows):
        """Concatenate windows along time (each hour keeps its own next-hour target)."""
        f = Window.__dataclass_fields__
        return Window(**{k: np.concatenate([getattr(w, k) for w in windows], axis=-1) for k in f})

    def padded(self, hours: int):
        """Extend to a fixed length with hours that constrain nothing, so one compiled model serves every night."""
        extra = hours - self.Q.shape[-1]
        if extra <= 0:
            return self
        pad = lambda a, fill: np.concatenate([a, np.full(a.shape[:-1] + (extra,), fill, dtype=a.dtype)], axis=-1)
        return Window(T=pad(self.T, 0.0), T_next=pad(self.T_next, 0.0), Q=pad(self.Q, 0.0), open=pad(self.open, 0.0),
                      T_out=pad(self.T_out, 0.0), facade=pad(self.facade, 0.0), T_water=pad(self.T_water, 0.0),
                      hour=pad(self.hour, 0), mask=pad(self.mask, False), meter_mask=pad(self.meter_mask, False))

    def finite(self):
        return all(np.isfinite(np.asarray(getattr(self, k), float)).all() for k in ("T", "T_next", "Q", "open", "T_out", "facade", "T_water"))


class Layout:
    """Where each quantity sits in the parameter vector for n rooms."""

    def __init__(self, n_rooms: int, gains: bool):
        self.n, self.gains = n_rooms, gains
        self.phys = len(PARAM_NAMES) * n_rooms
        self.sig_T, self.sig_Q = self.phys, self.phys + 1
        self.gain0 = self.phys + 2
        self.size = self.gain0 + (n_rooms * HOURS_PER_DAY if gains else 0)

    def block(self, name):
        i = PARAM_NAMES.index(name) * self.n
        return slice(i, i + self.n)

    def names(self):
        return [f"{p}{r + 1}" for p in PARAM_NAMES for r in range(self.n)]


def softplus_inverse(y):
    return np.log(np.expm1(y))


def initial_prior(cfg: Config, n_rooms: int, centers: dict | None = None):
    """Prior from config, optionally centred per room on geometry-derived values (dict of arrays)."""
    lay = Layout(n_rooms, cfg.gains.enabled)
    p = cfg.priors
    base = {"UA": p.ua_btuh_per_f, "C": p.capacity_btu_per_f, "K": p.emitter_k, "A": p.solar_aperture_ft2}
    centers = {k: np.broadcast_to(np.asarray((centers or {}).get(k, v), float), (n_rooms,)) for k, v in base.items()}
    loc = np.zeros(lay.size); var = np.zeros(lay.size)
    for name in PARAM_NAMES:
        loc[lay.block(name)] = np.log(centers[name]); var[lay.block(name)] = p.parameter_log_sd ** 2
    loc[lay.sig_T], var[lay.sig_T] = np.log(cfg.noise.room_sensor_f), cfg.noise.room_sensor_log_sd ** 2
    loc[lay.sig_Q], var[lay.sig_Q] = np.log(cfg.noise.meter_fraction), cfg.noise.meter_fraction_log_sd ** 2
    cov = np.diag(var)
    if lay.gains:
        g = cfg.gains
        loc[lay.gain0:] = softplus_inverse(g.initial_btuh / g.scale_btuh)
        h = np.arange(HOURS_PER_DAY, dtype=float)
        d = np.abs(h[:, None] - h[None]); d = np.minimum(d, HOURS_PER_DAY - d)
        k = g.gp_sd ** 2 * np.exp(-0.5 * (d / g.gp_lengthscale_hours) ** 2) + g.gp_jitter * np.eye(HOURS_PER_DAY)
        for r in range(n_rooms):
            s = lay.gain0 + r * HOURS_PER_DAY
            cov[s:s + HOURS_PER_DAY, s:s + HOURS_PER_DAY] = k
    return jnp.asarray(loc), jnp.asarray(cov)


def room_step(theta, lay: Layout, exponent, T0, opened, T_out, facade, T_water, hour, gain_scale):
    p = jnp.exp(theta[:lay.phys])
    UA, C, K, A = (p[lay.block(n)][:, None] for n in PARAM_NAMES)
    q = K * jnp.clip(T_water - T0, 0) ** exponent[:, None] * opened
    g = 0.0
    if lay.gains:
        g = (gain_scale * jax.nn.softplus(theta[lay.gain0:])).reshape(lay.n, HOURS_PER_DAY)[:, hour]
    return T0 + (q - UA * (T0 - T_out) + A * facade + g) / C, q


def model(data, loc, cov, lay: Layout, exponent, meter_floor, gain_scale):
    T, T_next, Q, opened, T_out, facade, T_water, hour, mask, meter_mask = data
    theta = numpyro.sample("theta", dist.MultivariateNormal(loc, covariance_matrix=cov))
    pred, q = room_step(theta, lay, exponent, T, opened, T_out, facade, T_water, hour, gain_scale)
    numpyro.sample("T_next", dist.Normal(pred, jnp.exp(theta[lay.sig_T])).mask(mask).to_event(2), obs=T_next)
    numpyro.sample("Q", dist.Normal(q.sum(0), jnp.exp(theta[lay.sig_Q]) * jnp.clip(Q, meter_floor)).mask(meter_mask).to_event(1), obs=Q)


@functools.lru_cache(maxsize=None)
def _objective(n_rooms, gains, exponent, meter_floor, gain_scale):
    """Negative log posterior with its gradient and Hessian, compiled once per model shape and shared."""
    lay, ex = Layout(n_rooms, gains), jnp.asarray(exponent)
    def neg(theta, data, loc, cov):
        return -log_density(model, (data, loc, cov, lay, ex, meter_floor, gain_scale), {}, {"theta": theta})[0]
    return dict(f=jax.jit(neg), g=jax.jit(jax.grad(neg)), h=jax.jit(jax.hessian(neg)))


class Learner:
    """Memory = anchor posterior (loc, cov) for nights older than the replay horizon, plus the recent
    windows themselves. update() adds one night; the current posterior is a joint refit of the recent
    windows under the anchor prior."""

    def __init__(self, cfg: Config, emitter_types: list[str], prior=None, nights: int = 0, single_zone_hours=None, recent=None):
        self.cfg = cfg
        self.lay = Layout(len(emitter_types), cfg.gains.enabled)
        self.exponent = jnp.asarray([cfg.physics.emitter_exponent[t] for t in emitter_types])
        self.anchor = prior if prior is not None else initial_prior(cfg, self.lay.n)
        self.loc, self.cov = self.anchor
        self.recent = list(recent or [])
        self.nights = nights
        self.single_zone_hours = np.zeros(len(emitter_types), int) if single_zone_hours is None else np.asarray(single_zone_hours, int)

    def _compiled(self):
        return _objective(self.lay.n, self.lay.gains, tuple(np.asarray(self.exponent).tolist()),
                          self.cfg.noise.meter_floor_btuh, self.cfg.gains.scale_btuh)

    def _laplace(self, w: Window, loc, cov, start):
        """Posterior mode and Laplace covariance for window w under a Gaussian prior (loc, cov)."""
        fns, inf = self._compiled(), self.cfg.inference
        args = (w.arrays(), loc, cov)
        res = minimize(lambda t: float(fns["f"](t, *args)), np.asarray(start),
                       jac=lambda t: np.asarray(fns["g"](t, *args)), hess=lambda t: np.asarray(fns["h"](t, *args)),
                       method=inf.optimizer, options=dict(gtol=inf.gradient_tolerance, maxiter=inf.max_iterations))
        H = np.asarray(fns["h"](res.x, *args)); H = 0.5 * (H + H.T)
        eig = np.linalg.eigvalsh(H)
        grad_max = float(np.abs(np.asarray(fns["g"](res.x, *args))).max())
        if not (res.success or grad_max <= inf.accept_gradient_max) or eig.min() <= 0:
            raise LearningError(f"update rejected: {res.message} |grad|max={grad_max:.3g}, min Hessian eigenvalue {eig.min():.3g}")
        c = np.linalg.inv(H); c = 0.5 * (c + c.T) + inf.covariance_jitter * np.eye(len(c))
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
        horizon = self.cfg.training.replay_nights * HOURS_PER_DAY
        loc, cov = self._laplace(Window.join(recent).padded(horizon), anchor[0], anchor[1], self.loc)
        self.anchor, self.recent, self.loc, self.cov = anchor, recent, loc, cov
        self.nights += 1
        alone = (w.open.sum(0) == 1)[None, :] & (w.open > 0) & w.mask
        self.single_zone_hours = self.single_zone_hours + alone.sum(1)
        return self

    def prediction_error(self, w: Window):
        """Mean one-step error per room (°F/h) under the current memory, before learning from w."""
        pred, _ = room_step(self.loc, self.lay, self.exponent, jnp.asarray(w.T), jnp.asarray(w.open), jnp.asarray(w.T_out),
                            jnp.asarray(w.facade), jnp.asarray(w.T_water), jnp.asarray(w.hour), self.cfg.gains.scale_btuh)
        err = np.where(w.mask, np.asarray(pred) - w.T_next, np.nan)
        return np.nanmean(err, axis=1)

    def widen(self, rooms):
        """A detected change: fold the recent nights into the anchor (they still inform the other rooms),
        then forget most of what is known about these rooms' UA, C, K and A, and restart the horizon."""
        a_loc, a_cov = self.anchor
        for w in self.recent:
            a_loc, a_cov = self._laplace(w, a_loc, a_cov, a_loc)
        idx = [self.lay.block(n).start + r for n in PARAM_NAMES for r in rooms]
        f = np.ones(len(a_loc)); f[idx] = np.sqrt(self.cfg.drift.widen_variance_factor)
        self.anchor = (a_loc, jnp.asarray(np.asarray(a_cov) * np.outer(f, f)))
        self.recent = []
        self.loc, self.cov = self.anchor

    # ---- reading the memory ----
    def summary(self):
        z = norm.ppf(0.5 + self.cfg.training.interval_level / 2)
        mu = np.asarray(self.loc[:self.lay.phys]); sd = np.sqrt(np.diag(np.asarray(self.cov))[:self.lay.phys])
        mean, lo, hi = np.exp(mu), np.exp(mu - z * sd), np.exp(mu + z * sd)
        ua = self.lay.block("UA")
        width = (hi[ua] - lo[ua]) / mean[ua]
        t = self.cfg.training
        published = ((self.nights >= t.min_nights_before_publish) & (width <= t.publish_max_relative_width)
                     & (self.single_zone_hours >= t.min_single_zone_hours))
        return dict(names=self.lay.names(), mean=mean, lo=lo, hi=hi, sd_log=sd, ua_relative_width=width, ua_published=published,
                    single_zone_hours=self.single_zone_hours.tolist(),
                    sensor_noise_f=float(np.exp(self.loc[self.lay.sig_T])), meter_noise_fraction=float(np.exp(self.loc[self.lay.sig_Q])))

    def gain_profile(self):
        if not self.lay.gains:
            return None
        return np.asarray(self.cfg.gains.scale_btuh * jax.nn.softplus(self.loc[self.lay.gain0:])).reshape(self.lay.n, HOURS_PER_DAY)

    def state(self):
        """Persisted after each night: enough to resume learning on any machine."""
        return dict(anchor_loc=np.asarray(self.anchor[0]).tolist(), anchor_cov=np.asarray(self.anchor[1]).tolist(),
                    loc=np.asarray(self.loc).tolist(), cov=np.asarray(self.cov).tolist(), nights=self.nights,
                    single_zone_hours=self.single_zone_hours.tolist(), layout=dict(rooms=self.lay.n, gains=self.lay.gains),
                    recent=[{k: np.asarray(getattr(w, k)).tolist() for k in Window.__dataclass_fields__} for w in self.recent])

    @classmethod
    def from_state(cls, cfg: Config, emitter_types, state):
        recent = [Window(**{k: np.asarray(v) for k, v in w.items()}) for w in state["recent"]]
        lr = cls(cfg, emitter_types, prior=(jnp.asarray(state["anchor_loc"]), jnp.asarray(state["anchor_cov"])), nights=state["nights"],
                 single_zone_hours=state["single_zone_hours"], recent=recent)
        lr.loc, lr.cov = jnp.asarray(state["loc"]), jnp.asarray(state["cov"])
        return lr


def fit_mask(cfg: Config, hour: np.ndarray, n_rooms: int):
    """Room-hours that constrain the fit, per training.room_hours."""
    t = cfg.training
    keep = np.ones_like(hour, bool) if t.room_hours == "all" else (hour >= t.quiet_start_hour) & (hour < t.quiet_end_hour)
    return np.broadcast_to(keep, (n_rooms, len(hour))).copy()


def night_role(cfg: Config, night_number: int, excitation_planned: bool):
    """train | holdout | excite for night_number (0-based). Holdout nights are the last of each week."""
    if excitation_planned:
        return "excite"
    day_of_week = night_number % DAYS_PER_WEEK
    return "holdout" if day_of_week >= DAYS_PER_WEEK - cfg.training.holdout_nights_per_week else "train"
