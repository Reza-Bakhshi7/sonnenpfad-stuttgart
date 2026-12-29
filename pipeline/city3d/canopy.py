"""Step 7: height of the tree crowns on a 2 m grid, for the shade on paths and on the flat map.

A cell counts as crown when at least half of it is higher than 3 m in the surface model (nDOM1) and it is
neither building nor bridge. Unlike the single trees of trees.py this keeps the real shape of the crowns.

Input  data/city (buildings and bridges), cache/osm_polys.gpkg (conifers, see trees.py)
Output public/city3d/canopy/<tile>.tile: uint8 per cell, 500 x 500, first row in the north:
       height in metres (0 = no crown), plus 128 for conifers
"""

import json
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import shapely
import trees
from common import REPO, TILES, X0, Y1, raster, write_packed
from scipy.ndimage import label
from trees import Areas

CELL = 2
MARGIN = 20  # metres around the tile, so that crowns on the edge are judged as a whole
MIN_HEIGHT = 3
MIN_CELLS = 3  # smaller objects are lamp posts, signs and cables
WALL = 1  # metres around a building where the surface model still shows its roof
DECK_WIDTH, DECK_STEP = 15, 1.5  # a bridge: up to this far from the path and this close to its height
CITY = REPO / "data/city"


def load():
    global buildings, bridges
    trees.load_areas()
    outlines, decks = [], []
    structures = (CITY / "structure-flags.bin").read_bytes()
    for file in (CITY / "shade").glob("*.json"):
        for building in json.loads(file.read_text(encoding="utf-8"))["buildings"]:
            outlines.append(shapely.Polygon(building["r"][0], building["r"][1:]))
    for file in (CITY / "display").glob("*.json"):
        tile = json.loads(file.read_text(encoding="utf-8"))
        decks += [shapely.LineString(c) for c, i in zip(tile["lines"], tile["edgeIds"]) if structures[i] & 1]
    buildings, bridges = Areas(outlines), Areas(decks)


def remove_bridges(height, box, west, south, size):
    for line in bridges.polygons[bridges.index.query(box)]:
        x, y = shapely.get_coordinates(shapely.segmentize(line, 2)).T
        row, column = (south + size - y).astype(int), (x - west).astype(int)
        inside = (row >= 0) & (row < size) & (column >= 0) & (column < size)
        if inside.any():
            deck = np.median(height[row[inside], column[inside]])
            near = trees.rasterize([line.buffer(DECK_WIDTH)], west, south, size)
            height[near & (abs(height - deck) < DECK_STEP)] = 0


def make_tile(tile):
    size = 1000 + 2 * MARGIN
    west, south = tile[0] * 1000 - MARGIN, tile[1] * 1000 - MARGIN
    surface = raster("ndom", np.float32)
    height = np.zeros((size, size), np.float32)
    top, left = Y1 - south - size, west - X0
    rows = slice(max(top, 0), min(top + size, surface.shape[0]))
    columns = slice(max(left, 0), min(left + size, surface.shape[1]))
    height[rows.start - top : rows.stop - top, columns.start - left : columns.stop - left] = surface[
        rows, columns
    ]
    height = np.nan_to_num(height).clip(0, 60)
    box = shapely.box(west, south, west + size, south + size)
    remove_bridges(height, box, west, south, size)
    height[buildings.mask(box, west, south, size, WALL)] = 0

    def cells(values):
        return values.reshape(size // CELL, CELL, size // CELL, CELL).transpose(0, 2, 1, 3)

    high = cells(height > MIN_HEIGHT)
    count = high.sum(axis=(2, 3))
    crown = np.where(count >= CELL**2 / 2, (cells(height) * high).sum(axis=(2, 3)) / np.maximum(count, 1), 0)
    groups, _ = label(crown > 0, np.ones((3, 3)))
    crown[(np.bincount(groups.ravel()) < MIN_CELLS)[groups]] = 0
    values = np.round(crown).astype(np.uint8)
    values[(values > 0) & cells(trees.conifers.mask(box, west, south, size))[:, :, 0, 0]] |= 128
    edge = MARGIN // CELL
    values = values[edge:-edge, edge:-edge]
    return np.count_nonzero(values), write_packed(f"canopy/{tile[0]}_{tile[1]}.tile", values)


if __name__ == "__main__":
    with ProcessPoolExecutor(6, initializer=load) as pool:
        counts, sizes = zip(*pool.map(make_tile, TILES, chunksize=4))
    print(f"{sum(counts) * CELL**2 / 1e6:.1f} km² of crowns, {sum(sizes) / 1e6:.1f} MB, largest {max(sizes)}")
