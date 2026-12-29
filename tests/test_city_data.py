"""Rules of pipeline/build_city_data.py that decide what the map says about a path."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "pipeline"))

import build_city_data as city

PATH = {
    "foot_current": None,
    "access_current": None,
    "highway_current": "footway",
    "fclass": "footway",
    "indoor_current": None,
}


def path(line, ends, slope=5):
    return {"line": line, "ends": ends, "slope": slope}


class CityData(unittest.TestCase):
    def test_closed_paths_are_left_out(self):
        self.assertTrue(city.walkable(PATH))
        self.assertTrue(city.walkable(PATH | {"access_current": "private", "foot_current": "yes"}))
        for change in (
            {"foot_current": "no"},
            {"access_current": "private"},
            {"highway_current": "motorway"},
            {"indoor_current": "yes"},
        ):
            self.assertFalse(city.walkable(PATH | change), change)

    def test_uphill_direction(self):
        up = path([[0, 0], [10, 0]], [200, 201])
        down = path([[10, 0], [20, 0]], [201, 200])
        level = path([[0, 0], [0, 10]], [200, 200.005])
        city.fill_heights([up, down, level], {(0, 0): [200], (10, 0): [201]})
        self.assertEqual([1, -1, 0], [p["direction"] for p in (up, down, level)])

    def test_missing_height_comes_from_the_neighbour(self):
        gap = path([[0, 0], [10, 0]], [None, 210])
        lonely = path([[90, 0], [99, 0]], [None, None])
        city.fill_heights([gap, lonely], {(0, 0): [200, 204]})
        self.assertEqual([202, 210], gap["ends"])
        self.assertEqual(1, gap["direction"])
        self.assertEqual(0, lonely["direction"])

    def test_official_buildings_give_heights_and_fill_gaps(self):
        def house(x, height, width=10):
            return {"r": [[[x, 0], [x + width, 0], [x + width, 10], [x, 10], [x, 0]]], "h": height}

        neighbour, same, missing = house(10, 5), house(1, 20), house(50, 7)
        found = city.add_official([house(0, 9), house(80, 9)], [neighbour, same, missing])
        self.assertEqual([house(0, 20), house(80, 9), neighbour, missing], found)

    def test_pieces_between_the_vertices(self):
        bent = path([[0, 0], [30, 0], [30, 0], [30, 10]], [200, 204])
        self.assertEqual([[[0, 0], [30, 0]], [[30, 0], [30, 10]]], list(city.pieces(bent)))

    def test_equipment_of_crossings(self):
        def crossing(sound, vibration, paving):
            return city.crossing_class(
                {
                    "traffic_signals_sound": sound,
                    "traffic_signals_vibration": vibration,
                    "tactile_paving": paving,
                }
            )

        self.assertEqual(3, crossing("yes", "yes", None))
        self.assertEqual(2, crossing("yes", "no", "no"))
        self.assertEqual(1, crossing("no", "no", "no"))
        self.assertEqual(0, crossing("no", None, "no"))

    def test_height_of_kerbs(self):
        heights = [city.centimetres(value) for value in ("0.03 m", "0.12", "3 cm", None, "flush")]
        self.assertEqual([3, 12, 3, None, None], heights)

    def test_words_become_numbers(self):
        self.assertEqual(2, city.code("Limited", "yes", "limited", "no"))
        self.assertEqual(0, city.code(None, "yes", "no"))
        self.assertEqual({"a": "1", "b": "x=y"}, city.tags_of("a=1; b=x=y"))
        self.assertEqual({"a": 1}, city.tags_of('{"a": 1}'))


if __name__ == "__main__":
    unittest.main()
