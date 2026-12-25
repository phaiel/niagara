"""Every check, in one command. A change is done when this passes.

python scripts/check.py            everything
python scripts/check.py --fast     without the analytics suite (about a minute)

Set NIAGARA_TEST_PG to include the TimescaleDB tests; without it they are reported as skipped.
New test files are found by name, so nothing is registered here.
"""

import os
import pathlib
import subprocess
import sys
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
PY = sys.executable
# Formatted files stay formatted. Older dense files join this list when they are next reworked, in their own commit.
FORMATTED_WEB = [
    "dist/theme.css",
    "dist/style.css",
    "dist/views/*.css",
    "dist/lib/display.js",
    "dist/lib/snapshots.js",
    "dist/lib/heatflow.js",
    "dist/lib/roomheat.js",
    "dist/views/layers.js",
    "worker/rules.js",
    "worker/mutations.js",
    "scripts/lint-*.mjs",
    "scripts/sqlite.mjs",
    "scripts/test-display.mjs",
    "scripts/test-heatflow.mjs",
    "scripts/test-markup.mjs",
    "scripts/test-snapshots.mjs",
    "scripts/test-storage.mjs",
    "scripts/test-ui-plan.mjs",
]
FORMATTED_PY = [
    "local/contract.py",
    "local/model_rules.py",
    "scripts/check.py",
    "scripts/lint_model.py",
    "scripts/sync.py",
]


def steps(fast):
    fixtures = str(pathlib.Path(tempfile.gettempdir()) / "niagara-fixtures.json")
    yield "generated files", [PY, "scripts/sync.py", "--check"], {}
    yield "model", [PY, "scripts/lint_model.py"], {}
    yield "python lint", ["ruff", "check", "local", "scripts", "analytics"], {}
    yield "python format", ["ruff", "format", "--check", *FORMATTED_PY], {}
    yield "web format", ["npx", "--no-install", "prettier", "--check", *FORMATTED_WEB], {}
    for lint in sorted(ROOT.glob("scripts/lint-*.mjs")):
        yield lint.stem, ["node", str(lint)], {}
    yield "worker build", [PY, "scripts/build-worker.py"], {}
    for test in sorted(ROOT.glob("scripts/test-*.mjs")):
        extra = {"CONTRACT_FIXTURES": fixtures} if test.stem == "test-worker" else {}
        yield test.stem, ["node", str(test)], extra
    yield "openapi", [PY, "scripts/validate-openapi.py", fixtures], {}
    yield "api responses", [PY, "scripts/validate-responses.py"], {}
    yield "local tests", [PY, "-m", "unittest", "discover", "-s", "local/tests"], {}
    if not fast:
        yield "analytics tests", [PY, "-m", "pytest", "-q", "analytics/tests"], {}


def main(fast):
    failed = []
    for name, command, extra in steps(fast):
        start = time.monotonic()
        run = subprocess.run(command, cwd=ROOT, env=os.environ | extra, capture_output=True, text=True)
        output = (run.stdout + run.stderr).strip()
        note = "  (some skipped)" if "skipped" in output[-200:] else ""
        print(
            f"{'ok  ' if run.returncode == 0 else 'FAIL'} {name:20} {time.monotonic() - start:5.1f}s{note}", flush=True
        )
        if run.returncode:
            failed.append(name)
            print("     " + output.replace("\n", "\n     "))
    sys.exit("Failed: " + ", ".join(failed) if failed else 0)


if __name__ == "__main__":
    main("--fast" in sys.argv[1:])
