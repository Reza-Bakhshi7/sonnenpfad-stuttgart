"""Step 2: ground of the 3D map from the terrain model DGM1, on which buildings and trees stand too.

Output public/dem  Terrain-RGB tiles. Only for looking at: shade and routes do not use them.
Needs GDAL on the PATH.
"""

import math
import subprocess

import numpy as np
from common import GRID, MANIFEST, REPO
from PIL import Image
from scipy.ndimage import binary_erosion, distance_transform_edt, gaussian_filter

OUT = REPO / "public/dem"
ZOOMS = (12, 13, 14)
SIZE = 256
HALF_WORLD = 20037508.342789244  # metres in the projection of the map
LOWEST = 100.0  # metres above sea level; the model is empty outside the city


def tile_range(zoom):
    """First and last column and row, with one tile around the city."""
    west, south, east, north = MANIFEST["bounds"]
    column = lambda lon: math.floor((lon + 180) / 360 * 2**zoom)
    row = lambda lat: math.floor((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**zoom)
    return column(west) - 1, column(east) + 1, row(north) - 1, row(south) + 1


def mean_heights(zoom, first_column, last_column, first_row, last_row):
    """Mean height of the terrain model in every pixel; around the city the height at its limits."""
    tile = 2 * HALF_WORLD / 2**zoom
    size = (last_column - first_column + 1) * SIZE, (last_row - first_row + 1) * SIZE
    west, north = first_column * tile - HALF_WORLD, HALF_WORLD - first_row * tile
    east, south = (last_column + 1) * tile - HALF_WORLD, HALF_WORLD - (last_row + 1) * tile
    target = GRID / f"dem{zoom}.bin"
    command = ["gdalwarp", "-q", "-overwrite", "-t_srs", "EPSG:3857", "-te", west, south, east, north]
    command += ["-ts", *size, "-r", "average", "-of", "ENVI", GRID / "dgm.bin", target]
    subprocess.run([str(part) for part in command], check=True)
    heights = np.fromfile(target, np.float32).reshape(size[::-1])
    # Pixels at the limits mix heights with emptiness.
    empty = ~binary_erosion(heights >= LOWEST, iterations=2)
    nearest = distance_transform_edt(empty, return_distances=False, return_indices=True)
    heights = heights[tuple(nearest)]
    return np.where(empty, gaussian_filter(heights, 8), heights)


def terrain_rgb(heights):
    value = np.rint((heights + 10000) * 10).astype(np.uint32)
    return np.stack([value >> 16, value >> 8 & 255, value & 255], axis=-1).astype(np.uint8)


def main():
    for zoom in ZOOMS:
        limits = tile_range(zoom)
        picture = terrain_rgb(mean_heights(zoom, *limits))
        for column in range(limits[0], limits[1] + 1):
            folder = OUT / str(zoom) / str(column)
            folder.mkdir(parents=True, exist_ok=True)
            for row in range(limits[2], limits[3] + 1):
                x, y = (column - limits[0]) * SIZE, (row - limits[2]) * SIZE
                Image.fromarray(picture[y : y + SIZE, x : x + SIZE]).save(
                    folder / f"{row}.png", optimize=True
                )
        print(f"zoom {zoom}: {picture.shape[1]} x {picture.shape[0]} pixels")


if __name__ == "__main__":
    main()
