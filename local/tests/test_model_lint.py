import pathlib
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]


class ModelLint(unittest.TestCase):
    def test_shipped_model_and_snapshots(self):
        result = subprocess.run(
            [sys.executable, str(ROOT / "scripts/lint_model.py")],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr or result.stdout)
