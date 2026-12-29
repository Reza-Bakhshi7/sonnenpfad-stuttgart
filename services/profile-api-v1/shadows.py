"""Shadow model of the browser (src/engine/shadows.js).

Same sun formula, same obstacles (city shade tiles), same 4 m edge sampling, in the app's
local metre frame. A building's browser shadow (roof projection plus swept walls) is the
footprint swept along the shadow vector, so a point is shaded exactly when the segment from
it towards the sun, of length height * cot(altitude), meets the footprint.
"""

import json
import math
import threading
import zlib

import numpy as np
import shapely

RAD = math.pi / 180


def sun_position(epoch_ms, lat=48.777, lon=9.18):
    jd = epoch_ms / 86400000 + 2440587.5
    n = jd - 2451545
    L = math.fmod(280.46 + 0.9856474 * n, 360)
    g = (357.528 + 0.9856003 * n) * RAD
    lam = (L + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g)) * RAD
    eps = (23.439 - 0.0000004 * n) * RAD
    ra = math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam))
    dec = math.asin(math.sin(eps) * math.sin(lam))
    gmst = (280.46061837 + 360.98564736629 * n) * RAD
    H = gmst + lon * RAD - ra
    phi = lat * RAD
    altitude = math.asin(math.sin(phi) * math.sin(dec) + math.cos(phi) * math.cos(dec) * math.cos(H))
    azimuth = math.fmod(
        math.atan2(math.sin(H), math.cos(H) * math.sin(phi) - math.tan(dec) * math.cos(phi))
        + math.pi
        + 2 * math.pi,
        2 * math.pi,
    )
    return altitude / RAD, azimuth / RAD


