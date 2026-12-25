"""Typed, validated configuration. Every tunable lives in config/learning.toml."""

from __future__ import annotations
import pathlib
import tomllib
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator

DEFAULT_PATH = pathlib.Path(__file__).resolve().parents[1] / "config" / "learning.toml"
HOURS_PER_DAY = 24
LAST_HOUR = HOURS_PER_DAY - 1
DAYS_PER_WEEK = 7


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class House(Strict):
    system_json: str
    time_zone: str
    weather_api_signal: str
    solar_signal_template: str


class Sensors(Strict):
    valve_state: Literal["end_switch", "call"]
    heat: Literal["manifold_meter", "boiler_meter", "boiler_modulation", "none"]
    water_temperature: Literal["supply_return", "supply_only", "boiler_supply"]
    outdoor: Literal["local", "weather_api"]
    boiler_rated_input_btuh: float = Field(gt=0)
    boiler_efficiency: float = Field(gt=0, le=1)


class Physics(Strict):
    emitter_exponent: dict[str, float]
    manifold_emitter_type: dict[str, str]
    emitter_mean_below_supply_f: float = Field(ge=0)
    reference_delta_t_f: dict[str, float]
    emitter_to_air_fraction: dict[str, float]

    @model_validator(mode="after")
    def types_known(self):
        missing = (
            (set(self.manifold_emitter_type.values()) - set(self.emitter_exponent))
            | (set(self.emitter_exponent) ^ set(self.reference_delta_t_f))
            | (set(self.emitter_exponent) ^ set(self.emitter_to_air_fraction))
        )
        if missing:
            raise ValueError(f"emitter types without an exponent: {sorted(missing)}")
        return self


class Priors(Strict):
    ua_air_btuh_per_f: float = Field(gt=0)
    ua_mass_btuh_per_f: float = Field(gt=0)
    air_mass_coupling_btuh_per_f: float = Field(gt=0)
    capacity_air_btu_per_f: float = Field(gt=0)
    capacity_mass_btu_per_f: float = Field(gt=0)
    emitter_k: dict[str, float]
    parameter_log_sd: float = Field(gt=0)


class Solar(Strict):
    input_log_sd: float = Field(gt=0)
    to_air_fraction: float = Field(ge=0, le=1)


class Gains(Strict):
    constant_btuh: float = Field(gt=0)
    constant_log_sd: float = Field(gt=0)


class Noise(Strict):
    process_air_f: float = Field(gt=0)
    process_mass_f: float = Field(gt=0)
    process_log_sd: float = Field(gt=0)
    room_sensor_f: float = Field(gt=0)
    room_sensor_log_sd: float = Field(gt=0)
    meter_fraction: float = Field(gt=0, lt=1)
    meter_fraction_log_sd: float = Field(gt=0)
    meter_floor_btuh: float = Field(gt=0)


class Training(Strict):
    room_hours: Literal["all", "quiet"]
    quiet_start_hour: int = Field(ge=0, le=LAST_HOUR)
    quiet_end_hour: int = Field(ge=1, le=HOURS_PER_DAY)
    replay_nights: int = Field(ge=1)
    outlier_sigma: float = Field(ge=0)
    autocorrelation_inflation: bool
    max_covariance_inflation: float = Field(ge=1)
    forgetting_per_night: float = Field(ge=0)
    interval_level: float = Field(gt=0, lt=1)
    publish_max_relative_width: float = Field(gt=0)
    min_nights_before_publish: int = Field(ge=1)
    min_single_zone_hours: int = Field(ge=0)
    single_zone_min_open: float = Field(gt=0, le=1)
    single_zone_max_other_open: float = Field(ge=0)


class Excitation(Strict):
    window_start_hour: int = Field(ge=0, le=LAST_HOUR)
    window_hours: int = Field(ge=1, le=HOURS_PER_DAY)
    include_all_off: bool
    include_all_on: bool
    include_pairs: bool
    eig_posterior_draws: int = Field(ge=2)
    eig_seed: int
    stop_when_best_eig_below_nats: float = Field(ge=0)
    max_nights_per_week: int = Field(ge=0, le=DAYS_PER_WEEK)


class Drift(Strict):
    enabled: bool
    min_nights: int = Field(ge=1)
    delta_sd: float = Field(ge=0)
    threshold_sd: float = Field(gt=0)
    alpha: float = Field(gt=0, le=1)
    widen_variance_factor: float = Field(ge=1)
    widen_parameters: list[str]


class Evaluation(Strict):
    warmup_nights: int = Field(ge=1)
    forecast_hours: int = Field(ge=1)
    lightgbm_rounds: int = Field(ge=1)
    lightgbm_learning_rate: float = Field(gt=0)
    lightgbm_leaves: int = Field(ge=2)
    lightgbm_threads: int = Field(ge=1)


class Tuning(Strict):
    trials: int = Field(ge=1)
    seed: int
    space: dict[str, list[float]]

    @model_validator(mode="after")
    def ranges(self):
        for key, bounds in self.space.items():
            if "." not in key or len(bounds) != 2 or bounds[0] >= bounds[1]:
                raise ValueError(f"tuning.space entry {key} must be 'section.key' = [low, high]")
        return self


class Inference(Strict):
    optimizer: Literal["trust-ncg", "trust-exact", "trust-krylov"]
    gradient_tolerance: float = Field(gt=0)
    accept_gradient_max: float = Field(gt=0)
    max_iterations: int = Field(ge=1)
    covariance_jitter: float = Field(gt=0)
    missing_observation_variance: float = Field(gt=0)
    initial_state_sd_f: float = Field(gt=0)


class Provider(Strict):
    model: str
    api_key_env: str
    base_url: str


class AI(Strict):
    provider: Literal["anthropic", "openai", "xai"]
    max_output_tokens: int = Field(ge=1)
    timeout_seconds: float = Field(gt=0)
    max_retries: int = Field(ge=0)
    providers: dict[str, Provider]

    @model_validator(mode="after")
    def provider_configured(self):
        if self.provider not in self.providers:
            raise ValueError(f"no [ai.providers.{self.provider}] section")
        if not self.providers[self.provider].model:
            raise ValueError(f"[ai.providers.{self.provider}] model is empty but that provider is selected")
        return self


class Config(Strict):
    house: House
    sensors: Sensors
    physics: Physics
    priors: Priors
    solar: Solar
    gains: Gains
    noise: Noise
    training: Training
    excitation: Excitation
    drift: Drift
    evaluation: Evaluation
    tuning: Tuning
    inference: Inference
    ai: AI


def load(
    path: str | pathlib.Path = DEFAULT_PATH, overrides_path: str | pathlib.Path | None = None, **overrides
) -> Config:
    """Load the TOML file, then an optional overrides file (e.g. the output of tuning), then keyword
    overrides {section: {key: value}} (experiments and tests)."""
    data = tomllib.loads(pathlib.Path(path).read_text())
    layers = [tomllib.loads(pathlib.Path(overrides_path).read_text())] if overrides_path else []
    for layer in layers + [overrides]:
        for section, values in layer.items():
            data[section] = {**data.get(section, {}), **values}
    return Config.model_validate(data)


def resolve(cfg: Config, relative: str) -> pathlib.Path:
    """Paths in the config are relative to the config file's folder."""
    return (DEFAULT_PATH.parent / relative).resolve()


def with_values(cfg: Config, dotted: dict[str, float]) -> Config:
    """A copy of cfg with 'section.key' values replaced (used by tuning)."""
    data = cfg.model_dump()
    for key, value in dotted.items():
        section, name = key.split(".", 1)
        data[section][name] = value
    return Config.model_validate(data)
