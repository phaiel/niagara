import unittest, sys, pathlib, json

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import api, mutations

MODEL = json.loads((pathlib.Path(__file__).resolve().parents[1] / "config/system.json").read_text())


class Mutations(unittest.TestCase):
    def test_create(self):
        r = mutations.candidate(MODEL, "rooms", None, {"id": "test", "name": "Test"}, "POST")
        self.assertEqual(r["floor"], None)
        self.assertEqual(mutations.preview("rooms", r)["resource"]["name"], "Test")
        self.assertFalse(any(x["id"] == "test" for x in MODEL["rooms"]))

    def test_patch(self):
        r = mutations.candidate(MODEL, "rooms", "room_living", {"name": "New name"}, "PATCH")
        self.assertEqual(r["name"], "New name")
        self.assertEqual(r["floor"], next(x["floor"] for x in MODEL["rooms"] if x["id"] == "room_living"))

    def test_references_and_identity(self):
        for coll, id, body, method in [
            ("zones", None, {"id": "bad", "name": "Bad", "room_id": "missing"}, "POST"),
            ("signals", "boiler.active", {"data_type": "number"}, "PATCH"),
            ("assets", "boiler", {"metadata": {"token": "secret"}}, "PATCH"),
            ("rooms", "room_living", {"id": "different"}, "PATCH"),
        ]:
            with self.assertRaises(api.APIError):
                mutations.candidate(MODEL, coll, id, body, method)
