"""The Python shadow port must reproduce the browser core on a real city tile (shade_fixture.json)."""

import base64
import json
import pathlib
import unittest
import zlib

import numpy as np
import shapely
from shadows import Crowns, Footprints, ShadeTiles, corridor_tiles, edge_shades, sun_position
from test_engine import row

from engine import SHADE_PATH, Engine

FIXTURE = json.loads(pathlib.Path(__file__).with_name("shade_fixture.json").read_text(encoding="utf-8"))


class BrowserParity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        lines = FIXTURE["lines"]
        cls.coords = np.array([p for line in lines for p in line["c"]], dtype=float)
        cls.offsets = np.cumsum([0] + [len(line["c"]) for line in lines])
        cls.covered = np.array([line["covered"] for line in lines])
        cls.footprints = Footprints(FIXTURE["buildings"])
        cls.crowns = Crowns({FIXTURE["tile"]: zlib.decompress(base64.b64decode(FIXTURE["crowns"]), -15)})

    def test_sun_position_is_identical(self):
        for case in FIXTURE["cases"]:
            altitude, azimuth = sun_position(case["epochMs"], 48.777, 9.18)
            self.assertAlmostEqual(altitude, case["sun"]["altitude"], places=9)
            self.assertAlmostEqual(azimuth, case["sun"]["azimuth"], places=9)

    def test_edge_shades_match_browser(self):
        for case in FIXTURE["cases"]:
            altitude, azimuth = case["sun"]["altitude"], case["sun"]["azimuth"]
            actual = edge_shades(
                self.coords,
                self.offsets,
                range(len(FIXTURE["lines"])),
                self.covered,
                self.footprints,
                self.crowns,
                altitude,
                azimuth,
                case["leafOn"],
            )
            expected = np.array(case["shades"])
            difference = np.abs(actual - expected)
            # Only boundary samples (measure zero) may differ: tiny on average, no edge visibly off.
            self.assertLess(difference.mean(), 1e-3, case["iso"])
            self.assertLess(difference.max(), 0.05, case["iso"])

    def test_corridor_matches_route_tile_rule(self):
        available = {f"{x}_{y}" for x in range(-3, 4) for y in range(-3, 4)}
        keys = corridor_tiles([100, 100], [1900, 100], 1000, available)
        self.assertEqual(sorted(keys), sorted(f"{x}_{y}" for x in range(-2, 4) for y in range(-2, 3)))

    def test_engine_shades_the_corridor_only(self):
        store = ShadeTiles(SHADE_PATH)
        start, end = (9.1800, 48.7784), (9.1735, 48.7745)
        lines = [[start, end], [(9.1810, 48.7790), (9.1790, 48.7770)], [(9.1000, 48.7200), (9.1010, 48.7210)]]
        rows = [(*row(i, 2 * i, 2 * i + 1, 100), shapely.LineString(c).wkb) for i, c in enumerate(lines)]
        engine = Engine(rows, shade_store=store)
        noon = 1784109600000  # 15 July 2026, 12:00 in Stuttgart
        shares, (altitude, azimuth) = engine.shades(start, end, noon, True)

        footprints = Footprints.combine([store.tile(key) for key in store.available])
        whole_city = edge_shades(
            engine.coords,
            engine.offsets,
            range(3),
            engine.covered,
            footprints,
            store.crowns,
            altitude,
            azimuth,
        )
        self.assertGreater(altitude, 30)
        self.assertGreater(shares[:2].min(), 0)
        np.testing.assert_array_equal(shares[:2], whole_city[:2])
        self.assertEqual(shares[2], 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
