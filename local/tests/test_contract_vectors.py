"""Shared contract vectors: the Worker suite (scripts/test-contract.mjs) loads the same file."""

import contextlib, copy, datetime as dt, json, pathlib, sys, unittest, urllib.parse

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
import api, model_rules, mutations, resource_api

ROOT = pathlib.Path(__file__).resolve().parents[2]
VECTORS = json.loads((ROOT / "tests/contract-vectors.json").read_text())
SEED = json.loads((ROOT / "local/config/system.json").read_text())
ANCHOR = api.parse_time(VECTORS["anchor"])


def norm(v):
    if isinstance(v, dt.datetime):
        return api.iso(v)
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def call(collection, query, model=None):
    model = model or SEED

    @contextlib.contextmanager
    def connection():
        yield None

    try:
        body, status, headers = api.route("/api/" + collection, query, connection, lambda c: copy.deepcopy(model))
        return body, status, headers
    except api.APIError as e:
        return {"code": e.code}, e.status, {}


def mutate(case):
    m = copy.deepcopy(SEED)
    try:
        record = mutations.candidate(m, case["collection"], case.get("id"), case["body"], case["method"])
        return {"ok": True, "resource": mutations.preview(case["collection"], record)["resource"]}
    except api.APIError as e:
        return {"ok": False, "status": e.status, "code": e.code}


def cycle_rows(case):
    p = case["profile"]
    rows = []
    for at, state, count in case["rows"]:
        time = api.parse_time(at)
        s = state if isinstance(state, dict) else {"value": state, "quality": "good"}
        rows.append({"time": time, "signal_id": p["state_signal"], "value_bool": s["value"], "quality": s["quality"]})
        if p.get("counter_signal") and count is not None:
            rows.append(
                {"time": time, "signal_id": p["counter_signal"], "value_number": float(count), "quality": "good"}
            )
    return rows


class ContractVectors(unittest.TestCase):
    def test_pagination(self):
        for case in VECTORS["pagination"]:
            with self.subTest(case["name"]):
                e = case["expect"]
                query = case["query"]
                if "cursor_from" in case:
                    _, _, h = call(case["collection"], case["cursor_from"])
                    query += "&after_cursor=" + h["X-After-Cursor"]
                if case.get("walk"):
                    pages, cursor = [], None
                    while True:
                        body, status, h = call(
                            case["collection"], query + (("&after_cursor=" + cursor) if cursor else "")
                        )
                        self.assertEqual(status, 200)
                        pages.append([r["id"] for r in body])
                        cursor = h["X-After-Cursor"]
                        if not cursor:
                            break
                    flat = [i for p in pages for i in p]
                    self.assertEqual(len(flat), len(set(flat)), "no repeats across pages")
                    if "pages" in e:
                        self.assertEqual(pages, e["pages"])
                    if "total" in e:
                        self.assertEqual(len(flat), e["total"])
                    if e.get("descending"):
                        self.assertEqual(flat, sorted(flat, reverse=True))
                    continue
                body, status, h = call(case["collection"], query)
                self.assertEqual(status, e["status"])
                if "code" in e:
                    self.assertEqual(body["code"], e["code"])
                if "ids" in e:
                    self.assertEqual([r["id"] for r in body], e["ids"])
                if "count" in e:
                    self.assertEqual(len(body), e["count"])
                if "has_more" in e:
                    self.assertEqual(bool(h["X-After-Cursor"]), e["has_more"])
                if "per_page" in e:
                    self.assertEqual(h["X-Per-Page"], e["per_page"])

    def test_ranges(self):
        for case in VECTORS["ranges"]:
            with self.subTest(case["name"]):
                q = {k: v[0] for k, v in urllib.parse.parse_qs(case["query"], keep_blank_values=True).items()}
                try:
                    got = [[f, op, norm(v)] for f, op, v in api.ranges(case["collection"], q, ANCHOR)]
                    self.assertNotIn("error", case, "expected an error")
                    self.assertEqual(got, case["expect"])
                except api.APIError as err:
                    self.assertEqual(err.code, case.get("error"), str(err))

    def test_range_results(self):
        for case in VECTORS["range_results"]:
            with self.subTest(case["name"]):
                body, status, _ = call(case["collection"], case["query"])
                self.assertEqual(status, case["expect"]["status"])
                self.assertEqual([r["id"] for r in body], case["expect"]["ids"])

    def test_mutations_and_integrity(self):
        for case in VECTORS["mutations"] + VECTORS["integrity"]:
            with self.subTest(case["name"]):
                got, e = mutate(case), case["expect"]
                self.assertEqual(got["ok"], e["ok"], got)
                if e["ok"]:
                    for k, v in e["resource"].items():
                        self.assertEqual(got["resource"].get(k), v, k)
                else:
                    self.assertEqual((got["status"], got["code"]), (e["status"], e["code"]))

    def test_cycles(self):
        for case in VECTORS["cycles"]:
            with self.subTest(case["name"]):
                result = resource_api.interval_query(cycle_rows(case), case["profile"])
                cycles = [{k: norm(v) for k, v in c.items()} for c in result["cycles"]]
                summary = {k: norm(v) for k, v in result["summary"].items()}
                self.assertEqual(cycles, case["expect"]["cycles"])
                self.assertEqual(summary, case["expect"]["summary"])

    def test_equality(self):
        for case in VECTORS["equality"]:
            with self.subTest(case["name"]):
                self.assertEqual(model_rules.same_json(case["a"], case["b"]), case["same"])

    def test_model_problems(self):
        for case in VECTORS["model_problems"]:
            with self.subTest(case["name"]):
                model = copy.deepcopy(SEED)
                if "record" in case:
                    model[case["collection"]].append(case["record"])
                self.assertEqual(model_rules.model_problems(model), case["problems"])


if __name__ == "__main__":
    unittest.main()
