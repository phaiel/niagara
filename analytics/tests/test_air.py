"""The 3D air model: an open doorway against published measurements, and the stored field against the house."""

import json, pathlib, sys, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import numpy as np
from niagara_analytics import air as A, config, geometry as G, rooms_plan as RP, snapshot as S


def two_rooms(plan, width=6, head=7, loss=40.0):
    """Two 10 ft square rooms, 8 ft high, joined by one doorway; the first is heated and the second loses heat."""
    nz, nd, nx, cell = 8, 20, 40, 0.5
    room = np.zeros((nz, nd, nx), int)
    room[:, :, 20:] = 1
    room = np.pad(room, ((0, 0), (1, 1), (1, 1)), constant_values=-1)
    same = lambda axis: (room >= 0) & (np.roll(room, -1, axis) == room)
    up, back, right = same(0), same(1), same(2)
    up[-1] = False
    right[:head, 8 : 8 + width, 20] = True
    out = np.zeros(room.shape)
    out[:, :, 40] = loss / (nz * nd) * (room[:, :, 40] >= 0)
    still = lambda: np.zeros(room.shape)
    radiator = [(k, d, 1) for k in range(2) for d in range(8, 14)]
    return A.Space(
        room,
        right,
        back,
        up,
        still(),
        still(),
        still(),
        out,
        {0: [(1.0, radiator)]},
        {},
        ["a", "b"],
        cell,
        1.0,
        np.arange(nz) + 0.5,
        0.0,
        0.0,
    )


class DoorwayTests(unittest.TestCase):
    def test_an_open_doorway_moves_air_as_measured(self):
        """Published doorways: the volume exchanged is (W/3) √(g H³ ΔT/T) times a coefficient of 0.22 to 0.67, and it
        goes out at the top and back at the bottom in equal parts."""
        plan = RP.load()
        s = plan.air.model_copy(update=dict(run_seconds=240, average_seconds=120))
        space = two_rooms(plan)
        f = A.solve(space, s, 0.0, 68.0, True, 0.0)
        flow = f["v"][2][:, :, 20] * 0.5 * 1.0
        means = [f["t"][space.room == r].mean() for r in (0, 1)]
        ideal = 3.0 / 3 * np.sqrt(s.gravity * 7**3 * (means[0] - means[1]) / s.absolute_f)
        self.assertTrue(0.22 < flow[flow > 0].sum() / ideal < 0.67, flow[flow > 0].sum() / ideal)
        self.assertAlmostEqual(flow.sum(), 0.0, places=3)
        self.assertGreater(flow[5].sum(), 0)
        self.assertLess(flow[0].sum(), 0)
        self.assertGreater(f["t"][7][space.room[7] == 0].mean(), f["t"][0][space.room[0] == 0].mean())


class StoredFieldTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.hm, cls.plan, cfg = G.load(), RP.load(), config.load()
        cls.system = json.loads(config.resolve(cfg, cfg.house.system_json).read_text())
        cls.house = S.house_snapshot(cls.hm)
        cls.envelope = S.envelope_snapshot(cls.hm)
        cls.phase = cls.house["installed"]
        cls.units = A.emitters(cls.system, cls.house, cls.phase, cls.plan, 68.0)
        cls.space = A.build(cls.house, cls.envelope, cls.plan, cls.units, cls.phase, cls.envelope["base"])

    def test_it_belongs_to_the_house_as_it_is(self):
        """load() refuses a field whose rooms or radiators have changed: run `python -m niagara_analytics air`."""
        self.assertEqual(set(A.load(self.space, self.phase)), set(A.STATES))

    def test_radiators_share_a_room_by_what_they_put_out(self):
        """150 °F water: the baseboard, the Regent and the dining radiator, by hand from their ratings.
        The baseboard is rated in 65 °F air (I=B=R)."""
        out = [480 / 1.15 * 10 * (82 / 115) ** 1.24, 1355 * 3.412 * (82 / 90) ** 1.35, 64 * 150 * (82 / 100) ** 1.3]
        got = [u["output"] for u in self.units["living"]]
        for a, b in zip(got, out):
            self.assertAlmostEqual(a / b, 1, delta=0.01)
        weights = [w for w, _ in self.space.radiators[self.space.ids.index("living")]]
        self.assertAlmostEqual(sum(weights), 1)
        self.assertAlmostEqual(weights[0], got[0] / sum(got))

    def test_no_floor_is_heated_inside_a_wall(self):
        s = self.space
        for z, d, x in (c for cells in s.floors.values() for c in cells):
            self.assertTrue(
                s.open_d[z, d, x] or s.open_d[z, d - 1, x] or s.open_x[z, d, x] or s.open_x[z, d, x - 1], (d, x)
            )

    def test_every_radiator_has_its_real_height(self):
        for a in self.system["assets"]:
            for u in ((a.get("meta") or {}).get("plan") or {}).get("units", []) if a["kind"] == "emitter" else []:
                self.assertTrue(u["length_ft"] and u["height_ft"] and u["depth_ft"], a["id"])
                if (u.get("rating") or {}).get("height_in"):
                    self.assertAlmostEqual(u["height_ft"], u["rating"]["height_in"] / 12, delta=0.01)

    def test_the_map_takes_only_differences_inside_rooms(self):
        grid = self.house["phases"][self.phase]["heat_grid"]
        for state in A.STATES:
            for f, level in enumerate(sorted(grid["levels"])):
                room = self.space.room[f * self.plan.air.layers].ravel()
                apart = np.array(grid["air"][state][level])
                for r in np.unique(room[room >= 0]):
                    self.assertAlmostEqual(apart[room == r].mean(), 0, delta=0.6)
        self.assertNotIn("air", self.house["phases"]["renovated"]["heat_grid"])


if __name__ == "__main__":
    unittest.main()
