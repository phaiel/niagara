"""One real call per configured provider, only when its key is in the environment (never in CI by default).
It proves the provider accepts the request and schema, not that the model's answer is good: the reply only
has to meet the contract (schema plus room and time checks)."""

import os, pathlib, sys, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from niagara_analytics import ai, config

FIX = pathlib.Path(__file__).parent / "fixtures" / "ai"
ROOMS = ["living", "dining", "bed1", "bed2", "bed3", "other_ci", "warmboard", "bath"]
LIVE = os.getenv("NIAGARA_AI_LIVE") == "1"


@unittest.skipUnless(LIVE, "set NIAGARA_AI_LIVE=1 and a provider key to make real calls")
class LiveProviderTests(unittest.TestCase):
    def test_selected_provider_accepts_both_tasks(self):
        cfg = config.load()
        p = cfg.ai.providers[cfg.ai.provider]
        if not os.getenv(p.api_key_env):
            self.skipTest(f"{p.api_key_env} not set")
        events = ai.call(cfg, "owner_events", (FIX / "owner_events_prompt.txt").read_text())
        ai.validate("owner_events", __import__("json").dumps(events), ROOMS)
        brief = ai.call(cfg, "nightly_brief", (FIX / "nightly_brief_prompt.txt").read_text())
        self.assertIn(brief["identification_night"]["needed"], (True, False))


if __name__ == "__main__":
    unittest.main()
