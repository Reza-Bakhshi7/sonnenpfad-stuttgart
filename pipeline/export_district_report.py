#!/usr/bin/env python3
"""Step 6: the figures of the 23 districts for the city report.

  python pipeline/export_district_report.py --results Analyse --atlas Fussgaengeratlas_Stuttgart.gpkg

results  folder with the layers and tables of the network analysis; its method and the ranking are published
         in the Fußgängeratlas, results/Fusswegenetz_Analyse_DE.pdf
atlas    the Fußgängeratlas

planner/report.json    kilometres and numbers for each of the 23 districts
planner/around/*.tile  the same figures for the surroundings of every spot, which colour the houses: one
                       byte per cell of 50 m, rows from south to north. Share of the paths or objects per
                       km² within 250 m, divided by the step in report.json; 255 where hardly any path is
planner/around/districts.tile  number of the district in each cell, 0 outside the city
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import pathlib
import sqlite3

import numpy as np
import shapely
from build_city_data import BOUNDS, geometry, local
from scipy.signal import fftconvolve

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
# Layers of the atlas, with a condition where only some of the objects count
SIGNALS = "crossing = 'traffic_signals'"
CROSSINGS = {
    "crossings": ("Signalized_Crossings", SIGNALS),
    "audible": ("Signalized_Crossings", f"{SIGNALS} AND traffic_signals_sound = 'yes'"),
    "tactile": ("Signalized_Crossings", f"{SIGNALS} AND tactile_paving = 'yes'"),
    "vibration": ("Signalized_Crossings", f"{SIGNALS} AND traffic_signals_vibration = 'yes'"),
}
POINTS = {
    "barriers": ("Barriers_and_Gates",),
    **CROSSINGS,
    "ramps": ("Ramps",),
    "elevators": ("Elevators",),
    "escalators": ("Escalators",),
    "benches": ("Benches",),
    "shelters": ("Shelters",),
    "trees": ("Trees",),
}
CELL, FINE, RADIUS = 50, 25, 250  # metres
FEW_PATHS = 150  # metres of path within the radius, below that a share says nothing
NO_VALUE = 255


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


def open_file(path):
    return sqlite3.connect(f"file:{path.resolve().as_posix()}?mode=ro&immutable=1", uri=True)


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
    rows = open_file(folder / f"{NETWORK}.gpkg").execute(f"SELECT geom, {columns} FROM {NETWORK}").fetchall()  # noqa: S608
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


def read_geometries(file, layer, where="1"):
    rows = open_file(file).execute(f'SELECT geom FROM "{layer}" WHERE {where}').fetchall()  # noqa: S608
    return [geometry(blob) for (blob,) in rows if blob]


def read_points(file, *source):
    return [local(*point.coords[0][:2]) for point in read_geometries(file, *source)]


def count_in_districts(folder, atlas, *source):
    """Points in each of the 23 districts, with the borders of the network analysis."""
    layer = "Querungen_Stadtbezirke"
    points = np.array(read_geometries(atlas, *source))
    rows = open_file(folder / f"{layer}.gpkg").execute(f"SELECT STADTBEZIRKNR, geom FROM {layer}").fetchall()  # noqa: S608
    return {int(number): int(shapely.covers(geometry(blob), points).sum()) for number, blob in rows}


def read_ranking(folder):
    """Overall value by name of the district. Low: look here first."""
    file = folder / "Ergebnisse_csv/overall_ranking_signalised_crossings.csv"
    with file.open(encoding="utf-8-sig", newline="") as source:
        return {row["district"]: round(float(row["score"]), 2) for row in csv.DictReader(source)}


def write_surroundings(folder, atlas, output, boundaries, report):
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
    points = {topic: read_points(atlas, *source) for topic, source in POINTS.items()}
    points["stairs"] = read_points(folder / "Treppen_Punkte_Gesamt.gpkg", "Treppen_Punkte_Gesamt")
    for topic, found in points.items():
        write(topic, grid.around(found) / square_km)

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
    parser.add_argument("--atlas", type=pathlib.Path, required=True)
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
    for topic, source in CROSSINGS.items():
        found = count_in_districts(args.results, args.atlas, *source)
        report["count"][topic] = [found[i] for i in ids]
    report["count"] = {topic: [int(n) for n in values] for topic, values in report["count"].items()}
    ranking = read_ranking(args.results)
    report["ranking"] = [ranking[names[i]] for i in ids]
    report["around"] = write_surroundings(
        args.results, args.atlas, args.output.parent / "around", index["boundaries"], report
    )
    args.output.write_text(json.dumps(report, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
