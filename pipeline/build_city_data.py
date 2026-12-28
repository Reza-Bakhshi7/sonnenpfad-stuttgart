#!/usr/bin/env python3
"""Step 2: cut the atlas into 1 km tiles (data/city) for map, themes, places and shade.

  python pipeline/build_city_data.py Fussgaengeratlas_Stuttgart.gpkg --source-version 2026-12-27 --source-date 2026-09-15

The GeoPackage is only read. Coordinates become metres in a local frame: x east and y north of
ORIGIN. Folders that other scripts fill (routing, planner, boundaries) stay as they are.
"""

from __future__ import annotations

import argparse
import collections
import hashlib
import json
import math
import pathlib
import re
import shutil
import sqlite3
import statistics

from pyproj import Transformer
from shapely import Polygon, STRtree, wkb
from validate_source import LAYER_ALIASES, quoted

ROOT = pathlib.Path(__file__).resolve().parents[1]
ORIGIN = [9.18, 48.777]
SCALE = [111320 * math.cos(math.radians(ORIGIN[1])), 111320]
BOUNDS = [9.038567797048666, 48.69221214216576, 9.316378372618532, 48.86616944479957]
GRID = 1000

# How far beyond the city limits things still matter: long shadows, places next to a path.
BUILDING_MARGIN, TREE_MARGIN, PLACE_MARGIN = 350, 150, 250

# An official building counts as missing if less than this share of it is in the atlas.
MOSTLY_MISSING = 0.2

NOT_WALKABLE = {"motorway", "motorway_link", "trunk", "trunk_link", "construction", "proposed"}
TRUE = {"t", "yes", "true", "1"}

# Order of the values in "themes" of a display tile (src/explore/themes.js)
THEME_COLUMNS = [
    ("slope_pct", 1),
    ("surface_class", None),
    ("shadow_pct", 1),
    ("shadow_pct_winter", 1),
    ("utci_avg", 1),
    ("utci_avg_winter", 1),
    ("noise_db", 1),
    ("wind_exposure_index", 2),
]

# Places: number, layer, and the attributes for the popup (short key: columns, first filled wins).
# The names in these layers are mostly technical or repeated, so they are left out.
PLACES = {
    1: (
        "Signalized_Crossings",
        {
            "ty": ["crossing"],
            "is": ["crossing_island"],
            "li": ["lit"],
            "sf": ["surface"],
        },
    ),
    2: (
        "Elevators",
        {
            "dw": ["tuerweite_cm", "door_width", "width"],
            "cw": ["kabinenbreite_cm"],
            "cl": ["kabinenlaenge_cm"],
            "cf": ["verbindungsfunktion"],
            "ds": ["datenstatus"],
            "dt": ["erfassungsdatum", "start_date"],
            "ac": ["access"],
            "op": ["operator"],
            "lv": ["level"],
            "wc": ["wheelchair"],
            "sp": ["speech_output"],
            "tw": ["tactile_writing"],
        },
    ),
    3: (
        "Ramps",
        {
            "le": ["length_cm"],
            "wi": ["width_cm"],
            "sl": ["slope_pct"],
            "cs": ["cross_slope_pct"],
            "cn": ["connection"],
            "dt": ["capture_date"],
            "ds": ["data_status"],
        },
    ),
    4: (
        "Escalators",
        {
            "di": ["direction"],
            "rv": ["reversible"],
            "du": ["duration_sec"],
            "cn": ["connection"],
            "dt": ["capture_date"],
            "ds": ["data_status"],
        },
    ),
    5: (
        "Stairs",
        {
            "sc": ["step_count"],
            "sh": ["step_height_cm"],
            "hl": ["handrail_left"],
            "hr": ["handrail_right"],
            "hc": ["handrail_center"],
            "bg": ["bicycle_groove"],
            "cn": ["connection"],
            "dt": ["capture_date"],
            "ds": ["data_status"],
        },
    ),
    6: (
        "Barriers_and_Gates",
        {
            "bt": ["barrier"],
            "gt": ["gate_type"],
            "wc": ["wheelchair"],
            "wi": ["width", "maxwidth_physical", "maxwidth"],
            "ac": ["access"],
            "oh": ["opening_hours"],
            "lk": ["locked"],
            "ft": ["foot"],
            "bi": ["bicycle"],
            "op": ["operator"],
        },
    ),
    9: (
        "Benches",
        {
            "wc": ["wheelchair"],
            "ac": ["access"],
            "br": ["backrest"],
            "ar": ["armrest"],
            "se": ["seats"],
            "ma": ["material"],
            "cv": ["covered"],
            "li": ["lit"],
            "sf": ["surface"],
            "oh": ["opening_hours"],
            "op": ["operator"],
        },
    ),
    10: (
        "Shelters",
        {
            "wc": ["wheelchair"],
            "ac": ["access"],
            "ty": ["shelter_type"],
            "be": ["bench"],
            "bi": ["bin"],
            "li": ["lit"],
            "tp": ["tactile_paving"],
            "kb": ["kerb"],
            "pt": ["public_transport"],
            "db": ["departures_board"],
            "op": ["operator"],
            "oh": ["opening_hours"],
            "sf": ["surface"],
            "cv": ["covered"],
        },
    ),
}
KERB = {
    "kb": ["kerb"],
    "tp": ["tactile_paving"],
    "wc": ["wheelchair"],
    "sf": ["surface"],
}
PLACES[7], PLACES[8] = ("Lowered_Curbs", KERB), ("Raised_Curbs", KERB)

