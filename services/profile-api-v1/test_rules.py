import unittest

from sonnenpfad_profile_rules import directed_costs, relaxation_tiers


class RulesTests(unittest.TestCase):
    def edge(self, **changes):
        return dict(
            l=100,
            dir=0,
            sf=0,
            s=0,
            dz=0,
            surface=1,
            way=1,
            wheelchair=1,
            steps=False,
            escalator=False,
            **changes,
        )

    def test_stairs_and_relaxation(self):
        edge = self.edge()
        edge["steps"] = True
        options = dict(mobilityProfile="wheelchair")
        self.assertEqual(directed_costs(edge, options)["cost"], -1)
        tiers = relaxation_tiers(options)
        self.assertEqual(
            tiers[-1]["relaxed_criteria"], ["maxSlope", "poorSurface", "wheelchairNo", "escalators", "steps"]
        )
        self.assertGreater(directed_costs(edge, tiers[-1]["options"])["cost"], 0)

    def test_unknown_remains_routable(self):
        edge = self.edge()
        edge.update(sf=None, surface=0, wheelchair=0)
        self.assertGreater(directed_costs(edge, dict(mobilityProfile="wheelchair"))["cost"], 100)

    def test_directions_remain_blocked(self):
        edge = self.edge()
        edge["dir"] = 1
        for tier in relaxation_tiers(dict(mobilityProfile="wheelchair")):
            self.assertEqual(directed_costs(edge, tier["options"])["reverse_cost"], -1)

    def test_gradient(self):
        edge = self.edge()
        edge["sf"] = 7
        self.assertEqual(directed_costs(edge, dict(mobilityProfile="wheelchair"))["cost"], -1)
        self.assertGreater(directed_costs(edge, dict(mobilityProfile="powerWheelchair"))["cost"], 0)

    def test_sun_requires_real_fraction(self):
        for shade in (None, float("nan"), -1, 2):
            with self.assertRaises(ValueError):
                directed_costs(self.edge(), dict(preference="shade"), shade)

    def test_partial_cost_scales(self):
        full = directed_costs(self.edge(), dict(mobilityProfile="wheelchair"))
        edge = self.edge()
        edge["l"] = 25
        self.assertAlmostEqual(
            directed_costs(edge, dict(mobilityProfile="wheelchair"))["cost"], full["cost"] / 4
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
