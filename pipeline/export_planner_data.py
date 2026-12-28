"""Step 4: the network of the analysis, one file per district (data/city/planner).

  python pipeline/export_planner_data.py --network Netz_Arbeitsbestand_Stadtbezirke.gpkg \\
      --districts OpenData_KLGL_GENERALISIERT.gpkg

network    working network of the thesis: ways cut at the district borders, EPSG:25832
districts  Kleinräumige Gliederung of the city of Stuttgart
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import pathlib
import re
import sqlite3

from pyproj import Transformer
from shapely import wkb

ROOT = pathlib.Path(__file__).resolve().parents[1]

# Above this gradient a non-stair value is a terrain-model error (e.g. 200 m paths at 200 %);
# the value is dropped and the piece counts as "value missing".
SLOPE_CAP = 30.0
# Lower heights are gaps in the terrain model; the gradient calculated from them is dropped, too.
LOWEST_HEIGHT = 100
STAIRS_CLASS = "05_Treppen"
TO_WGS84 = Transformer.from_crs(25832, 4326, always_xy=True)

# Numeric attributes: key, source column, unit, decimals, label de, label en.
NUMERIC = [
    ("slope", "slope_pct", "%", 1, "Steigung", "Gradient"),
    ("shadeSummer", "shadow_pct", "%", 0, "Schatten im Sommer", "Shade in summer"),
    ("shadeWinter", "shadow_pct_winter", "%", 0, "Schatten im Winter", "Shade in winter"),
    ("utciSummer", "utci_avg", "°C", 1, "Hitze im Sommer (UTCI)", "Heat in summer (UTCI)"),
    ("utciWinter", "utci_avg_winter", "°C", 1, "Kälte im Winter (UTCI)", "Cold in winter (UTCI)"),
    ("noise", "noise_db", "dB", 1, "Lärm", "Noise"),
    ("wind", "wind_exposure_index", "", 2, "Wind (0–1)", "Wind (0–1)"),
    ("width", "width", "m", 1, "Wegbreite", "Path width"),
    ("length", None, "m", 1, "Abschnittslänge", "Section length"),
]
# Categorical attributes: key, labels, ordered categories (code, de, en, source values).
CATEGORICAL = [
    (
        "way",
        "Wegtyp",
        "Way type",
        [
            ("footway", "Fußweg", "Footway", {"footway"}),
            ("pedestrian", "Fußgängerzone", "Pedestrian zone", {"pedestrian"}),
            ("path", "Pfad", "Path", {"path", "bridleway"}),
            ("steps", "Treppe", "Steps", {"steps"}),
            ("living_street", "Verkehrsberuhigt", "Living street", {"living_street"}),
            ("residential", "Wohnstraße", "Residential street", {"residential"}),
            ("service", "Erschließungsweg", "Service road", {"service"}),
            (
                "track",
                "Feld-/Waldweg",
                "Track",
                {"track", "track_grade1", "track_grade2", "track_grade3", "track_grade4", "track_grade5"},
            ),
            ("cycleway", "Radweg", "Cycleway", {"cycleway"}),
            (
                "road",
                "Hauptstraße",
                "Main road",
                {
                    "primary",
                    "primary_link",
                    "secondary",
                    "secondary_link",
                    "tertiary",
                    "tertiary_link",
                    "trunk",
                    "trunk_link",
                    "unclassified",
                    "motorway_link",
                },
            ),
        ],
    ),
    ("stairs", "Treppe", "Stairs", [("yes", "Ja", "Yes", None), ("no", "Nein", "No", None)]),
    (
        "surfaceQuality",
        "Belag: Qualität",
        "Surface: quality",
        [
            ("good", "Gut", "Good", {"good"}),
            ("medium", "Mittel", "Medium", {"medium"}),
            ("poor", "Schlecht", "Poor", {"poor"}),
        ],
    ),
    (
        "surface",
        "Belag: Material",
        "Surface: material",
        [
            ("asphalt", "Asphalt", "Asphalt", {"asphalt"}),
            (
                "paving",
                "Pflaster/Platten",
                "Paving stones",
                {"paving_stones", "paving_stones:30", "tiles", "grass_paver"},
            ),
            ("concrete", "Beton", "Concrete", {"concrete", "concrete:plates", "concrete:lanes"}),
            (
                "sett",
                "Kopfstein/Naturstein",
                "Sett / cobblestone",
                {"sett", "cobblestone", "unhewn_cobblestone", "pebblestone", "stone"},
            ),
            ("gravel", "Kies/Schotter", "Gravel", {"gravel", "fine_gravel", "compacted"}),
            (
                "natural",
                "Naturboden",
                "Natural ground",
                {"dirt", "ground", "earth", "grass", "unpaved", "rock", "sand", "mud", "woodchips"},
            ),
            ("paved", "Befestigt (ohne Angabe)", "Paved (unspecified)", {"paved"}),
            ("other", "Sonstiges", "Other", None),
        ],
    ),
    (
        "smoothness",
        "Ebenheit",
        "Smoothness",
        [
            ("excellent", "Sehr gut", "Excellent", {"excellent"}),
            ("good", "Gut", "Good", {"good"}),
            ("intermediate", "Mittel", "Intermediate", {"intermediate"}),
            ("bad", "Schlecht", "Bad", {"bad"}),
            (
                "very_bad",
                "Sehr schlecht",
                "Very bad",
                {"very_bad", "horrible", "very_horrible", "impassable"},
            ),
        ],
    ),
    (
        "wheelchair",
        "Rollstuhleignung",
        "Wheelchair suitability",
        [
            ("yes", "Ja", "Yes", {"yes"}),
            ("limited", "Eingeschränkt", "Limited", {"limited"}),
            ("no", "Nein", "No", {"no"}),
        ],
    ),
    (
        "lit",
        "Beleuchtung",
        "Lighting",
        [
            (
                "yes",
                "Ja",
                "Yes",
                {"yes", "24/7", "automatic", "button_operated", "light_switch", "sunset-sunrise"},
            ),
            ("no", "Nein", "No", {"no", "disused"}),
        ],
    ),
    (
        "handrail",
        "Handlauf",
        "Handrail",
        [("yes", "Ja", "Yes", {"yes", "both", "left", "right"}), ("no", "Nein", "No", {"no", "none"})],
    ),
    (
        "tactile",
        "Taktile Leitlinien",
        "Tactile paving",
        [
            ("yes", "Ja", "Yes", {"yes"}),
            ("partial", "Teilweise/fehlerhaft", "Partial/incorrect", {"partial", "incorrect"}),
            ("no", "Nein", "No", {"no"}),
        ],
    ),
    (
        "ramp",
        "Rampe",
        "Ramp",
        [("yes", "Ja", "Yes", {"yes", "separate", "separat"}), ("no", "Nein", "No", {"no"})],
    ),
    (
        "access",
        "Zugang laut OSM",
        "Access (OSM)",
        [
            ("permitted", "Erlaubnis erfasst", "Permission recorded", {"1_Erlaubnis_erfasst"}),
            ("tolerated", "Geduldet", "Tolerated", {"2_Geduldet_erfasst"}),
            ("special", "Sonderangabe", "Special access", {"5_Sonderangabe_pruefen"}),
            ("unstated", "Keine Angabe", "Not stated", {"6_Keine_explizite_Angabe"}),
        ],
    ),
    ("bridge", "Brücke", "Bridge", [("yes", "Ja", "Yes", None), ("no", "Nein", "No", None)]),
    ("tunnel", "Tunnel", "Tunnel", [("yes", "Ja", "Yes", None), ("no", "Nein", "No", None)]),
]


def geometry(blob):
    envelope = (blob[3] >> 1) & 7
    return wkb.loads(blob[8 + {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[envelope] :])


def number(value, digits=1):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return round(value, digits) if math.isfinite(value) else None


def truth(value) -> bool:
    return str(value or "").strip().lower() in {"t", "yes", "true", "1"}


def lonlat(coords):
    xs, ys = zip(*[(x, y) for x, y, *_ in coords])
    lon, lat = TO_WGS84.transform(xs, ys)
    return [[round(a, 6), round(b, 6)] for a, b in zip(lon, lat)]


def lines_of(shape):
    if shape.is_empty:
        return []
    if shape.geom_type == "LineString":
        return [shape]
    if hasattr(shape, "geoms"):
        return [part for geom in shape.geoms for part in lines_of(geom)]
    return []


def category(spec, raw):
    """Code index of a raw value; None = value missing. A catch-all category (values None) takes the rest."""
    value = str(raw or "").strip().lower()
    if not value:
        return None
    rest = None
    for index, (_, _, _, sources) in enumerate(spec):
        if sources is None:
            rest = index
        elif value in {source.lower() for source in sources}:
            return index
    return rest


def read_districts(source):
    districts = {}
    query = "SELECT SHAPE, STADTBEZIRKNAME, STADTBEZIRKNR FROM KLGL_BRUTTO_STADTBEZIRK ORDER BY STADTBEZIRKNR"
    for blob, name, number_ in sqlite3.connect(source).execute(query):
        shape = geometry(blob).simplify(4)
        polygons = [
            [lonlat(ring.coords) for ring in (polygon.exterior, *polygon.interiors)]
            for polygon in getattr(shape, "geoms", [shape])
        ]
        lons, lats = zip(*(point for polygon in polygons for point in polygon[0]))
        districts[name] = {
            "id": int(number_),
            "name": name,
            "file": f"d-{int(number_):02d}.json",
            "bbox": [min(lons), min(lats), max(lons), max(lats)],
            "label": lonlat(shape.representative_point().coords)[0],
            "polygons": polygons,
            "sections": {
                "lines": [],
                "a": [],
                "nm": [],
                "n": {key: [] for key, *_ in NUMERIC},
                "c": {key: [] for key, *_ in CATEGORICAL},
            },
        }
    assert len(districts) == 23, len(districts)
    return districts


def read_values(row):
    """Numbers and category codes of one way; the length is added per section."""
    stairs = row["steigung_karte"] == STAIRS_CLASS
    numbers = {key: number(row[column], digits) for key, column, _, digits, *_ in NUMERIC if column}
    if numbers["slope"] is not None:
        numbers["slope"] = abs(numbers["slope"])
        no_height = any((number(row[end]) or 0) < LOWEST_HEIGHT for end in ("elev_start", "elev_end"))
        if no_height or (numbers["slope"] > SLOPE_CAP and not stairs):
            numbers["slope"] = None
    if numbers["width"] is not None and numbers["width"] <= 0:
        numbers["width"] = None

    columns = {"way": "fclass", "surfaceQuality": "surface_class", "tactile": "tactile_paving"}
    columns["access"] = "zugang_status"
    flags = {"stairs": stairs, "bridge": truth(row["bridge"]), "tunnel": truth(row["tunnel"])}
    codes = {
        key: (0 if flags[key] else 1) if key in flags else category(spec, row[columns.get(key, key)])
        for key, _, _, spec in CATEGORICAL
    }
    return numbers, codes


def read_network(source, districts):
    db = sqlite3.connect(source)
    db.row_factory = sqlite3.Row
    for row in db.execute('SELECT * FROM "Netz_Arbeitsbestand_Stadtbezirke" ORDER BY atlas_id, fid'):
        sections = districts[row["bez_STADTBEZIRKNAME"]]["sections"]
        numbers, codes = read_values(row)
        name = re.sub(r"\s*\[FID \d+\]$", "", row["display_name"] or row["name"] or "")
        for part in lines_of(geometry(row["geom"])):
            if part.length < 0.05:
                continue
            sections["lines"].append(lonlat(part.simplify(0.5).coords))
            sections["a"].append(row["atlas_id"])
            sections["nm"].append(name)
            for key, value in (numbers | {"length": round(part.length, 1)}).items():
                sections["n"][key].append(value)
            for key, value in codes.items():
                sections["c"][key].append(value)


def describe_attributes(districts):
    """Names for the filters; "complete" means that every section has a value."""

    def complete(group, key):
        return all(None not in district["sections"][group][key] for district in districts)

    for key, _, unit, _, de, en in NUMERIC:
        yield {
            "key": key,
            "type": "number",
            "unit": unit,
            "de": de,
            "en": en,
            "complete": complete("n", key),
        }
    for key, de, en, spec in CATEGORICAL:
        categories = [{"code": code, "de": name_de, "en": name_en} for code, name_de, name_en, _ in spec]
        yield {
            "key": key,
            "type": "category",
            "de": de,
            "en": en,
            "complete": complete("c", key),
            "categories": categories,
        }


def write_json(path, value) -> str:
    """Returns a revision; the app puts it into the address, so caches never serve an old file."""
    text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8", newline="\n")
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--network", type=pathlib.Path, required=True)
    parser.add_argument("--districts", type=pathlib.Path, required=True)
    parser.add_argument("--output", type=pathlib.Path, default=ROOT / "data/city/planner")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)

    by_name = read_districts(args.districts)
    read_network(args.network, by_name)
    districts = list(by_name.values())
    index, boundaries = [], []
    for district in districts:
        sections = district["sections"]
        entry = {key: district[key] for key in ("id", "name", "file", "bbox", "label")}
        entry["rev"] = write_json(args.output / district["file"], sections)
        entry["pieces"] = len(sections["a"])
        entry["km"] = round(sum(sections["n"]["length"]) / 1000, 2)
        index.append(entry)
        boundaries.append(
            {
                "type": "Feature",
                "id": district["id"],
                "properties": {"id": district["id"], "name": district["name"]},
                "geometry": {"type": "MultiPolygon", "coordinates": district["polygons"]},
            }
        )
    write_json(
        args.output / "districts.json",
        {
            "source": "Fußgängeratlas Stuttgart, Arbeitsbestand der Bezirksauswertung",
            "boundarySource": "Landeshauptstadt Stuttgart, Stadtmessungsamt, Kleinräumige Gliederung, CC BY 4.0",
            "attributes": list(describe_attributes(districts)),
            "districts": sorted(index, key=lambda entry: entry["name"]),
            "boundaries": {"type": "FeatureCollection", "features": boundaries},
        },
    )
    print(f"{sum(d['pieces'] for d in index)} sections, {sum(d['km'] for d in index):.1f} km")


if __name__ == "__main__":
    main()
