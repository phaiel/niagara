"""Simulator for the synthetic manifold described in synthetic_house.toml."""
from __future__ import annotations
import pathlib
import tomllib
import numpy as np
from niagara_analytics.learning import Window, HOURS_PER_DAY

SPEC_PATH = pathlib.Path(__file__).with_suffix(".toml")


def spec(path=SPEC_PATH):
    return tomllib.loads(pathlib.Path(path).read_text())


def truth(s):
    keys = ("ua_btuh_per_f", "capacity_btu_per_f", "emitter_k", "solar_aperture_ft2")
    return np.concatenate([[r[k] for r in s["room"]] for k in keys])


def weather(s, days):
    w = s["weather"]; noise_rng, cloud_rng = (np.random.default_rng(q) for q in np.random.SeedSequence(w["seed"]).spawn(2))
    H = HOURS_PER_DAY * days; t = np.arange(H)
    T_out = (w["mean_f"] + w["daily_swing_f"] * np.sin(2 * np.pi * (t - w["daily_peak_hour"] + HOURS_PER_DAY / 4) / HOURS_PER_DAY)
             + w["synoptic_swing_f"] * np.sin(2 * np.pi * t / (HOURS_PER_DAY * w["synoptic_period_days"])) + noise_rng.normal(0, w["noise_f"], H))
    clear = cloud_rng.uniform(w["cloud_min"], w["cloud_max"], days).repeat(HOURS_PER_DAY)
    sun = np.clip(np.sin(2 * np.pi * (t - w["sun_rise_hour"]) / HOURS_PER_DAY), 0, None) * clear * w["peak_irradiance_btuh_ft2"]
    facade = np.stack([sun * r["facade_share"] for r in s["room"]])
    b = s["boiler"]
    T_supply = b["reset_supply_at_design_f"] - b["reset_slope_f_per_f"] * (T_out - b["reset_design_outdoor_f"])
    return dict(t=t, T_out=T_out, facade=facade, T_water=T_supply - b["emitter_mean_below_supply_f"], hour=t % HOURS_PER_DAY)


def simulate(days, s=None, linked=None, excitation=None, gains=False, ua_change=None, exponent=None, excitation_window=(1, 3)):
    """linked: tuple of room indices whose thermostats always call together.
    excitation: {day: 0/1 per room} forced for excitation_window = (start hour, hours).
    ua_change: (hour, multiplier per room) applied from that hour on."""
    s = s or spec()
    rooms = s["room"]; n = len(rooms); w = weather(s, days); H = len(w["t"])
    th, sen, g = s["thermostat"], s["sensors"], s["gains"]
    # Separate streams, so a longer simulation extends a shorter one instead of reshuffling it.
    gain_rng, meter_rng, sensor_rng = (np.random.default_rng(q) for q in np.random.SeedSequence(s["seed"]).spawn(3))
    UA = np.array([r["ua_btuh_per_f"] for r in rooms]); C = np.array([r["capacity_btu_per_f"] for r in rooms])
    K = np.array([r["emitter_k"] for r in rooms]); A = np.array([r["solar_aperture_ft2"] for r in rooms])
    sp = np.array([r["setpoint_f"] for r in rooms])
    gain_profile = np.zeros((n, HOURS_PER_DAY))
    if gains:
        gain_profile[g["evening_room"], g["evening_start_hour"]:g["evening_end_hour"]] = g["evening_btuh"]
    daily = gain_rng.uniform(g["daily_factor_min"], g["daily_factor_max"], days)
    T = np.zeros((n, H)); T[:, 0] = th["initial_room_f"]
    opened = np.zeros((n, H)); q = np.zeros((n, H)); state = np.zeros(n, bool)
    excitation = excitation or {}
    ex_start, ex_hours = excitation_window
    for k in range(H - 1):
        if ua_change is not None and k == ua_change[0]:
            UA = UA * np.asarray(ua_change[1])
        day, hr = divmod(k, HOURS_PER_DAY)
        setpoint = sp - th["setback_f"] * (th["setback_start_hour"] <= hr < th["setback_end_hour"])
        state = np.where(T[:, k] < setpoint - th["deadband_f"], True, np.where(T[:, k] > setpoint + th["deadband_f"], False, state))
        if linked:
            state[list(linked)] = state[list(linked)].any()
        o = state.astype(float)
        if day in excitation and ex_start <= hr < ex_start + ex_hours:
            o = np.asarray(excitation[day], float)
        opened[:, k] = o
        q[:, k] = K * np.clip(w["T_water"][k] - T[:, k], 0, None) ** exponent * o
        T[:, k + 1] = T[:, k] + (q[:, k] - UA * (T[:, k] - w["T_out"][k]) + A * w["facade"][:, k] + gain_profile[:, hr] * daily[day]) / C
    Q = q.sum(0) * (1 + meter_rng.normal(0, sen["meter_noise_fraction"], H))
    Tm = T + sensor_rng.normal(0, sen["room_noise_f"], T.shape)
    return dict(Tm=Tm, Q=Q, opened=opened, daily_gain_factor=daily, gain_profile=gain_profile, **w)


def window(sim, day, mask_fn, days=1):
    a = HOURS_PER_DAY * day; b = min(a + HOURS_PER_DAY * days, sim["Tm"].shape[1] - 1)
    hour = sim["hour"][a:b]
    return Window(T=sim["Tm"][:, a:b], T_next=sim["Tm"][:, a + 1:b + 1], Q=sim["Q"][a:b], open=sim["opened"][:, a:b], T_out=sim["T_out"][a:b],
                  facade=sim["facade"][:, a:b], T_water=sim["T_water"][a:b], hour=hour, mask=mask_fn(hour),
                  meter_mask=np.ones(b - a, bool))
