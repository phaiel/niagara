"""Validate real Worker responses against the generated OpenAPI 3.0 schemas.

Run after build-worker.py:  python scripts/validate-responses.py
"""

import copy, json, pathlib, re, subprocess, sys, tempfile
import jsonschema

ROOT = pathlib.Path(__file__).resolve().parent.parent
SPEC = json.loads((ROOT / "dist/openapi.json").read_text())


def to_json_schema(node):
    """OpenAPI 3.0 `nullable: true` -> JSON Schema type unions; keep everything else."""
    if isinstance(node, list):
        return [to_json_schema(x) for x in node]
    if not isinstance(node, dict):
        return node
    node = {k: to_json_schema(v) for k, v in node.items()}
    if node.pop("nullable", False):
        if "type" in node:
            node["type"] = [node["type"], "null"] if isinstance(node["type"], str) else node["type"] + ["null"]
            if "enum" in node:
                node["enum"] = node["enum"] + [None]
        else:
            node = {"anyOf": [node, {"type": "null"}]}
    return node


DOC = to_json_schema(copy.deepcopy(SPEC))
TEMPLATES = [(re.compile("^" + re.sub(r"\{[^}]+\}", "[^/]+", p) + "$"), p) for p in DOC["paths"]]


def schema_for(method, path, status):
    bare = path.split("?")[0]
    # Prefer literal paths over templated ones (e.g. /sources/viessmann/poll).
    matches = sorted((t for rx, t in TEMPLATES if rx.match(bare)), key=lambda t: t.count("{"))
    if not matches:
        raise LookupError("No OpenAPI path for " + bare)
    op = DOC["paths"][matches[0]].get(method.lower())
    if not op:
        raise LookupError(f"No {method} operation for {matches[0]}")
    response = op["responses"].get(str(status)) or op["responses"].get("default")
    if not response:
        raise LookupError(f"Undocumented status {status} for {method} {matches[0]}")
    return matches[0], response["content"]["application/json"]["schema"]


def main():
    with tempfile.TemporaryDirectory() as tmp:
        out = pathlib.Path(tmp) / "responses.json"
        subprocess.run(["node", "scripts/capture-responses.mjs", str(out)], cwd=ROOT, check=True)
        captured = json.loads(out.read_text())
    failures = 0
    for r in captured:
        try:
            template, schema = schema_for(r["method"], r["path"], r["status"])
            validator = jsonschema.Draft7Validator({**schema, "components": DOC["components"]})
            errors = sorted(validator.iter_errors(r["body"]), key=lambda e: list(e.path))
            if errors:
                failures += 1
                print(f"FAIL {r['method']} {r['path']} ({r['status']}) vs {template}")
                for e in errors[:3]:
                    print("   ", "/".join(map(str, e.path)) or "<root>", "-", e.message[:160])
        except LookupError as e:
            failures += 1
            print("FAIL", r["method"], r["path"], "-", e)
    if failures:
        print(f"{failures} of {len(captured)} responses do not match the OpenAPI contract")
        sys.exit(1)
    print(f"PASS: {len(captured)} API responses validated against OpenAPI schemas")


if __name__ == "__main__":
    main()
