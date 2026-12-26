#!/usr/bin/env python3
"""Step 6: the figures of the 23 districts for the city report.

  python pipeline/export_district_report.py --results Analyse

results  folder with the layers of the network analysis; its method and the ranking are published in the
         Fußgängeratlas, results/Fusswegenetz_Analyse_DE.pdf

planner/report.json    kilometres and numbers for each of the 23 districts
planner/around/*.tile  the same figures for the surroundings of every spot, which colour the houses: one
                       byte per cell of 50 m, rows from south to north. Share of the paths or objects per
                       km² within 250 m, divided by the step in report.json; 255 where hardly any path is
planner/around/districts.tile  number of the district in each cell, 0 outside the city

In the atlas of 15 September 2026 the aids at crossings stand one column too far (scripts/correct-places.js):
the layer "Querungen_Akustisch_Geprueft" counts buttons, "Querungen_Vibration" sound, and vibration stands in
"kerb_height". The figures here are corrected, the published slides are not.
"""

from __future__ import annotations

import argparse
import json
import math
import pathlib
import sqlite3

import numpy as np
import shapely
from build_city_data import BOUNDS, geometry, local
from scipy.signal import fftconvolve
from scipy.stats import rankdata

ROOT = pathlib.Path(__file__).resolve().parents[1]

# topic: layer, column. Paths in kilometres, everything else as a number of objects.
PATHS = {
    "slope": ("Steigung_Ueber6", "steil6_km"),
    "surface": ("Oberflaeche_Poor", "poor_km"),
    "shadeSummer": ("Schatten_Sommer_Gering", "schattarm_km"),
    "shadeWinter": ("Schatten_Winter_Gering", "schattarm_w_km"),
    "utciSummer": ("UTCI_Sommer_SehrStark", "utci_vs_km"),
    "utciWinter": ("UTCI_Winter_Stark", "utci_kalt_km"),
    "noise": ("Laerm_Ab65", "laerm65_km"),
    "wind": ("Wind_Exponiert", "wind_exp_km"),
}
OBJECTS = {
    "stairs": ("Treppen_Bereinigt", "treppe_n"),
    "barriers": ("Barrieren_Tore", "barriere_n"),
    "crossings": ("Querungen", "crossing_n"),
    "audible": ("Querungen_Vibration", "vibration_n"),
    "tactile": ("Querungen_Taktil", "taktil_n"),
    "ramps": ("Rampen", "rampe_n"),
    "elevators": ("Aufzuege", "aufzug_n"),
    "escalators": ("Rolltreppen", "rolltreppe_n"),
    "benches": ("Sitzbaenke", "bench_n"),
    "shelters": ("Unterstaende", "schutz_n"),
    "trees": ("Baeume", "baum_n"),
}
# The same topics in the network itself: column and the classes that count
NETWORK = "Netz_Arbeitsbestand_Stadtbezirke"
CLASSES = {
    "slope": ("steigung_karte", {"03_ueber_6_bis_10_Prozent", "04_ueber_10_Prozent"}),
    "surface": ("surface_class", {"poor"}),
    "shadeSummer": ("schatten_s_klasse", {"none", "low"}),
    "shadeWinter": ("schatten_w_klasse", {"none", "low"}),
    "utciSummer": ("utci_s_klasse", {"very_strong"}),
    "utciWinter": ("utci_w_klasse", {"strong"}),
    "noise": ("laerm_klasse", {"very_high", "extreme"}),
    "wind": ("wind_klasse", {"exposed"}),
}
ATLAS = "Fussgaengeratlas_Stuttgart"
POINTS = {
    "stairs": ("Treppen_Punkte_Gesamt", "Treppen_Punkte_Gesamt"),
    "barriers": (ATLAS, "Barriers_and_Gates"),
    "crossings": (ATLAS, "Signalized_Crossings"),
    "audible": ("Querungen_Vibration",) * 2,
    "tactile": ("Querungen_Taktil",) * 2,
    "vibration": (ATLAS, "Signalized_Crossings", "kerb_height = 'yes'"),
    "ramps": (ATLAS, "Ramps"),
    "elevators": (ATLAS, "Elevators"),
    "escalators": (ATLAS, "Escalators"),
    "benches": (ATLAS, "Benches"),
    "shelters": (ATLAS, "Shelters"),
    "trees": (ATLAS, "Trees"),
}
CELL, FINE, RADIUS = 50, 25, 250  # metres
FEW_PATHS = 150  # metres of path within the radius, below that a share says nothing
NO_VALUE = 255