class Crowns:
    """Heights of the tree crowns on a 2 m grid (pipeline/city3d/canopy.py), joined from tiles of 1 km.

    A cell holds the height in metres, plus 128 for conifers. A crown begins at a quarter of its height.
    """

    CELL, CELLS, CONIFER, BASE, REACH = 2, 500, 128, 0.25, 300
    BORDER = 300  # empty cells around the tiles, so that no ray leaves the grid
    BLOCK = 20  # cells

    def __init__(self, tiles):
        keys = [tuple(map(int, key.split("_"))) for key in tiles]
        west, north = min(x for x, _ in keys), max(y for _, y in keys) + 1
        columns, rows = max(x for x, _ in keys) + 1 - west, north - min(y for _, y in keys)
        n = self.CELLS
        self.left, self.top = west * n - self.BORDER, north * n + self.BORDER
        self.grid = np.zeros((rows * n + 2 * self.BORDER, columns * n + 2 * self.BORDER), np.uint8)
        for (x, y), tile in zip(keys, tiles.values()):
            row, column = self.top - (y + 1) * n, x * n - self.left
            self.grid[row : row + n, column : column + n] = np.frombuffer(tile, np.uint8).reshape(n, n)
        self.tallest = int((self.grid % self.CONIFER).max())
        # Blocks with a conifer in them or next to them
        b = self.BLOCK
        blocks = (self.grid >= self.CONIFER).reshape(len(self.grid) // b, b, -1, b).any(axis=(1, 3))
        self.conifers = np.zeros_like(blocks)
        for y, x in np.ndindex(3, 3):
            self.conifers |= np.roll(blocks, (y - 1, x - 1), axis=(0, 1))

    def shade(self, points, altitude, azimuth, leaf_on=True):
        """Boolean per point: a crown stands between it and the sun."""
        hit = np.zeros(len(points), dtype=bool)
        if altitude <= 2:
            return hit
        rise = self.CELL * math.tan(altitude * RAD)
        right, down = math.sin(azimuth * RAD), -math.cos(azimuth * RAD)
        column = points[:, 0] / self.CELL - self.left
        row = self.top - points[:, 1] / self.CELL
        width, heights, lowest = self.grid.shape[1], self.grid.ravel(), 1 if leaf_on else self.CONIFER
        still_open, steps = np.arange(len(points)), min(self.REACH / self.CELL, self.tallest / rise)
        if not leaf_on:  # bare trees give no shade, and conifers are rare
            near = np.zeros(len(points), dtype=bool)
            for i in np.arange(0, steps + self.BLOCK, self.BLOCK):
                block = [
                    ((at + i * way) / self.BLOCK).astype(np.int32)
                    for at, way in ((row, down), (column, right))
                ]
                near |= self.conifers[block[0], block[1]]
            still_open, column, row = still_open[near], column[near], row[near]
        i = 0.5
        while i < steps and len(still_open):
            cell = (row + i * down).astype(np.int32) * width + (column + i * right).astype(np.int32)
            value = heights.take(cell, mode="clip")
            crown = np.flatnonzero(value >= lowest)
            height = value[crown] % self.CONIFER
            found = crown[(i * rise < height) & (i * rise >= height * self.BASE)]
            if len(found):
                hit[still_open[found]] = True
                keep = np.ones(len(still_open), dtype=bool)
                keep[found] = False
                still_open, column, row = still_open[keep], column[keep], row[keep]
            i += 1
        return hit


class Footprints:
    """Building footprints of a set of shade tiles."""

    def __init__(self, buildings=(), polygons=None, heights=None):
        if polygons is None:
            polygons, heights = [], []
            for b in buildings:
                rings = b["r"]
                polygon = shapely.Polygon(rings[0], rings[1:])
                if not polygon.is_valid:
                    polygon = shapely.make_valid(polygon)
                polygons.append(polygon)
                heights.append(float(b["h"]))
        self.polygons = np.array(polygons, dtype=object)
        self.heights = np.array(heights, dtype=float)
        shapely.prepare(self.polygons)

    @classmethod
    def combine(cls, parts):
        parts = [p for p in parts if len(p.polygons)]
        if not parts:
            return cls()
        return cls(
            polygons=np.concatenate([p.polygons for p in parts]),
            heights=np.concatenate([p.heights for p in parts]),
        )


class ShadeTiles:
    """Shade tiles from shade_tiles.zip, parsed on demand (pipeline/server/export_shade_tiles.py)."""

    def __init__(self, path):
        import zipfile

        self.archive = zipfile.ZipFile(path)
        self.meta = json.loads(self.archive.read("meta.json"))
        self.available = set(self.meta["tiles"])
        self.crowns = Crowns(
            {key: zlib.decompress(self.archive.read(key + ".tile"), -15) for key in self.meta["tiles"]}
        )
        self.cache = {}
        self.lock = threading.Lock()  # concurrent routes share the archive and cache

    def tile(self, key):
        with self.lock:
            if key not in self.cache:
                data = json.loads(self.archive.read(key + ".json"))
                self.cache[key] = Footprints(data["buildings"])
            return self.cache[key]

    def local(self, lon, lat):
        origin, scale = self.meta["origin"], self.meta["scale"]
        return (np.asarray(lon) - origin[0]) * scale[0], (np.asarray(lat) - origin[1]) * scale[1]


def bounds_of(polygons, turn):
    """Lower and upper corner of every polygon in the turned frame."""
    xy, owner = shapely.get_coordinates(polygons, return_index=True)
    first = np.flatnonzero(np.diff(owner, prepend=-1))
    xy = turn(xy)
    return np.minimum.reduceat(xy, first), np.maximum.reduceat(xy, first)


def shaded_points(points, owners, footprints, altitude, azimuth):
    """Boolean per sample point: inside the shadow of a building.

    `owners` (ascending) names the edge of each point. Whole edges are matched with the bounding
    boxes of the shadows first, in a frame turned towards the sun, where those boxes are tight.
    Only the few remaining pairs need the exact test.
    """
    hit = np.zeros(len(points), dtype=bool)
    if altitude <= 2 or not len(points):
        return hit
    a, t = azimuth * RAD, 1 / math.tan(altitude * RAD)
    sun = np.array([math.sin(a), math.cos(a)])

    def turn(xy):
        return np.column_stack([xy @ sun, xy @ np.array([sun[1], -sun[0]])])

    turned = turn(points)
    first = np.flatnonzero(np.diff(owners, prepend=-1))
    counts = np.diff(first, append=len(points))
    edges = shapely.box(*np.minimum.reduceat(turned, first).T, *np.maximum.reduceat(turned, first).T)

    def near(low, high):
        """(point, box) pairs with the point inside the box."""
        low, high = low - 1e-6, high + 1e-6  # rounding must not lose a point on the border
        edge, box = shapely.STRtree(shapely.box(*low.T, *high.T)).query(edges)
        n = counts[edge]
        point, box = np.repeat(first[edge], n) + repeat_ranges(n), np.repeat(box, n)
        inside = ((turned[point] >= low[box]) & (turned[point] <= high[box])).all(axis=1)
        return point[inside], box[inside]

    if len(footprints.polygons):
        reach = footprints.heights * t
        low, high = bounds_of(footprints.polygons, turn)
        low[:, 0] -= reach
        point, building = near(low, high)
        towards_sun = points[point] + sun * reach[building, None]
        lines = shapely.linestrings(np.stack([points[point], towards_sun], axis=1))
        # The prepared geometry has to come first, otherwise the test is several times slower.
        hit[point[shapely.intersects(footprints.polygons[building], lines)]] = True
    return hit


def repeat_ranges(counts):
    """0..count-1 for every count, concatenated."""
    return np.arange(counts.sum()) - np.repeat(np.cumsum(counts) - counts, counts)


def sample_edges(coords, offsets, edges):
    """4 m samples (edgeShades in src/engine/shadows.js) for the given edges: points, weights, position of the owning edge."""
    edges = np.asarray(edges, dtype=int)
    starts, counts = offsets[edges], offsets[edges + 1] - offsets[edges] - 1
    counts = np.maximum(counts, 0)
    segment_owner = np.repeat(np.arange(len(edges)), counts)
    first = np.repeat(starts, counts) + repeat_ranges(counts)
    a, b = coords[first], coords[first + 1]
    length = np.hypot(*(b - a).T)
    n = np.maximum(1, np.ceil(length / 4)).astype(int)
    segment = np.repeat(np.arange(len(length)), n)
    f = (repeat_ranges(n) + 0.5) / n[segment]
    points = a[segment] + (b[segment] - a[segment]) * f[:, None]
    return points, (length / n)[segment], segment_owner[segment]


def edge_shades(coords, offsets, edges, covered, footprints, crowns, altitude, azimuth, leaf_on=True):
    """Shaded length fraction per edge, like edgeShades (covered edges and night count as 1)."""
    edges = np.asarray(edges, dtype=int)
    if altitude <= 0:
        return np.ones(len(edges))
    points, weights, owners = sample_edges(coords, offsets, edges)
    hit = crowns.shade(points, altitude, azimuth, leaf_on)
    rest = np.flatnonzero(~hit)
    hit[rest] = shaded_points(points[rest], owners[rest], footprints, altitude, azimuth)
    total = np.bincount(owners, weights, minlength=len(edges))
    shaded = np.bincount(owners, weights * hit, minlength=len(edges))
    fraction = np.divide(shaded, total, out=np.zeros(len(edges)), where=total > 0)
    return np.where(np.asarray(covered)[edges], 1.0, fraction)


def corridor_tiles(a, b, grid, available, padding=2):
    """Tile keys along start->end with padding, as app.source.mjs routeTileKeys (local metres)."""
    distance = math.hypot(b[0] - a[0], b[1] - a[1])
    steps = max(1, math.ceil(distance / (grid * 0.65)))
    keys = []
    for i in range(steps + 1):
        f = i / steps
        x, y = math.floor((a[0] + (b[0] - a[0]) * f) / grid), math.floor((a[1] + (b[1] - a[1]) * f) / grid)
        for dx in range(-padding, padding + 1):
            for dy in range(-padding, padding + 1):
                key = f"{x + dx}_{y + dy}"
                if key in available and key not in keys:
                    keys.append(key)
    return keys
