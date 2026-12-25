"""The AI route: requests are built right for each provider, and only contract-valid replies get through.
The replies under fixtures/ai/*_claude.json were written by Claude from the prompts beside them."""

import json, pathlib, sys, unittest, datetime as dt
import httpx2 as httpx  # both official SDKs are built on httpx2

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from niagara_analytics import ai, config

FIX = pathlib.Path(__file__).parent / "fixtures" / "ai"
ROOMS = ["living", "dining", "bed1", "bed2", "bed3", "other_ci", "warmboard", "bath"]
TEST_MODEL = "test-model"


def cfg_for(provider):
    base = config.load()
    providers = {k: v.model_dump() for k, v in base.ai.providers.items()}
    providers[provider] = {**providers[provider], "model": TEST_MODEL}
    return config.load(ai={"provider": provider, "providers": providers})


def anthropic_reply(text, stop="end_turn"):
    return {
        "id": "msg_test",
        "type": "message",
        "role": "assistant",
        "model": TEST_MODEL,
        "content": [{"type": "text", "text": text}],
        "stop_reason": stop,
        "stop_sequence": None,
        "usage": {"input_tokens": 1, "output_tokens": 1},
    }


def openai_reply(text, finish="stop"):
    return {
        "id": "chat_test",
        "object": "chat.completion",
        "created": 0,
        "model": TEST_MODEL,
        "choices": [{"index": 0, "message": {"role": "assistant", "content": text}, "finish_reason": finish}],
        "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
    }


class Recorder:
    def __init__(self, body):
        self.body, self.requests = body, []

    def __call__(self, request):
        self.requests.append(request)
        return httpx.Response(200, json=self.body)


class RouteTests(unittest.TestCase):
    def run_provider(self, provider, reply_body, task="owner_events"):
        rec = Recorder(reply_body)
        cfg = cfg_for(provider)
        out = ai.call(
            cfg, task, "prompt text", http_client=httpx.Client(transport=httpx.MockTransport(rec)), api_key="k-test"
        )
        return out, rec.requests[0], cfg

    def test_anthropic_request_and_reply(self):
        text = (FIX / "owner_events_claude.json").read_text()
        out, req, cfg = self.run_provider("anthropic", anthropic_reply(text))
        body = json.loads(req.content)
        self.assertEqual(req.url.path, "/v1/messages")
        self.assertEqual(req.headers["authorization"], "Bearer k-test")  # SDK 2.x sends the key as a bearer token
        self.assertIn("anthropic-version", req.headers)
        self.assertEqual(body["model"], TEST_MODEL)
        self.assertEqual(body["max_tokens"], cfg.ai.max_output_tokens)
        self.assertEqual(
            body["output_config"]["format"], {"type": "json_schema", "schema": ai.wire_schema("owner_events")}
        )
        self.assertNotIn("$schema", body["output_config"]["format"]["schema"])
        self.assertEqual(len(out["events"]), 4)

    def test_openai_and_xai_request_and_reply(self):
        text = (FIX / "owner_events_claude.json").read_text()
        for provider in ("openai", "xai"):
            out, req, cfg = self.run_provider(provider, openai_reply(text))
            body = json.loads(req.content)
            self.assertEqual(
                f"{req.url.scheme}://{req.url.host}", cfg.ai.providers[provider].base_url.rsplit("/v1", 1)[0]
            )
            self.assertTrue(req.url.path.endswith("/chat/completions"))
            self.assertEqual(req.headers["authorization"], "Bearer k-test")
            self.assertEqual(
                body["response_format"]["json_schema"],
                {"name": "owner_events", "schema": ai.wire_schema("owner_events"), "strict": True},
            )
            self.assertEqual(body["max_completion_tokens"], cfg.ai.max_output_tokens)
            self.assertEqual(out["events"][1]["room_ids"], ["bed2"])

    def test_cut_off_reply_is_rejected(self):
        with self.assertRaises(ai.AIError):
            self.run_provider("anthropic", anthropic_reply('{"events": [', stop="max_tokens"))
        with self.assertRaises(ai.AIError):
            self.run_provider("openai", openai_reply('{"events": [', finish="length"))

    def test_contract_breaks_are_rejected(self):
        with self.assertRaises(ai.AIError):
            self.run_provider("anthropic", anthropic_reply('{"events": [{"kind": "party"}]}'))
        bad_room = json.loads((FIX / "owner_events_claude.json").read_text())
        bad_room["events"][0]["room_ids"] = ["office"]
        with self.assertRaises(ai.AIError):
            ai.validate("owner_events", json.dumps(bad_room), ROOMS)
        backwards = json.loads((FIX / "owner_events_claude.json").read_text())
        backwards["events"][0]["end"] = backwards["events"][0]["start"]
        with self.assertRaises(ai.AIError):
            ai.validate("owner_events", json.dumps(backwards), ROOMS)

    def test_missing_key_or_model(self):
        import os
        from unittest import mock

        cfg = cfg_for("anthropic")
        with mock.patch.dict(os.environ, {cfg.ai.providers["anthropic"].api_key_env: ""}):
            with self.assertRaises(ai.AIError):
                ai.call(cfg, "owner_events", "p")
        with self.assertRaises(ValueError):
            config.load(ai={"provider": "openai"})  # selected provider with an empty model is a config error


class ClaudeAnswerTests(unittest.TestCase):
    """Claude answered the fixture prompts; the answers must meet the same contract as any provider's."""

    def test_owner_events_answer(self):
        data = ai.validate("owner_events", (FIX / "owner_events_claude.json").read_text(), ROOMS)
        kinds = [e["kind"] for e in data["events"]]
        self.assertEqual(kinds, ["guests", "window_open", "away", "other"])
        self.assertFalse(data["events"][2]["exclude_from_training"])  # absence is a quiet period, not noise

    def test_nightly_brief_answer(self):
        results = json.loads((FIX / "nightly_results.json").read_text())
        data = ai.validate(
            "nightly_brief", (FIX / "nightly_brief_claude.json").read_text(), [r["room_id"] for r in results["rooms"]]
        )
        by_room = {r["room_id"]: r["status"] for r in data["rooms"]}
        for r in results["rooms"]:
            expected = (
                "published"
                if r["published"]
                else (
                    "needs_identification_night"
                    if r["single_zone_hours"] < results["min_single_zone_hours"]
                    else "learning"
                )
            )
            self.assertEqual(by_room[r["room_id"]], expected)
        self.assertEqual(
            data["identification_night"]["room_ids"],
            [results["proposed_identification_night"]["design"].split(" alone")[0]],
        )

    def test_events_become_training_mask(self):
        data = json.loads((FIX / "owner_events_claude.json").read_text())["events"]
        tz = dt.timezone(dt.timedelta(hours=-5))
        hours = [dt.datetime(2026, 12, 19, tzinfo=tz) + dt.timedelta(hours=h) for h in range(4 * 24)]
        keep = ai.exclusion_mask(hours, ROOMS, data)
        party = hours.index(dt.datetime(2026, 12, 19, 19, tzinfo=tz))
        self.assertFalse(keep[ROOMS.index("living"), party])
        self.assertTrue(keep[ROOMS.index("bed1"), party])
        hatch = hours.index(dt.datetime(2026, 12, 20, 13, tzinfo=tz))
        self.assertFalse(keep[:, hatch].any())  # empty room_ids means the whole house
        away = hours.index(dt.datetime(2026, 12, 21, 12, tzinfo=tz))
        self.assertTrue(keep[:, away].all())  # absences stay in training


if __name__ == "__main__":
    unittest.main()
