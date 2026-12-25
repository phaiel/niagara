"""Hosted-model calls with a fixed JSON contract.

The AI never fits or changes parameters. It turns owner notes into training events and turns the
learner's results into a plain-language brief. Every reply must match the task's JSON schema: the
schema is sent in the prompt and through the provider's structured-output parameter, and the reply
is validated again here before anything uses it.

Providers: Anthropic (Messages API, output_config.format) and OpenAI-compatible Chat Completions
(OpenAI and xAI, response_format json_schema, strict).
"""

from __future__ import annotations
import datetime as dt
import json
import os
import pathlib
import jsonschema
from .config import Config

HERE = pathlib.Path(__file__).parent
TASKS = ("owner_events", "nightly_brief")


class AIError(RuntimeError):
    """The reply was cut off, refused, or broke the contract; nothing downstream sees it."""


def schema(task: str) -> dict:
    return json.loads((HERE / "schemas" / f"{task}.schema.json").read_text())


def wire_schema(task: str) -> dict:
    """The schema as sent to a provider: annotation keywords some structured-output implementations
    reject ($schema, title) are dropped; validation here still uses the full file."""
    return {k: v for k, v in schema(task).items() if k not in ("$schema", "title")}


def prompt(task: str, **fields) -> str:
    template = (HERE / "prompts" / f"{task}.md").read_text()
    return template.format(schema=json.dumps(schema(task), indent=1), **fields)


def _client(cfg: Config, http_client=None, api_key=None):
    a = cfg.ai
    p = a.providers[a.provider]
    if not p.model:
        raise AIError(f"[ai.providers.{a.provider}] model is empty; set it in config/learning.toml")
    key = api_key or os.environ.get(p.api_key_env)
    if not key:
        raise AIError(f"environment variable {p.api_key_env} is not set")
    common = dict(
        api_key=key, base_url=p.base_url, timeout=a.timeout_seconds, max_retries=a.max_retries, http_client=http_client
    )
    if a.provider == "anthropic":
        import anthropic

        return anthropic.Anthropic(**common), p.model
    import openai

    return openai.OpenAI(**common), p.model


def call(cfg: Config, task: str, user_prompt: str, http_client=None, api_key=None) -> dict:
    """One structured request. Returns the validated JSON object or raises AIError."""
    if task not in TASKS:
        raise AIError(f"unknown task {task}")
    s = wire_schema(task)
    client, model = _client(cfg, http_client, api_key)
    if cfg.ai.provider == "anthropic":
        r = client.messages.create(
            model=model,
            max_tokens=cfg.ai.max_output_tokens,
            messages=[{"role": "user", "content": user_prompt}],
            output_config={"format": {"type": "json_schema", "schema": s}},
        )
        if r.stop_reason != "end_turn":
            raise AIError(f"reply ended with stop_reason={r.stop_reason}")
        text = "".join(b.text for b in r.content if b.type == "text")
    else:
        r = client.chat.completions.create(
            model=model,
            max_completion_tokens=cfg.ai.max_output_tokens,
            messages=[{"role": "user", "content": user_prompt}],
            response_format={"type": "json_schema", "json_schema": {"name": task, "schema": s, "strict": True}},
        )
        choice = r.choices[0]
        if choice.finish_reason != "stop":
            raise AIError(f"reply ended with finish_reason={choice.finish_reason}")
        text = choice.message.content or ""
    return validate(task, text)


def validate(task: str, text: str, room_ids: list[str] | None = None) -> dict:
    """Schema check, then the checks a schema can't express (known rooms, real times in order)."""
    try:
        data = json.loads(text)
        jsonschema.validate(data, schema(task))
    except (json.JSONDecodeError, jsonschema.ValidationError) as e:
        raise AIError(f"{task} reply broke its schema: {e}") from e
    if room_ids is not None:
        listed = [r for ev in data.get("events", []) for r in ev["room_ids"]] + [
            r["room_id"] for r in data.get("rooms", [])
        ]
        listed += data.get("identification_night", {}).get("room_ids", [])
        unknown = sorted(set(listed) - set(room_ids))
        if unknown:
            raise AIError(f"{task} reply names unknown rooms: {unknown}")
    for ev in data.get("events", []):
        try:
            start, end = dt.datetime.fromisoformat(ev["start"]), dt.datetime.fromisoformat(ev["end"])
        except ValueError as e:
            raise AIError(f"event time is not ISO 8601: {e}") from e
        if start.tzinfo is None or end.tzinfo is None or end <= start:
            raise AIError(f"event times need UTC offsets and end after start: {ev['start']} .. {ev['end']}")
    return data


def exclusion_mask(times: list[dt.datetime], room_ids: list[str], events: list[dict]):
    """(rooms × hours) mask: False where an event says those room-hours should not train the model."""
    import numpy as np

    keep = np.ones((len(room_ids), len(times)), bool)
    for ev in events:
        if not ev["exclude_from_training"]:
            continue
        start, end = dt.datetime.fromisoformat(ev["start"]), dt.datetime.fromisoformat(ev["end"])
        hit = np.array([start <= t < end for t in times])
        # Empty room_ids means the whole house; rooms outside this group (another manifold) are skipped.
        rows = [room_ids.index(r) for r in ev["room_ids"] if r in room_ids] if ev["room_ids"] else range(len(room_ids))
        for r in rows:
            keep[r, hit] = False
    return keep
