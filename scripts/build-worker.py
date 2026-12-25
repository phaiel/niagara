from pathlib import Path
import json, shutil

root = Path(__file__).parent.parent
dist = root / "dist"
server = dist / "server"
server.mkdir(exist_ok=True)
assets = {}
for filename, ctype in [
    ("index.html", "text/html; charset=utf-8"),
    ("style.css", "text/css; charset=utf-8"),
    ("theme.css", "text/css; charset=utf-8"),
    ("icon.svg", "image/svg+xml"),
    ("app.js", "application/javascript; charset=utf-8"),
    ("system.json", "application/json; charset=utf-8"),
    ("openapi.json", "application/json; charset=utf-8"),
    ("openapi.yaml", "application/yaml; charset=utf-8"),
]:
    assets["/" + filename] = {"body": (dist / filename).read_text(), "type": ctype}
for f in (
    sorted((dist / "analytics").glob("*.json"))
    + sorted((dist / "vendor").glob("*"))
    + sorted((dist / "views").glob("*"))
    + sorted((dist / "lib").glob("*"))
):
    assets["/" + f.relative_to(dist).as_posix()] = {
        "body": f.read_text(),
        "type": "application/json; charset=utf-8"
        if f.suffix == ".json"
        else "application/javascript; charset=utf-8"
        if f.suffix == ".js"
        else "text/css; charset=utf-8"
        if f.suffix == ".css"
        else "text/plain; charset=utf-8",
    }
assets["/api-contract.json"] = {
    "body": (root / "local/config/api-contract.json").read_text(),
    "type": "application/json; charset=utf-8",
}
(server / "index.js").write_text(
    "const ASSETS="
    + json.dumps(assets, ensure_ascii=False)
    + ";\n"
    + (root / "worker/resources.js").read_text()
    + "\n"
    + (root / "worker/index.js").read_text()
    + "\n"
    + (root / "worker/api.js").read_text()
    + "\n"
    + (root / "worker/rules.js").read_text()
    + "\n"
    + (root / "worker/mutations.js").read_text()
)
(dist / ".openai").mkdir(exist_ok=True)
shutil.copyfile(root / ".openai/hosting.json", dist / ".openai/hosting.json")
shutil.copytree(root / "drizzle", dist / "drizzle", dirs_exist_ok=True)
