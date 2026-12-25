"""Step 3: single trees from the 1 m surface model (nDOM1), coloured from the aerial photo.

A tree is a local maximum of the smoothed height above ground outside buildings and water.
Outside forests it also has to be green in the aerial photo, so that lamp posts, cranes and
buses do not become trees. Conifers are only known where OpenStreetMap has the leaf type.

Input  cache/osm_polys.gpkg  land use polygons, `ogr2ogr` from an OpenStreetMap extract
Output public/city3d/trees/<tile>.tile: uint32 count, then columns
       x, y (uint16, tile width / 65535), ground (uint16, 0.1 m above 150 m), colour (RGB565),
       height (uint8, 0.25 m), crown radius (uint8, 0.1 m), conifer (uint8)
"""

import pickle
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import pyogrio
import shapely
from common import CACHE, TILES, X0, Y1, lonlat_to_local, raster, write_packed
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, maximum_filter

ZERO = 150.0
MARGIN = 12  # metres around the tile, so that crowns on the edge are found once
MIN_HEIGHT = 2.6
LAND_USE = "landuse='forest' OR natural='wood' OR natural='water'"


def rasterize(polygons, west, south, size, grow=0.0):
    """Mask with 1 m cells, row 0 is the northern edge."""
    image = Image.new("L", (size, size))
    draw = ImageDraw.Draw(image)
    pixels = lambda ring: [(x - west, size - (y - south)) for x, y in shapely.get_coordinates(ring)]
    for polygon in polygons:
        if grow:
            polygon = polygon.buffer(grow, quad_segs=1)
        for part in getattr(polygon, "geoms", [polygon]):
            if part.geom_type != "Polygon" or part.is_empty:
                continue
            draw.polygon(pixels(part.exterior), fill=1)
            for hole in part.interiors:
                draw.polygon(pixels(hole), fill=0)
    return np.asarray(image, bool)


class Areas:
    """Polygons with a spatial index."""

    def __init__(self, polygons):
        self.polygons = np.array(polygons, object)
        self.index = shapely.STRtree(self.polygons)

    def mask(self, box, west, south, size, grow=0.0):
        return rasterize(self.polygons[self.index.query(box)], west, south, size, grow)


def load_areas():
    global houses, forest, conifers, water
    footprints = pickle.loads((CACHE / "footprints.pkl").read_bytes())
    houses = Areas([polygon for _, facade, polygon in footprints if facade != 7])  # not under canopies
    table = pyogrio.read_dataframe(CACHE / "osm_polys.gpkg", where=LAND_USE)
    local = shapely.transform(
        table.geometry.values, lambda c: np.column_stack(lonlat_to_local(c[:, 0], c[:, 1]))
    )
    is_water = (table.natural == "water").values
    needles = table.other_tags.fillna("").str.contains('"leaf_type"=>"needleleaved"', regex=False).values
    water = Areas(local[is_water])
    forest = Areas(local[~is_water])
    conifers = Areas(local[~is_water & needles])


def find_trees(tile):
    west, south = tile[0] * 1000, tile[1] * 1000
    heights, photo = raster("ndom", np.float32), raster("dop", np.uint8, 0.4, 3)
    margin, size = MARGIN, 1000 + 2 * MARGIN
    top, left = Y1 - south - 1000 - margin, west - X0 - margin
    if top < 0 or left < 0 or top + size > heights.shape[0] or left + size > heights.shape[1]:
        margin, size = 0, 1000
        top, left = Y1 - south - 1000, west - X0
    height = np.nan_to_num(np.clip(heights[top : top + size, left : left + size], 0, 60))

    frame = (west - margin, south - margin, size)
    box = shapely.box(frame[0], frame[1], frame[0] + size, frame[1] + size)
    blocked = houses.mask(box, *frame, grow=0.8) | water.mask(box, *frame)
    in_forest = forest.mask(box, *frame)

    # The search window grows with the height: 5 m for street trees, 7 m for tall crowns.
    smooth = gaussian_filter(np.where(blocked, 0, height), 1.1)
    peak = np.where(smooth > 14, smooth >= maximum_filter(smooth, 7), smooth >= maximum_filter(smooth, 5))
    row, column = np.nonzero(peak & (smooth > MIN_HEIGHT) & ~blocked)
    inside = (row >= margin) & (row < margin + 1000) & (column >= margin) & (column < margin + 1000)
    row, column = row[inside], column[inside]
    x, y = frame[0] + column + 0.5, frame[1] + size - row - 0.5

    photo_row, photo_column = ((Y1 - y) / 0.4).astype(int), ((x - X0) / 0.4).astype(int)
    samples = [
        photo[
            np.clip(photo_row + a, 0, photo.shape[0] - 1),
            np.clip(photo_column + b, 0, photo.shape[1] - 1),
        ]
        for a in (-3, 0, 3)
        for b in (-3, 0, 3)
    ]
    colour = np.mean(samples, axis=0)
    green = 2 * colour[:, 1] - colour[:, 0] - colour[:, 2] > 6
    keep = in_forest[row, column] | green
    row, column, x, y, colour = row[keep], column[keep], x[keep], y[keep], colour[keep]
    order = np.lexsort((x, y // 40))  # neighbours next to each other compress better
    return tuple(values[order] for values in (x, y, colour, height[row, column], in_forest[row, column]))


def make_tile(tile):
    west, south = tile[0] * 1000, tile[1] * 1000
    x, y, colour, height, in_forest = find_trees(tile)
    height = height.clip(3)
    # The width of a crown is estimated from the height; free-standing trees grow wider.
    variation = np.random.default_rng(abs(west + tile[1])).uniform(0.85, 1.15, len(height))
    free = np.clip(1.0 + 0.23 * height, 1.4, 7)
    radius = np.where(in_forest, np.clip(0.9 + 0.16 * height, 1.2, 5), free) * variation
    points = shapely.points(x, y)
    conifer = np.zeros(len(x), np.uint8)
    conifer[conifers.index.query(points, predicate="within")[0]] = 1
    terrain = raster("dgm", np.float32)
    ground = terrain[np.minimum((Y1 - y).astype(int), terrain.shape[0] - 1), (x - X0).astype(int)]
    rgb = colour.astype(np.uint16)
    size = write_packed(
        f"trees/{tile[0]}_{tile[1]}.tile",
        np.array([len(x)], "<u4"),
        np.round((x - west) / 1000 * 65535).astype("<u2"),
        np.round((y - south) / 1000 * 65535).astype("<u2"),
        np.round((ground - ZERO).clip(0) * 10).astype("<u2"),
        (rgb[:, 0] >> 3 << 11 | rgb[:, 1] >> 2 << 5 | rgb[:, 2] >> 3).astype("<u2"),
        np.round(height * 4).clip(0, 255).astype(np.uint8),
        np.round(radius * 10).astype(np.uint8),
        conifer,
    )
    return len(x), size


if __name__ == "__main__":
    with ProcessPoolExecutor(8, initializer=load_areas) as pool:
        counts, sizes = zip(*pool.map(make_tile, TILES))
    print(f"{sum(counts)} trees, {sum(sizes) / 1e6:.1f} MB")
