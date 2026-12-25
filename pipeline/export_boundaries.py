#!/usr/bin/env python3
"""Step 5: outlines of Stuttgart and Baden-Württemberg for the map.

  python pipeline/export_boundaries.py --atlas Fussgaengeratlas_Stuttgart.gpkg --vg25 DE_VG25.gpkg

atlas  its layer with the municipality (from the VG25 as well)
vg25   Verwaltungsgebiete 1:25 000 of the BKG
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sqlite3

from build_city_data import geometry, rows, to_wgs84
from shapely.ops import unary_union

ROOT = pathlib.Path(__file__).resolve().parents[1]


def write_outline(path, parts, digits, properties):
    def ring(line):
        return [[round(value, digits) for value in to_wgs84.transform(x, y)] for x, y, *_ in line.coords]

    polygons = [[ring(line) for line in (part.exterior, *part.interiors)] for part in parts]
    feature = {
        "type": "Feature",
        "properties": properties,
        "geometry": {"type": "MultiPolygon", "coordinates": polygons},
    }
    path.write_text(json.dumps(feature, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def read_state(source):
    """Land and lake parts of the state, about 80 m detail, without exclaves too small to see."""
    query = "SELECT geom FROM vg25_lan WHERE GEN LIKE 'Baden-W%'"
    parts = [geometry(blob) for (blob,) in sqlite3.connect(source).execute(query)]
    state = unary_union(parts).buffer(1).buffer(-1).simplify(80)
    return [part for part in getattr(state, "geoms", [state]) if part.area > 80_000]


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--atlas", type=pathlib.Path, required=True)
    parser.add_argument("--vg25", type=pathlib.Path, required=True)
    parser.add_argument("--output", type=pathlib.Path, default=ROOT / "data/city")
    args = parser.parse_args()

    atlas = sqlite3.connect(f"file:{args.atlas.resolve().as_posix()}?mode=ro", uri=True)
    atlas.row_factory = sqlite3.Row
    _, city = next(rows(atlas, "Stuttgart_Municipality"))
    write_outline(
        args.output / "stuttgart-boundary.json", geometry(city["geom"]).geoms, 7, {"name": "Stuttgart"}
    )
    source = "© BKG (2026) VG25, CC BY 4.0, simplified"
    write_outline(
        args.output / "bw-boundary.json",
        read_state(args.vg25),
        5,
        {"name": "Baden-Württemberg", "source": source},
    )


if __name__ == "__main__":
    main()
