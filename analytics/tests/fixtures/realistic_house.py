"""Simulator for realistic_house.toml. Produces an hourly frame keyed by system.json signal ids, the
true per-room values the learner is scored against, and the owner events that were written down."""

from __future__ import annotations
import copy
import datetime as dt
import json
import pathlib
import tomllib
import zoneinfo
import numpy as np
import pandas as pd

SPEC_PATH = pathlib.Path(__file__).with_suffix(".toml")
SYSTEM_PATH = pathlib.Path(__file__).resolve().parents[3] / "local" / "config" / "system.json"
MINUTES_PER_HOUR = 60
HOURS_PER_DAY = 24
BTU_PER_GPM_F = 500.0  # water: 8.33 lb/gal × 60 min/h × 1 BTU/lb·°F
PERCENT = 100.0


def spec(path=SPEC_PATH, **overrides):
    s = tomllib.loads(pathlib.Path(path).read_text())
    for section, values in overrides.items():
        s[section] = (
            {**s[section], **values} if isinstance(values, dict) and isinstance(s.get(section), dict) else values
        )
    return s


def system(path=SYSTEM_PATH):
    return json.loads(pathlib.Path(path).read_text())


def signal_map(sysj):
    zone, asset = {}, {}
    for sig in sysj["signals"]:
        role = sig.get("meta", {}).get("role")
        if sig.get("zone_id"):
            zone.setdefault(sig["zone_id"], {})[role] = sig["id"]
        if sig.get("asset_id"):
            asset.setdefault(sig["asset_id"], {})[role] = sig["id"]
    return zone, asset


def in_hours(h, start, end):
    """Local hour h (float) in [start, end), wrapping past midnight when end <= start."""
    return (h >= start) & (h < end) if start < end else (h >= start) | (h < end)


