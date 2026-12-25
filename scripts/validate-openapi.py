"""Repeatable checks for generated OpenAPI, YAML/JSON parity and contract integrity."""

import json, pathlib, sys, re
import yaml
from jsonschema import Draft7Validator

root = pathlib.Path(__file__).resolve().parents[1]
text = (root / "dist/openapi.yaml").read_text()
assert not any(isinstance(t, (yaml.tokens.AliasToken, yaml.tokens.AnchorToken)) for t in yaml.scan(text)), (
    "YAML aliases or anchors"
)
spec = yaml.safe_load(text)
assert spec == json.loads((root / "dist/openapi.json").read_text()), "YAML/JSON mismatch"
assert spec["openapi"] == "3.0.3" and spec["info"]["version"]
ids = set()


def walk(x):
    if isinstance(x, dict):
        if "$ref" in x:
            v = spec
            for k in x["$ref"][2:].split("/"):
                v = v[k]
        if "enum" in x:
            vals = x["enum"]
            assert (
                isinstance(vals, list) and vals and len({json.dumps(v, sort_keys=True) for v in vals}) == len(vals)
            ), x
            assert None not in vals, x
        if "required" in x and isinstance(x["required"], list):
            assert len(set(x["required"])) == len(x["required"]), x
        for v in x.values():
            walk(v)
    elif isinstance(x, list):
        for v in x:
            walk(v)


walk(spec)
for path, ops in spec["paths"].items():
    for method, op in ops.items():
        assert op["operationId"] not in ids, op["operationId"]
        ids.add(op["operationId"])
        params = op.get("parameters", [])
        keys = [(p["in"], p["name"]) for p in params]
        assert len(keys) == len(set(keys)), (path, keys)
        assert set(re.findall(r"\{([^}]+)\}", path)) == {
            p["name"] for p in params if p["in"] == "path" and p["required"]
        }
        for p in params:
            assert p["description"] and "schema" in p
        for resp in op["responses"].values():
            assert resp["description"]
            for h in resp.get("headers", {}).values():
                assert "schema" in h and h["description"]
        assert method != "delete"


def translate(x):
    if isinstance(x, dict):
        r = {k: translate(v) for k, v in x.items() if k != "nullable"}
        if x.get("nullable") and "type" in r:
            r["type"] = [r["type"], "null"]
        return r
    if isinstance(x, list):
        return list(map(translate, x))
    return x


for name, s in spec["components"]["schemas"].items():
    Draft7Validator.check_schema(translate(s))
try:
    from openapi_spec_validator import validate
except ImportError:
    print("OpenAPI external validator unavailable; structural checks and JSON Schema validation passed.")
else:
    validate(spec)
    print("Independent OpenAPI validator passed.")
print(
    f"PASS: {len(spec['paths'])} paths, {len(ids)} unique operations; no null enum, YAML anchors, duplicate parameters, or broken refs."
)

if len(sys.argv) > 1:
    from jsonschema import RefResolver

    fixtures = json.loads(pathlib.Path(sys.argv[1]).read_text())
    converted = translate(spec)
    for f in fixtures:
        schema = converted["paths"][f["path"]][f["method"]]["responses"][str(f["status"])]["content"][
            "application/json"
        ]["schema"]
        validator = Draft7Validator(schema, resolver=RefResolver.from_schema(converted))
        errors = list(validator.iter_errors(f["body"]))
        assert not errors, (f["path"], [(list(e.path), e.message) for e in errors[:5]])
    print(f"PASS: {len(fixtures)} actual SQLite API response bodies match declared schemas.")
