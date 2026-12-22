"""Choosing identification nights by expected information gain.

Each candidate design forces a set of valves open (others shut) for the configured window.
Its value is the expected information gain about the room parameters under the Laplace
approximation, EIG ≈ ½·log det(I + Σ·F(θ)), the Bayesian D-optimality criterion, averaged
over θ drawn from the learner's current posterior. F is the Fisher information of the
window's observations (room temperatures each hour and manifold heat), from JAX Jacobians.
"""
from __future__ import annotations
import itertools
import numpy as np
import jax
import jax.numpy as jnp
from .config import Config
from .learning import Learner, room_step
from .config import HOURS_PER_DAY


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


def expected_information_gain(learner: Learner, design, T0, T_out, T_water):
    """T0: room temperatures at window start; T_out, T_water: forecasts for each window hour."""
    cfg, lay = learner.cfg, learner.lay
    hours = cfg.excitation.window_hours
    start = cfg.excitation.window_start_hour
    n_obs_phys = lay.phys
    loc = learner.loc[:lay.gain0]; cov = learner.cov[:lay.gain0, :lay.gain0]
    thetas = jax.random.multivariate_normal(jax.random.PRNGKey(cfg.excitation.eig_seed), loc, cov, (cfg.excitation.eig_posterior_draws,))
    design = jnp.asarray(design, float)
    zeros = jnp.zeros(lay.n)
    no_gain = learner.loc[lay.gain0:] if lay.gains else None

    def observe(phys, noise):
        theta = jnp.concatenate([phys, noise] + ([no_gain] if lay.gains else []))
        T, temps, heat = jnp.asarray(T0), [], []
        for h in range(hours):
            T, q = room_step(theta, lay, learner.exponent, T[:, None], design[:, None], T_out[h], zeros[:, None],
                             T_water[h], jnp.array([(start + h) % HOURS_PER_DAY]), cfg.gains.scale_btuh)
            T = T[:, 0]; temps.append(T); heat.append(q[:, 0].sum())
        return jnp.concatenate([jnp.stack(temps).ravel(), jnp.stack(heat)])

    def eig_one(theta):
        phys, noise = theta[:n_obs_phys], theta[n_obs_phys:lay.gain0]
        f = lambda ph: observe(ph, noise)
        J = jax.jacfwd(f)(phys); y = f(phys)
        sig_T, sig_Q = jnp.exp(noise[0]), jnp.exp(noise[1])
        var = jnp.concatenate([jnp.full(hours * lay.n, sig_T ** 2), (sig_Q * jnp.clip(y[hours * lay.n:], cfg.noise.meter_floor_btuh)) ** 2])
        F = J.T @ (J / var[:, None])
        return 0.5 * jnp.linalg.slogdet(jnp.eye(n_obs_phys) + cov[:n_obs_phys, :n_obs_phys] @ F)[1]

    return float(jnp.mean(jax.vmap(eig_one)(thetas)))


def choose_design(learner: Learner, room_ids, T0, T_out, T_water):
    """Best design and all scores. Rooms short of training.min_single_zone_hours are served first:
    the room with the fewest single-zone hours, ties broken by EIG. After that, the highest-EIG design,
    or None once even the best adds less than excitation.stop_when_best_eig_below_nats."""
    designs = candidate_designs(learner.cfg, room_ids)
    scores = {k: expected_information_gain(learner, v, T0, T_out, T_water) for k, v in designs.items()}
    hours = dict(zip(room_ids, learner.single_zone_hours))
    short = [r for r in room_ids if hours[r] < learner.cfg.training.min_single_zone_hours]
    if short:
        fewest = min(hours[r] for r in short)
        solo = {f"{r} alone": scores[f"{r} alone"] for r in short if hours[r] == fewest}
        return max(solo, key=solo.get), scores
    best = max(scores, key=scores.get)
    if scores[best] < learner.cfg.excitation.stop_when_best_eig_below_nats:
        return None, scores
    return best, scores