def simulate(days, s=None, manifold_types=None, excitation=None, excitation_window=(1, 3), quiet=(0, 6), sysj=None):
    """excitation: {day index: [zone ids forced to call]} during excitation_window = (start hour, hours), others off.
    quiet: local (start, end) hours used to define the true constant gain G."""
    s = copy.deepcopy(s or spec())
    sysj = sysj or system()
    mm = s["mismatch"]
    manifold_types = manifold_types or {"radman": "cast_iron_radiator", "ufman": "radiant_floor"}
    zones = [z for z in sysj["zones"]]
    ids = [z["id"] for z in zones]
    n = len(ids)
    etype = [manifold_types[z["manifold_id"]] for z in zones]
    manifolds = sorted({z["manifold_id"] for z in zones})
    R = {k: np.array([s["rooms"][z][k] for z in ids], float) for k in s["rooms"][ids[0]]}
    hy, bo, th, pe, ev, we, ge = (
        s[k] for k in ("hydronics", "boiler", "thermostats", "people", "events", "weather", "geometry")
    )
    rngs = [np.random.default_rng(q) for q in np.random.SeedSequence(s["seed"]).spawn(12)]

    spm = s["step_minutes"]
    sph = MINUTES_PER_HOUR // spm
    dt_h = spm / MINUTES_PER_HOUR
    N = (days * HOURS_PER_DAY + 1) * sph
    tz = zoneinfo.ZoneInfo(s["time_zone"])
    start = dt.datetime.combine(dt.date.fromisoformat(s["start_local_date"]), dt.time(), tz)
    t_h = np.arange(N) * dt_h
    local = pd.DatetimeIndex([start + dt.timedelta(hours=float(x)) for x in t_h[::sph]])
    hod = (t_h + 0) % HOURS_PER_DAY  # local clock (start is local midnight; DST ignored for January)
    day = (t_h // HOURS_PER_DAY).astype(int)

    # weather
    ar = np.zeros(N)
    for k in range(1, N):
        ar[k] = we["ar_keep"] * ar[k - 1] + rngs[0].normal(0, we["ar_sd_f"])
    T_out = (
        we["mean_f"]
        - we["daily_swing_f"] * np.cos(2 * np.pi * (hod - we["coldest_hour"]) / HOURS_PER_DAY)
        + we["synoptic_swing_f"] * np.sin(2 * np.pi * t_h / (HOURS_PER_DAY * we["synoptic_period_days"]))
        + ar
    )
    cloud = rngs[1].uniform(we["cloud_min"], we["cloud_max"], days + 1)[day]
    rise = we["sun_rise_hour"]
    length = we["day_length_hours"]
    irr = (
        np.where(in_hours(hod, rise, rise + length), np.sin(np.pi * (hod - rise) / length), 0)
        * we["peak_irradiance_btuh_ft2"]
        * cloud
    )
    solar_true = R["solar_aperture_ft2"][:, None] * R["facade_share"][:, None] * irr[None, :]
    geo_err = rngs[2].normal(0, ge["solar_error_sd"], n) if mm["geometry_error"] else np.zeros(n)
    solar_input = solar_true * (1 + geo_err)[:, None]
    to_air = ge["solar_to_air_fraction"]

    # rooms
    ua_eff = R["ua_air"] + R["h_air_mass"] * R["ua_mass"] / (R["h_air_mass"] + R["ua_mass"])
    n_true = np.array([hy["emitter_exponent_true"][t] for t in etype]) if mm["exponent"] else None
    design_dT = np.array([hy["design_water_minus_room_f"][t] for t in etype])
    gpm = np.array([hy["zone_flow_gpm"][t] for t in etype])
    lag = np.array([hy["emitter_lag_hours"][t] for t in etype])
    emit_air = np.array([hy["emitter_to_air_fraction"][t] for t in etype])

    def exponent(cfg_exponents):
        return n_true if n_true is not None else np.array([cfg_exponents[t] for t in etype])

    bias = rngs[3].normal(0, th["bias_sd_f"], n) if mm["sensor_bias"] else np.zeros(n)
    delay = int(np.ceil(th["valve_delay_minutes"] / spm)) if mm["valve_delay"] else 0
    pairs = [(ids.index(a), ids.index(b), h) for a, b, h in s["coupling"]["pairs"]] if mm["coupling"] else []

    # gains (air node), BTU/h per step
    gains = np.tile(np.full(n, pe["base_gain_btuh"])[:, None], (1, N))
    present = rngs[4].random((n, days + 1)) < pe["presence_probability"]
    if mm["sleepers"]:
        asleep = in_hours(hod, pe["sleep_start_hour"], pe["sleep_end_hour"])[None, :]
        night_of = np.where(hod < pe["sleep_end_hour"], day - 1, day).clip(0)
        gains += R["sleepers"][:, None] * pe["sleeper_btuh"] * asleep * present[:, night_of]
    daily = rngs[5].uniform(0.3, 1.0, days + 1)[day]
    if mm["occupancy"]:
        for r in pe["day_rooms"]:
            gains[ids.index(r)] += (
                pe["day_people_btuh"] * daily * in_hours(hod, pe["day_start_hour"], pe["day_end_hour"])
            )
        gains[ids.index(pe["cooking_room"])] += (
            pe["cooking_btuh"] * daily * in_hours(hod, pe["cooking_start_hour"], pe["cooking_end_hour"])
        )
    events, reported = [], []
    extra_ua = np.zeros((n, N))
    if mm["events"]:
        for d in range(days):
            if d % ev["party_every_days"] == ev["party_every_days"] // 2:
                on = (day == d) & in_hours(hod, ev["party_start_hour"], ev["party_end_hour"])
                for r in ev["party_rooms"]:
                    gains[ids.index(r)] += ev["party_btuh"] * on
                events.append(("guests", ev["party_rooms"], d, ev["party_start_hour"], d, ev["party_end_hour"]))
            if d % ev["window_open_every_days"] == ev["window_open_every_days"] // 2:
                on = ((day == d) & (hod >= ev["window_open_start_hour"])) | (
                    (day == d + 1) & (hod < ev["window_open_end_hour"])
                )
                extra_ua[ids.index(ev["window_open_room"])] += ev["window_open_extra_ua"] * on
                events.append(
                    (
                        "window_open",
                        [ev["window_open_room"]],
                        d,
                        ev["window_open_start_hour"],
                        d + 1,
                        ev["window_open_end_hour"],
                    )
                )
        keep = rngs[6].random(len(events)) < ev["report_probability"]
        for (kind, rooms, d0, h0, d1, h1), k in zip(events, keep):
            if k:
                t0 = start + dt.timedelta(days=d0, hours=h0)
                t1 = start + dt.timedelta(days=d1, hours=h1)
                reported.append(
                    dict(
                        kind=kind,
                        room_ids=list(rooms),
                        start=t0.isoformat(),
                        end=t1.isoformat(),
                        exclude_from_training=True,
                        note="simulated",
                    )
                )

    # dhw draws (boiler only)
    dhw = np.zeros(N)
    if mm["dhw"]:
        for d in range(days + 1):
            for hr in bo["dhw_hours"][: bo["dhw_draws_per_day"]]:
                t0 = d * HOURS_PER_DAY + hr + rngs[7].uniform(-bo["dhw_jitter_hours"], bo["dhw_jitter_hours"])
                dhw[(t_h >= t0) & (t_h < t0 + bo["dhw_draw_minutes"] / MINUTES_PER_HOUR)] = bo["dhw_btuh"]

    ch = s.get("change", {"room": ids[0], "day": days + 1, "ua_factor": 1.0})
    change_factor = np.ones((n, N))
    change_factor[ids.index(ch["room"]), day >= ch["day"]] = ch["ua_factor"]
    excitation = excitation or {}
    ex_start, ex_hours = excitation_window
    forced = np.zeros((n, N), bool)
    force_on = np.zeros(N, bool)
    for d, zs in excitation.items():
        on = (day == d) & (hod >= ex_start) & (hod < ex_start + ex_hours)
        force_on |= on
        for z in zs:
            forced[ids.index(z)] |= on

    def run(cfg_exponents):
        n_e = exponent(cfg_exponents)
        K = hy["emitter_oversize"] * ua_eff * (hy["design_room_f"] - hy["design_outdoor_f"]) / design_dT**n_e
        Ta = np.array([s["rooms"][z]["setpoint_f"] for z in ids], float)
        Tm = Ta.copy()
        q = np.zeros(n)
        q_water_prev = np.zeros(n)
        call = np.zeros(n, bool)
        rec = {k: np.zeros((n, N)) for k in ("reading", "call", "valve", "q")}
        recm = {k: np.zeros((len(manifolds), N)) for k in ("supply", "ret", "flow", "Q")}
        recb = {k: np.zeros(N) for k in ("supply", "ret", "out", "mod")}
        valve_hist = [np.zeros(n, bool)] * (delay + 1)
        sp = R["setpoint_f"]
        for k in range(N):
            h = hod[k]
            reading = Ta + bias
            if mm["quantization"]:
                reading = np.round(reading / th["resolution_f"]) * th["resolution_f"]
            target = sp - th["setback_f"] * in_hours(h, th["setback_start_hour"], th["setback_end_hour"])
            call = np.where(
                reading < target - th["deadband_f"], True, np.where(reading > target + th["deadband_f"], False, call)
            )
            if force_on[k]:
                call = forced[:, k].copy()
            valve_hist = valve_hist[1:] + [call.copy()]
            valve = valve_hist[0]
            rad_sup = max(hy["rad_supply_at_0f"] - hy["rad_supply_slope_f_per_f"] * T_out[k], hy["rad_supply_min_f"])
            uf_sup = max(hy["uf_supply_at_0f"] - hy["uf_supply_slope_f_per_f"] * T_out[k], hy["uf_supply_min_f"])
            sup = np.array([rad_sup if t == "cast_iron_radiator" else uf_sup for t in etype])
            Tw = sup - q_water_prev / (BTU_PER_GPM_F * gpm) / 2
            q_target = K * np.clip(Tw - Ta, 0, None) ** n_e * valve  # heat the water delivers while flowing
            q = (
                q + (q_target - q) * np.minimum(dt_h / lag, 1) if mm["emitter_lag"] else q_target
            )  # heat the emitter gives the room
            g_air = gains[:, k] + to_air * solar_true[:, k] + emit_air * q
            g_mass = (1 - to_air) * solar_true[:, k] + (1 - emit_air) * q
            coup = np.zeros(n)
            for i, j, hij in pairs:
                coup[i] += hij * (Ta[j] - Ta[i])
                coup[j] += hij * (Ta[i] - Ta[j])
            ua_air = R["ua_air"] * change_factor[:, k] + extra_ua[:, k]
            if mm["two_node"]:
                dTa = (g_air + ua_air * (T_out[k] - Ta) + R["h_air_mass"] * (Tm - Ta) + coup) / R["c_air"]
                dTm = (g_mass + R["ua_mass"] * change_factor[:, k] * (T_out[k] - Tm) + R["h_air_mass"] * (Ta - Tm)) / R[
                    "c_mass"
                ]
                Ta, Tm = Ta + dt_h * dTa, Tm + dt_h * dTm
            else:
                Ta = Ta + dt_h * (
                    g_air + g_mass + (ua_eff * change_factor[:, k] + extra_ua[:, k]) * (T_out[k] - Ta) + coup
                ) / (R["c_air"] + R["c_mass"])
                Tm = Ta
            q_water_prev = q_target
            rec["reading"][:, k], rec["call"][:, k], rec["valve"][:, k], rec["q"][:, k] = reading, call, valve, q
            for mi, m in enumerate(manifolds):
                on = np.array([z["manifold_id"] == m for z in zones])
                Qm = (q_target * on).sum()
                flow = (gpm * valve * on).sum()
                s_m = sup[on][0]
                recm["supply"][mi, k], recm["Q"][mi, k], recm["flow"][mi, k] = s_m, Qm, flow
                recm["ret"][mi, k] = (
                    s_m - Qm / (BTU_PER_GPM_F * flow) if flow > 0 else s_m - hy["no_flow_return_drop_f"]
                )
            water = recm["Q"][:, k].sum() * (1 + bo["pipe_loss_fraction"]) + bo["pipe_loss_btuh"] * (
                recm["Q"][:, k].sum() > 0
            )
            out = water + dhw[k]
            b_sup = rad_sup + hy["boiler_supply_above_rad_f"]
            b_flow = max(recm["flow"][:, k].sum(), gpm.min())
            b_ret = b_sup - out / (BTU_PER_GPM_F * b_flow)
            eff = np.clip(
                bo["efficiency_at_100f_return"] - bo["efficiency_slope_per_f"] * (b_ret - 100),
                bo["efficiency_min"],
                bo["efficiency_max"],
            )
            out = min(out, bo["rated_input_btuh"] * eff)  # the burner can't exceed its rating
            recb["supply"][k], recb["ret"][k], recb["out"][k], recb["mod"][k] = (
                b_sup,
                b_ret,
                out,
                out / (bo["rated_input_btuh"] * eff) * PERCENT,
            )
        return rec, recm, recb, K, n_e

    def hourly(a):
        a = np.asarray(a, float)
        return a.reshape(a.shape[:-1] + (-1, sph)).mean(-1)

    def frame_for(cfg_exponents):
        rec, recm, recb, K, n_e = run(cfg_exponents)
        zs, asset = signal_map(sysj)
        noise = lambda shape, f: 1 + (rngs[8].normal(0, f, shape) if f else 0)
        cols = {}
        for i, z in enumerate(ids):
            cols[zs[z]["temperature"]] = hourly(rec["reading"][i])
            cols[zs[z]["call"]] = hourly(rec["call"][i])
            cols[zs[z]["end_switch"]] = hourly(rec["valve"][i])
            cols[zs[z]["setpoint"]] = np.full(len(local), R["setpoint_f"][i])
            cols[f"{z}.solar"] = hourly(solar_input[i])
        for mi, m in enumerate(manifolds):
            a = asset[m]
            cols[a["supply_temperature"]] = hourly(recm["supply"][mi])
            cols[a["return_temperature"]] = hourly(recm["ret"][mi])
            cols[a["heat_rate"]] = hourly(recm["Q"][mi] * noise(N, hy["meter_noise_fraction"]))
        b = asset["boiler"]
        cols[b["supply_temperature"]] = hourly(recb["supply"])
        cols[b["return_temperature"]] = hourly(recb["ret"])
        cols[b["heat_rate"]] = hourly(recb["out"] * noise(N, hy["meter_noise_fraction"]))
        cols[b["modulation"]] = hourly(recb["mod"])
        local_out = (
            T_out
            + we["local_sensor_bias_f"]
            + rngs[9].normal(0, we["local_sensor_noise_f"], N)
            + we["local_sensor_sun_f_per_btuh_ft2"] * irr
        )
        cols[next(x["id"] for x in sysj["signals"] if x.get("meta", {}).get("role") == "outdoor_temperature")] = hourly(
            local_out
        )
        api_bias = np.zeros(N)
        if mm["api_weather_error"]:
            for k in range(1, N):
                api_bias[k] = we["api_bias_keep"] * api_bias[k - 1] + rngs[10].normal(
                    0, we["api_bias_sd_f"] * np.sqrt(1 - we["api_bias_keep"] ** 2)
                )
        api = hourly(T_out + api_bias)
        lagh = we["api_lag_hours"] if mm["api_weather_error"] else 0
        cols["weather.api"] = np.concatenate([np.full(lagh, api[0]), api[: len(api) - lagh]])
        frame = pd.DataFrame(cols, index=local.tz_convert("UTC"))
        q_lo, q_hi = quiet
        gq = gains[:, in_hours(hod, q_lo, q_hi)].mean(1)
        truth = {
            z: dict(
                UA=float(ua_eff[i]),
                emitter_k=float(K[i]),
                emitter_exponent=float(n_e[i]),
                G=float(gq[i]),
                emitter_type=etype[i],
            )
            for i, z in enumerate(ids)
        }
        return frame, truth

    return frame_for, reported, events


def reference_output(truth_room, reference_dt):
    """Emitter output at the reference water-to-room difference, comparable across exponents."""
    return truth_room["emitter_k"] * reference_dt ** truth_room["emitter_exponent"]