# Overall value of the published ranking (slides 73 to 75), districts 1 to 23. Low: look here first.
PUBLISHED_RANKING = {
    "Wangen": 7.65,
    "Birkach": 9.61,
    "Hedelfingen": 9.84,
    "Botnang": 9.95,
    "Obertürkheim": 10.03,
    "Untertürkheim": 10.13,
    "Ost": 10.45,
    "Plieningen": 10.88,
    "Weilimdorf": 11.40,
    "Münster": 11.65,
    "Sillenbuch": 11.73,
    "Degerloch": 11.83,
    "Süd": 11.95,
    "Möhringen": 11.98,
    "Feuerbach": 12.15,
    "Zuffenhausen": 13.10,
    "Mühlhausen": 13.44,
    "Bad Cannstatt": 13.50,
    "Nord": 13.82,
    "West": 14.46,
    "Stammheim": 14.95,
    "Vaihingen": 14.96,
    "Mitte": 16.54,
}


def read(folder, layer, column):
    """Values by district number."""
    name = f"{layer}_Stadtbezirke"
    path = (folder / f"{name}.gpkg").resolve().as_posix()
    with sqlite3.connect(f"file:{path}?mode=ro&immutable=1", uri=True) as source:
        found = source.execute(f'SELECT STADTBEZIRKNR, "{column}" FROM "{name}"').fetchall()  # noqa: S608
    values = {int(number): value for number, value in found}
    if len(found) != 23 or len(values) != 23 or None in values.values():
        raise SystemExit(f"{name}.{column}: expected one value for each of the 23 districts")
    return values


def open_layer(folder, name):
    return sqlite3.connect(
        f"file:{(folder / f'{name}.gpkg').resolve().as_posix()}?mode=ro&immutable=1", uri=True
    )


class Grid:
    """Sums within RADIUS around the centre of every cell, in local metres."""

    def __init__(self):
        west, south = (math.floor(v / CELL) * CELL for v in local_of(BOUNDS[:2]))
        east, north = (math.ceil(v / CELL) * CELL for v in local_of(BOUNDS[2:]))
        self.origin = [west, south]
        self.width, self.height = (east - west) // CELL, (north - south) // CELL
        cells = RADIUS // FINE
        y, x = np.mgrid[-cells : cells + 1, -cells : cells + 1]
        self.disc = (np.hypot(x, y) * FINE <= RADIUS).astype(float)

    def around(self, points, weights=None):
        n = CELL // FINE
        points = np.asarray(points)
        fine, _, _ = np.histogram2d(
            points[:, 1],
            points[:, 0],
            bins=[self.height * n, self.width * n],
            range=[
                [self.origin[1], self.origin[1] + self.height * CELL],
                [self.origin[0], self.origin[0] + self.width * CELL],
            ],
            weights=weights,
        )
        total = fftconvolve(fine, self.disc, mode="same")
        return np.maximum(0, total.reshape(self.height, n, self.width, n).mean(axis=(1, 3)))


def local_of(lonlat):
    from build_city_data import ORIGIN, SCALE  # noqa: PLC0415

    return [(value - zero) * scale for value, zero, scale in zip(lonlat, ORIGIN, SCALE, strict=True)]


def read_network(folder):
    """Middle and length of every piece of path of at most 12.5 m, with the row it belongs to."""
    columns = ", ".join(column for column, _ in CLASSES.values())
    rows = open_layer(folder, NETWORK).execute(f"SELECT geom, {columns} FROM {NETWORK}").fetchall()  # noqa: S608
    lines = shapely.segmentize(np.array([geometry(row[0]) for row in rows]), FINE / 2)
    points, lengths, owner = [], [], []
    for i, line in enumerate(lines):
        for part in getattr(line, "geoms", [line]):
            xy = np.array(part.coords)[:, :2]
            points.append((xy[1:] + xy[:-1]) / 2)
            lengths.append(np.hypot(*(xy[1:] - xy[:-1]).T))
            owner.append(np.full(len(xy) - 1, i))
    points = np.concatenate(points)
    return (
        np.array([local(x, y) for x, y in points]),
        np.concatenate(lengths),
        np.concatenate(owner),
        {
            topic: np.array([row[1 + i] in classes for row in rows])
            for i, (topic, (_, classes)) in enumerate(CLASSES.items())
        },
    )


def read_geometries(folder, file, layer, where="1"):
    rows = open_layer(folder, file).execute(f'SELECT geom FROM "{layer}" WHERE {where}').fetchall()  # noqa: S608
    return [geometry(blob) for (blob,) in rows if blob]


def read_points(folder, *source):
    return [local(*point.coords[0][:2]) for point in read_geometries(folder, *source)]


