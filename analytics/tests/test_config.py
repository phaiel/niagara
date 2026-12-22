"""Config is the single home for tunables: it validates, and the package source holds no bare numbers."""
import ast, pathlib, sys, unittest
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from niagara_analytics import config

PACKAGE = pathlib.Path(__file__).resolve().parents[1] / "niagara_analytics"
# Numbers that are mathematics rather than tuning: identities, halves in ½·log det and symmetrisation.
ALLOWED = {0, 1, 2, 0.5, -1}


class ConfigTests(unittest.TestCase):
    def test_default_config_loads(self):
        cfg = config.load()
        self.assertIn(cfg.ai.provider, cfg.ai.providers)

    def test_invalid_values_are_refused(self):
        for section, bad in (("training", {"interval_level": 1.5}), ("noise", {"meter_fraction": 0}),
                             ("inference", {"optimizer": "adam"}), ("physics", {"manifold_emitter_type": {"radman": "unknown"}}),
                             ("training", {"unexpected_key": 1})):
            with self.subTest(section=section, bad=bad), self.assertRaises(ValueError):
                config.load(**{section: bad})

    def test_no_bare_numbers_in_package(self):
        offenders = []
        for path in PACKAGE.glob("*.py"):
            tree = ast.parse(path.read_text())
            named = {id(n.value) for n in ast.walk(tree) if isinstance(n, ast.Assign) and all(isinstance(t, ast.Name) and t.id.isupper() for t in n.targets)}
            for node in ast.walk(tree):
                if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
                    if node.value not in ALLOWED and id(node) not in named:
                        offenders.append(f"{path.name}:{node.lineno} {node.value}")
        self.assertEqual(offenders, [], "move these into config/learning.toml or a named constant")


if __name__ == "__main__":
    unittest.main()
