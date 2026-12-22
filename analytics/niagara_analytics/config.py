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


class Physics(Strict):
    emitter_exponent: dict[str, float]
    manifold_emitter_type: dict[str, str]
    emitter_mean_below_supply_f: float = Field(ge=0)

    @model_validator(mode="after")
    def types_known(self):
        missing = set(self.manifold_emitter_type.values()) - set(self.emitter_exponent)
        if missing:
            raise ValueError(f"emitter types without an exponent: {sorted(missing)}")
        return self


class Priors(Strict):
    ua_btuh_per_f: float = Field(gt=0)
    capacity_btu_per_f: float = Field(gt=0)
    emitter_k: float = Field(gt=0)
    solar_aperture_ft2: float = Field(gt=0)
    parameter_log_sd: float = Field(gt=0)


class Noise(Strict):
    room_sensor_f: float = Field(gt=0)
    room_sensor_log_sd: float = Field(gt=0)
    meter_fraction: float = Field(gt=0, lt=1)
    meter_fraction_log_sd: float = Field(gt=0)
    meter_floor_btuh: float = Field(gt=0)


class Gains(Strict):
    enabled: bool
    scale_btuh: float = Field(gt=0)
    initial_btuh: float = Field(gt=0)
    gp_sd: float = Field(gt=0)
    gp_lengthscale_hours: float = Field(gt=0)
    gp_jitter: float = Field(gt=0)


class Training(Strict):
    room_hours: Literal["all", "quiet"]
    quiet_start_hour: int = Field(ge=0, le=LAST_HOUR)
    quiet_end_hour: int = Field(ge=1, le=HOURS_PER_DAY)
    replay_nights: int = Field(ge=1)
    forgetting_per_night: float = Field(ge=0)
    interval_level: float = Field(gt=0, lt=1)
    publish_max_relative_width: float = Field(gt=0)
    min_nights_before_publish: int = Field(ge=1)
    holdout_nights_per_week: int = Field(ge=0, lt=DAYS_PER_WEEK)
    min_single_zone_hours: int = Field(ge=0)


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
    delta_f_per_h: float = Field(ge=0)
    threshold_f_per_h: float = Field(gt=0)
    alpha: float = Field(gt=0, le=1)
    widen_variance_factor: float = Field(ge=1)


class Inference(Strict):
    optimizer: Literal["trust-ncg", "trust-exact", "trust-krylov"]
    gradient_tolerance: float = Field(gt=0)
    accept_gradient_max: float = Field(gt=0)
    max_iterations: int = Field(ge=1)
    covariance_jitter: float = Field(gt=0)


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
    physics: Physics
    priors: Priors
    noise: Noise
    gains: Gains
    training: Training
    excitation: Excitation
    drift: Drift
    inference: Inference
    ai: AI


def load(path: str | pathlib.Path = DEFAULT_PATH, **overrides) -> Config:
    """Load the TOML file; overrides are nested dicts merged on top (for experiments and tests)."""
    data = tomllib.loads(pathlib.Path(path).read_text())
    for section, values in overrides.items():
        data[section] = {**data.get(section, {}), **values}
    return Config.model_validate(data)
