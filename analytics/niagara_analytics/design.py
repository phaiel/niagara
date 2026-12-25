"""Choosing identification nights by expected information gain.

Each candidate design forces a set of valves open (others shut) for the configured window. Its value is
the expected information gain about the room parameters under the Laplace approximation,
EIG ≈ ½·log det(I + Σ·F(θ)) (Bayesian D-optimality), averaged over θ drawn from the learner's current
posterior. F is the Fisher information of the window's observations (each room's air temperature each
hour, and the metered heat), from JAX Jacobians of the learner's own two-node simulation.
"""

from __future__ import annotations
import itertools
import numpy as np
import jax
import jax.numpy as jnp
from .config import Config
from .learning import Learner, params


def candidate_designs(cfg: Config, room_ids: list[str]) -> dict[str, np.ndarray]:
    n, e = len(room_ids), cfg.excitation
    designs = {f"{r} alone": np.eye(n)[i] for i, r in enumerate(room_ids)}
    if e.include_pairs:
        for i, j in itertools.combinations(range(n), 2):
            designs[f"{room_ids[i]} + {room_ids[j]}"] = np.eye(n)[i] + np.eye(n)[j]
    if e.include_all_on:
        designs["all on"] = np.ones(n)
    if e.include_all_off:
        designs["all off"] = np.zeros(n)
    return designs


def expected_information_gain(learner: Learner, design, x0, T_out, T_water, solar=None):
    """x0: (n, 2) air and structure temperatures at the window start (learner.end_state());
    T_out (hours,), T_water (n, hours), solar (n, hours) forecasts for the window."""
    cfg, lay = learner.cfg, learner.lay
    hours = cfg.excitation.window_hours
    phys = lay.phys
    loc, cov = learner.loc, learner.cov
    thetas = jax.random.multivariate_normal(
        jax.random.PRNGKey(cfg.excitation.eig_seed), loc, cov, (cfg.excitation.eig_posterior_draws,)
    )
    opened = jnp.broadcast_to(jnp.asarray(design, float)[:, None], (lay.n, hours))
    solar = jnp.zeros((lay.n, hours)) if solar is None else jnp.asarray(solar)
    T_out, T_water, x0 = jnp.asarray(T_out), jnp.asarray(T_water), jnp.asarray(x0)

    def observe(theta_phys, theta_rest):
        theta = jnp.concatenate([theta_phys, theta_rest])
        temps, heat = learner.simulate(theta, x0, opened, T_out, solar, T_water, hours)
        return jnp.concatenate([temps.ravel(), heat.sum(0)])

    def eig_one(theta):
        rest = theta[phys:]
        f = lambda ph: observe(ph, rest)
        J = jax.jacfwd(f)(theta[:phys])
        y = f(theta[:phys])
        p = params(theta, lay)
        var_T = p["measurement"] ** 2 + p["process_air"] ** 2
        var = jnp.concatenate(
            [
                jnp.full(hours * lay.n, var_T),
                (p["meter"] * jnp.clip(y[hours * lay.n :], cfg.noise.meter_floor_btuh)) ** 2,
            ]
        )
        F = J.T @ (J / var[:, None])
        return 0.5 * jnp.linalg.slogdet(jnp.eye(phys) + cov[:phys, :phys] @ F)[1]

    return float(jnp.mean(jax.vmap(eig_one)(thetas)))


def window(cfg: Config):
    """(local start hour, hours) of an identification night's forced window, for the owner's instructions."""
    return cfg.excitation.window_start_hour, cfg.excitation.window_hours


def choose_design(learner: Learner, room_ids, x0, T_out, T_water, solar=None, nights_this_week: int = 0):
    """Best design and all scores. None when excitation.max_nights_per_week is reached. Rooms short of
    training.min_single_zone_hours are served first (fewest single-zone hours, ties by EIG); after that the
    highest-EIG design, or None once even the best adds less than excitation.stop_when_best_eig_below_nats."""
    cfg = learner.cfg
    if nights_this_week >= cfg.excitation.max_nights_per_week:
        return None, {}
    designs = candidate_designs(cfg, room_ids)
    scores = {k: expected_information_gain(learner, v, x0, T_out, T_water, solar) for k, v in designs.items()}
    hours = dict(zip(room_ids, learner.single_zone_hours))
    short = [r for r in room_ids if hours[r] < cfg.training.min_single_zone_hours]
    if short:
        fewest = min(hours[r] for r in short)
        solo = {f"{r} alone": scores[f"{r} alone"] for r in short if hours[r] == fewest}
        return max(solo, key=solo.get), scores
    best = max(scores, key=scores.get)
    if scores[best] < cfg.excitation.stop_when_best_eig_below_nats:
        return None, scores
    return best, scores
