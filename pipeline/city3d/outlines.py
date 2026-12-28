"""Outlines and heights of the official buildings, for the shade on paths.

Output build/official-buildings.json    [{"r": rings, "h": height}], metres in the local frame

build_city_data.py takes the buildings from it that the atlas does not have.
"""

import json

from buildings import CANOPY, load_buildings, project
from common import REPO
from shapely import get_parts

SMALLEST = 20  # square metres; garages and sheds hardly shade a path


def height(part):
    """Between eaves and ridge, above the lowest point of the walls."""
    tops = [z for rings in part.roofs for z in rings[0][:, 2]]
    return min(tops) + 0.55 * (max(tops) - min(tops)) - part.bottom


def main():
    outlines = []
    for part in project(load_buildings()):
        # Bridge decks are canopies here, and people walk on them.
        if part.facade == CANOPY or not part.roofs:
            continue
        for polygon in get_parts(part.footprint.simplify(0.25)):
            if polygon.geom_type == "Polygon" and polygon.area >= SMALLEST:
                rings = [polygon.exterior, *polygon.interiors]
                outlines.append(
                    {
                        "r": [[[round(x, 2), round(y, 2)] for x, y in ring.coords] for ring in rings],
                        "h": round(height(part), 1),
                    }
                )
    file = REPO / "build/official-buildings.json"
    file.parent.mkdir(exist_ok=True)
    file.write_text(json.dumps(outlines, separators=(",", ":")), encoding="utf-8")
    print(f"{len(outlines)} outlines, {file.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