to_wgs84 = Transformer.from_crs(25832, 4326, always_xy=True)


def text(value) -> str:
    return str(value or "").strip().lower()


def number(value, default=0.0) -> float:
    try:
        value = float(value)
    except (TypeError, ValueError):
        return default
    return value if math.isfinite(value) else default


def code(value, *names, other=0) -> int:
    """1, 2, 3 … for the known words, 0 for a missing value."""
    value = text(value)
    return names.index(value) + 1 if value in names else other if value else 0


def local(x, y):
    lon, lat = to_wgs84.transform(x, y)
    return [round((lon - ORIGIN[0]) * SCALE[0], 2), round((lat - ORIGIN[1]) * SCALE[1], 2)]


def ring(coords):
    return [local(x, y) for x, y, *_ in coords]


def inside(point, margin=0) -> bool:
    west, south, east, north = BOUNDS
    return (west - ORIGIN[0]) * SCALE[0] - margin <= point[0] <= (east - ORIGIN[0]) * SCALE[0] + margin and (
        south - ORIGIN[1]
    ) * SCALE[1] - margin <= point[1] <= (north - ORIGIN[1]) * SCALE[1] + margin


def geometry(blob):
    """GeoPackage geometry: WKB behind a header whose length depends on the envelope."""
    envelope = (blob[3] >> 1) & 7
    return wkb.loads(blob[8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[envelope] :])


def tags_of(value) -> dict:
    """OpenStreetMap tags as JSON or as "key=value; key=value"."""
    try:
        tags = json.loads(value or "{}")
        if isinstance(tags, dict):
            return tags
    except (TypeError, ValueError):
        pass
    pairs = (item.split("=", 1) for item in str(value).split(";") if "=" in item)
    return {key.strip(): content.strip() for key, content in pairs}


def rows(db, layer):
    tables = {name for (name,) in db.execute("SELECT table_name FROM gpkg_contents")}
    table = next((name for name in LAYER_ALIASES[layer] if name in tables), None)
    if not table:
        raise SystemExit(f"Layer missing: {layer}")
    for row in db.execute(f"SELECT * FROM {quoted(table)} ORDER BY atlas_id"):
        yield table, row


# --- paths ---------------------------------------------------------------------------------


def walkable(row) -> bool:
    foot, access = text(row["foot_current"]), text(row["access_current"])
    if foot in {"no", "private"}:
        return False
    if access in {"no", "private"} and foot not in {"yes", "designated", "permissive"}:
        return False
    return (row["highway_current"] or row["fclass"]) not in NOT_WALKABLE and text(
        row["indoor_current"]
    ) != "yes"


def theme_values(row):
    values = []
    for column, digits in THEME_COLUMNS:
        if digits is None:
            values.append(code(row[column], "good", "medium", "poor"))
        else:
            value = number(row[column], None)
            values.append(None if value is None else round(value, digits))
    return values


def read_paths(db):
    paths, heights = [], collections.defaultdict(list)
    for _, row in rows(db, "Pedestrian_Network"):
        line = ring(geometry(row["geom"]).coords)
        if not all(map(inside, line)) or not walkable(row):
            continue
        if sum(map(math.dist, line, line[1:])) < 0.05:
            continue
        # Below 100 m there is no path in Stuttgart, such values are gaps in the terrain model.
        ends = [number(row["elev_start"]), number(row["elev_end"])]
        ends = [z if z >= 100 else None for z in ends]
        for point, z in zip((line[0], line[-1]), ends):
            if z is not None:
                heights[tuple(point)].append(z)
        themes = theme_values(row)
        if None in ends:
            themes[0] = None  # without both heights the gradient is unknown, not 0
        escalator = text(tags_of(row["osm_tags_current"]).get("conveying")) in {
            "yes",
            "forward",
            "backward",
            "reversible",
        }
        paths.append(
            {
                "line": line,
                "ends": ends,
                "slope": None if None in ends else round(abs(number(row["slope_pct"])), 3),
                # Only this column says reliably whether a path is a staircase.
                "stairs": text(row["fclass_display"] or row["fclass"]) == "steps" and not escalator,
                "structure": (text(row["bridge"]) in TRUE) | (text(row["tunnel"]) in TRUE) << 1,
                "themes": themes,
            }
        )
    fill_heights(paths, heights)
    return paths