def count_in_districts(folder, *source):
    """Points in each of the 23 districts, with the borders of the network analysis."""
    layer = "Querungen_Stadtbezirke"
    points = np.array(read_geometries(folder, *source))
    rows = open_layer(folder, layer).execute(f"SELECT STADTBEZIRKNR, geom FROM {layer}").fetchall()  # noqa: S608
    return {int(number): int(shapely.covers(geometry(blob), points).sum()) for number, blob in rows}


def corrected_ranking(published, crossings, before, after):
    """The published values with the right counts of sound and vibration.

    The overall value is the mean of 7 burden themes and 3 themes of equipment, half and half. A theme is the mean
    of its ranks (few aids for the crossings of a district: low rank), and sound, vibration and tactile paving
    form one theme. So each of the three ranks counts 1/18, and nothing else in the ranking changes.
    """

    def ranks(counts):
        return sum(rankdata(np.divide(count, crossings)) for count in counts)

    return [
        round(float(value), 2) for value in np.array(published) + (ranks(after) - ranks(before)) / 2 / 3 / 3
    ]


def write_surroundings(folder, output, boundaries, report):
    grid = Grid()
    output.mkdir(exist_ok=True)
    steps = {}

    def write(topic, values, missing=None):
        steps[topic] = float(f"{max(values.max(), 1e-9) / 250:.4g}")
        cells = np.clip(np.round(values / steps[topic]), 0, 254).astype(np.uint8)
        if missing is not None:
            cells[missing] = NO_VALUE
        (output / f"{topic}.tile").write_bytes(cells.tobytes())

    points, lengths, owner, counts = read_network(folder)
    network = grid.around(points, lengths)
    few = network < FEW_PATHS
    for topic, chosen in counts.items():
        # The same network and classes as in the table of the districts
        found, expected = lengths[chosen[owner]].sum() / 1000, sum(report["km"][topic])
        if abs(found - expected) > 0.005 * expected:
            raise SystemExit(f"{topic}: {found:.1f} km in the network, {expected:.1f} km in the districts")
        affected = grid.around(points, lengths * chosen[owner])
        write(topic, np.where(few, 0, 100 * affected / np.maximum(network, 1)), few)
    square_km = math.pi * (RADIUS / 1000) ** 2
    for topic, source in POINTS.items():
        write(topic, grid.around(read_points(folder, *source)) / square_km)

    cells = np.zeros((grid.height, grid.width), dtype=np.uint8)
    x = grid.origin[0] + CELL * (np.arange(grid.width) + 0.5)
    y = grid.origin[1] + CELL * (np.arange(grid.height) + 0.5)
    for feature in boundaries["features"]:
        area = shapely.transform(
            shapely.geometry.shape(feature["geometry"]), lambda c: np.array([local_of(p) for p in c])
        )
        # A little wider, so that houses on the city limits have a colour as well
        cells[shapely.contains_xy(area.buffer(CELL), *np.meshgrid(x, y))] = feature["properties"]["id"]
    (output / "districts.tile").write_bytes(cells.tobytes())
    return {
        "cell": CELL,
        "radius": RADIUS,
        "origin": grid.origin,
        "width": grid.width,
        "height": grid.height,
        "steps": steps,
    }


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--results", type=pathlib.Path, required=True)
    parser.add_argument("--output", type=pathlib.Path, default=ROOT / "data/city/planner/report.json")
    args = parser.parse_args()

    index = json.loads((ROOT / "data/city/planner/districts.json").read_text(encoding="utf-8"))
    ids = sorted(district["id"] for district in index["districts"])
    names = {district["id"]: district["name"] for district in index["districts"]}

    def column(layer, field, digits):
        values = read(args.results, layer, field)
        return [round(values[i], digits) for i in ids]

    report = {
        "districts": ids,
        "networkKm": column("Steigung_Ueber6", "netz_km", 2),
        "areaKm2": column("Querungen", "flaeche_km2", 4),
        "km": {topic: column(*source, 3) for topic, source in PATHS.items()},
        "count": {topic: column(*source, 0) for topic, source in OBJECTS.items()},
    }
    vibration = count_in_districts(args.results, *POINTS["vibration"])
    report["count"]["vibration"] = [vibration[i] for i in ids]
    report["count"] = {topic: [int(n) for n in values] for topic, values in report["count"].items()}
    count = report["count"]
    report["ranking"] = corrected_ranking(
        [PUBLISHED_RANKING[names[i]] for i in ids],
        count["crossings"],
        [
            column("Querungen_Akustisch_Geprueft", "akustik_n", 0),
            column("Querungen_Vibration", "vibration_n", 0),
        ],
        [count["audible"], count["vibration"]],
    )
    report["around"] = write_surroundings(
        args.results, args.output.parent / "around", index["boundaries"], report
    )
    args.output.write_text(json.dumps(report, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
