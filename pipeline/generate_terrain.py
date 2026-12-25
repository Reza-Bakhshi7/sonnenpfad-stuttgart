"""Step 3: hills for the 3D map (public/dem, Terrain-RGB tiles).

The atlas has no terrain model, only heights at the ends of its paths, measured in the DGM1 of the
state survey office. This script draws a smooth surface through them: good for looking at, not for
surveying, and not used for shade or routes.
"""

from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
ZOOMS = (12, 13, 14)
TILE_SIZE = 256


def lonlat_to_world_pixel(lon: np.ndarray, lat: np.ndarray, zoom: int):
    size = TILE_SIZE * 2**zoom
    x = (lon + 180.0) / 360.0 * size
    clipped = np.clip(lat, -85.05112878, 85.05112878)
    sin_lat = np.sin(np.radians(clipped))
    y = (0.5 - np.log((1 + sin_lat) / (1 - sin_lat)) / (4 * np.pi)) * size
    return x, y


def tile_range(bounds, zoom: int):
    west, south, east, north = bounds
    xs, ys = lonlat_to_world_pixel(np.array([west, east]), np.array([north, south]), zoom)
    maximum = 2**zoom - 1
    return (
        max(0, int(math.floor(xs.min() / TILE_SIZE)) - 1),
        min(maximum, int(math.floor(xs.max() / TILE_SIZE)) + 1),
        max(0, int(math.floor(ys.min() / TILE_SIZE)) - 1),
        min(maximum, int(math.floor(ys.max() / TILE_SIZE)) + 1),
    )


def elevation_points(heights):
    """Mean height per point; paths that meet there bring one value each."""
    samples = defaultdict(list)
    for x, y, z in heights["samples"]:
        samples[(x, y)].append(z)
    xy = np.array(list(samples))
    lon, lat = (heights["origin"] + xy / heights["scale"]).T
    return lon, lat, np.array([sum(z) / len(z) for z in samples.values()], dtype=np.float32)


def interpolate_surface(lon, lat, elevation, zoom: int, bounds):
    min_x, max_x, min_y, max_y = tile_range(bounds, zoom)
    source_x, source_y = lonlat_to_world_pixel(lon, lat, zoom)
    tree = cKDTree(np.column_stack((source_x, source_y)))

    width = (max_x - min_x + 1) * TILE_SIZE
    height = (max_y - min_y + 1) * TILE_SIZE
    surface = np.empty((height, width), dtype=np.float32)
    x_coords = min_x * TILE_SIZE + np.arange(width, dtype=np.float32) + 0.5

    batch_rows = 128
    for row in range(0, height, batch_rows):
        count = min(batch_rows, height - row)
        y_coords = min_y * TILE_SIZE + np.arange(row, row + count, dtype=np.float32) + 0.5
        grid_x, grid_y = np.meshgrid(x_coords, y_coords)
        query = np.column_stack((grid_x.ravel(), grid_y.ravel()))
        distances, indices = tree.query(query, k=8)
        distances = np.maximum(distances, 0.35)
        weights = 1.0 / distances**2
        values = (elevation[indices] * weights).sum(axis=1) / weights.sum(axis=1)
        surface[row : row + count] = values.reshape(count, width)

    # Remove tiny artefacts from irregularly spaced street samples while
    # preserving Stuttgart's broad valley and hillside structure.
    surface = gaussian_filter(surface, sigma=2.0, mode="nearest")
    return surface, (min_x, max_x, min_y, max_y)


def terrain_rgb(surface: np.ndarray):
    encoded = np.clip(np.rint((surface + 10000.0) * 10.0), 0, 16777215).astype(np.uint32)
    return np.stack(((encoded >> 16) & 255, (encoded >> 8) & 255, encoded & 255), axis=-1).astype(np.uint8)


def main():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--heights", type=Path, default=ROOT / "build/heights.json")
    parser.add_argument("--output", type=Path, default=ROOT / "public/dem")
    args = parser.parse_args()
    heights = json.loads(args.heights.read_text(encoding="utf-8"))
    view_bounds, output = heights["bounds"], args.output
    lon, lat, elevation = elevation_points(heights)
    output.mkdir(parents=True, exist_ok=True)

    summary = {
        "encoding": "mapbox",
        "tileSize": TILE_SIZE,
        "minzoom": min(ZOOMS),
        "maxzoom": max(ZOOMS),
        "bounds": list(view_bounds),
        "samples": int(elevation.size),
        "minElevation": round(float(elevation.min()), 1),
        "maxElevation": round(float(elevation.max()), 1),
        "method": "8-neighbour inverse-distance interpolation of network endpoint elevations",
        "tiles": {},
    }

    for zoom in ZOOMS:
        surface, (min_x, max_x, min_y, max_y) = interpolate_surface(lon, lat, elevation, zoom, view_bounds)
        rgb = terrain_rgb(surface)
        count = 0
        for tile_y in range(min_y, max_y + 1):
            for tile_x in range(min_x, max_x + 1):
                x0 = (tile_x - min_x) * TILE_SIZE
                y0 = (tile_y - min_y) * TILE_SIZE
                path = output / str(zoom) / str(tile_x) / f"{tile_y}.png"
                path.parent.mkdir(parents=True, exist_ok=True)
                Image.fromarray(rgb[y0 : y0 + TILE_SIZE, x0 : x0 + TILE_SIZE], "RGB").save(
                    path, optimize=True
                )
                count += 1
        summary["tiles"][str(zoom)] = {
            "count": count,
            "range": [min_x, max_x, min_y, max_y],
        }
        print(f"z{zoom}: {count} tiles ({rgb.shape[1]} x {rgb.shape[0]} pixels)")

    (output / "metadata.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(f"{elevation.size} elevation samples, {elevation.min():.1f}–{elevation.max():.1f} m")


if __name__ == "__main__":
    main()