def fill_heights(paths, heights):
    """Missing heights come from neighbouring paths; without any the path has no direction."""
    fallback = statistics.median(z for values in heights.values() for z in values)
    for path in paths:
        ends = [
            statistics.median(heights[tuple(point)]) if z is None and tuple(point) in heights else z
            for point, z in zip((path["line"][0], path["line"][-1]), path["ends"])
        ]
        known = [z for z in ends if z is not None]
        z0, z1 = (z if z is not None else known[0] if known else fallback for z in ends)
        level = len(known) < 2 or not path["slope"] or math.isclose(z0, z1, abs_tol=0.01)
        path["direction"] = 0 if level else 1 if z1 > z0 else -1
        path["ends"] = [round(z0, 2), round(z1, 2)]


def pieces(path):
    """Straight pieces between the vertices of a path, with interpolated heights."""
    line, (z0, z1) = path["line"], path["ends"]
    total, travelled = sum(map(math.dist, line, line[1:])), 0
    for start, end in zip(line, line[1:]):
        length = math.dist(start, end)
        if length < 0.01:
            continue
        shares = travelled / total, (travelled + length) / total
        yield [start, end], [round(z0 + (z1 - z0) * share, 2) for share in shares]
        travelled += length


# --- obstacles and places ------------------------------------------------------------------


def read_buildings(db):
    for _, row in rows(db, "Buildings"):
        shape = geometry(row["geom"])
        if not inside(local(shape.centroid.x, shape.centroid.y), BUILDING_MARGIN):
            continue
        height = number(row["hoehe_m"], 9)
        for polygon in shape.geoms:
            if polygon.area < 2 or not inside(local(polygon.centroid.x, polygon.centroid.y), BUILDING_MARGIN):
                continue
            polygon = polygon.simplify(0.25, preserve_topology=True)
            yield {
                "r": [ring(part.coords) for part in (polygon.exterior, *polygon.interiors)],
                "h": round(height if height > 0 else 9, 1),
            }


def missing_buildings(buildings, official):
    """The official buildings that are not in the atlas."""

    def outline(building):
        return Polygon(building["r"][0]).buffer(0)

    known = list(map(outline, buildings))
    index = STRtree(known)
    for building in official:
        shape = outline(building)
        covered = sum(shape.intersection(known[i]).area for i in index.query(shape))
        if covered < MOSTLY_MISSING * shape.area:
            yield building


def read_trees(db):
    for _, row in rows(db, "Trees"):
        shape = geometry(row["geom"])
        point = local(shape.x, shape.y)
        if inside(point, TREE_MARGIN):
            height = (
                number(row["height_calculated"]) or number(row["height"]) or number(row["est_height"]) or 8
            )
            yield {
                "p": point,
                "h": round(height, 1),
                "r": round(max(1, number(row["crown_radius"], 2)), 1),
                "evergreen": text(row["leaf_cycle"]) == "evergreen",
            }


def attribute(row, columns, limit=100):
    for column in columns:
        value = row[column] if column in row.keys() else None
        if isinstance(value, (int, float)):
            if math.isfinite(value):
                return round(value, 1)
        elif value is not None and str(value).strip():
            return str(value).strip()[:limit]
    return None


def centimetres(value):
    """OpenStreetMap gives the height of a kerb in metres, sometimes with the unit: "0.03 m", "3 cm"."""
    found = re.match(r"([\d.]+)\s*(cm)?", text(value))
    return round(float(found[1]) * (1 if found[2] else 100)) if found else None


def crossing_class(row) -> int:
    """Classes of the atlas: 3 = two aids or more, 2 = one, 1 = none for certain, 0 = unknown."""
    aids = [
        text(row[f"{name}"])
        for name in ("traffic_signals_sound", "traffic_signals_vibration", "tactile_paving")
    ]
    found = aids.count("yes")
    return 3 if found >= 2 else 2 if found else 1 if aids.count("no") == 3 else 0


def read_places(db):
    for kind, (layer, attributes) in sorted(PLACES.items()):
        for table, row in rows(db, layer):
            # The layer also holds crossings without signals.
            if kind == 1 and row["crossing"] != "traffic_signals":
                continue
            shape = geometry(row["geom"])
            point = local(shape.x, shape.y)
            if not inside(point, PLACE_MARGIN):
                continue
            place = {"p": point, "k": kind, "src": attribute(row, ["source"], 60) or table}
            if kind == 1:
                place |= {
                    "q": crossing_class(row),
                    "a": code(row["traffic_signals_sound"], "yes", "no"),
                    "v": code(row["traffic_signals_vibration"], "yes", "no"),
                    "t": code(row["tactile_paving"], "yes", "no", other=3),
                    "w": code(row["wheelchair"], "yes", "limited", "no"),
                    "c": code(row["kerb"], "lowered", "flush", "raised", "no"),
                    "b": code(row["button_operated"], "yes", "no"),
                }
            values = {key: attribute(row, columns) for key, columns in attributes.items()}
            if kind in (7, 8):
                values["kh"] = centimetres(row["kerb_height"] or row["height"])
            yield place | {key: value for key, value in values.items() if value is not None}


# --- output --------------------------------------------------------------------------------


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


def tile_of(point) -> str:
    return f"{math.floor(point[0] / GRID)}_{math.floor(point[1] / GRID)}"


def middle(points):
    return [sum(axis) / len(points) for axis in zip(*points)]


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("source", type=pathlib.Path)
    parser.add_argument("--source-version", required=True, help="version of the atlas, shown in the app")
    parser.add_argument("--source-date", required=True, help="date of its data, shown in the app")
    parser.add_argument("--output", type=pathlib.Path, default=ROOT / "data/city")
    parser.add_argument(
        "--heights", type=pathlib.Path, default=ROOT / "build/heights.json", help="for step 3"
    )
    parser.add_argument(
        "--official-buildings",
        type=pathlib.Path,
        default=ROOT / "build/official-buildings.json",
        help="from city3d/outlines.py",
    )
    args = parser.parse_args()

    db = sqlite3.connect(f"file:{args.source.resolve().as_posix()}?mode=ro&immutable=1", uri=True)
    db.row_factory = sqlite3.Row

    tiles = collections.defaultdict(
        lambda: {
            "display": {"lines": [], "edgeIds": [], "themes": [], "pois": []},
            "shade": {"buildings": [], "trees": []},
        }
    )
    directions, stairs, structures, samples = bytearray(), bytearray(), bytearray(), []
    for path in read_paths(db):
        for line, ends in pieces(path):
            tile = tiles[tile_of(middle(line))]["display"]
            tile["lines"].append(line)
            tile["edgeIds"].append(len(stairs))
            tile["themes"].append(path["themes"])
            directions.append(path["direction"] & 0xFF)
            stairs.append(path["stairs"])
            structures.append(path["structure"])
            samples += [[*point, z] for point, z in zip(line, ends)]
    buildings = list(read_buildings(db))
    official = json.loads(args.official_buildings.read_text(encoding="utf-8"))
    for building in [*buildings, *missing_buildings(buildings, official)]:
        tiles[tile_of(middle(building["r"][0]))]["shade"]["buildings"].append(building)
    for tree in read_trees(db):
        tiles[tile_of(tree["p"])]["shade"]["trees"].append(tree)
    details = {}
    for place in read_places(db):
        tiles[tile_of(place["p"])]["display"]["pois"].append({k: place[k] for k in "pkq" if k in place})
        x, y = place["p"]
        details[f"{place['k']}:{x:.2f}:{y:.2f}"] = {k: v for k, v in place.items() if k not in {"p", "k"}}

    out = args.output
    for folder in ("display", "shade"):
        shutil.rmtree(out / folder, ignore_errors=True)
        for key, tile in tiles.items():
            write_json(out / folder / f"{key}.json", tile[folder])
    write_json(out / "poi-details.json", details)
    (out / "slope-directions.bin").write_bytes(directions)
    (out / "step-flags.bin").write_bytes(stairs)
    (out / "structure-flags.bin").write_bytes(structures)
    write_json(args.heights, {"origin": ORIGIN, "scale": SCALE, "bounds": BOUNDS, "samples": samples})

    write_json(
        out / "manifest.json",
        {
            "version": 7,
            "origin": ORIGIN,
            "scale": SCALE,
            "bounds": BOUNDS,
            "sourceVersion": args.source_version,
            "sourceDate": args.source_date,
            "sourceSha256": hashlib.sha256(args.source.read_bytes()).hexdigest(),
            "grid": GRID,
            "tiles": sorted(tiles),
        },
    )
    print(f"{len(tiles)} tiles, {len(stairs)} path pieces, {len(details)} places")


if __name__ == "__main__":
    main()
