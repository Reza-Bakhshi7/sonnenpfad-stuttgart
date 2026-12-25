"""Frame, rasters and file format shared by the steps of the 3D city.

Everything uses the local metre frame of data/city: x east, y north, origin 9.18 E 48.777 N,
cut into the same 1 km tiles. The raw data of the state survey office is too large for the
repository; CITY3D_WORK names the folder that holds it (see README.md in this folder).
"""

import json
import os
import zlib
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[2]
WORK = Path(os.environ.get("CITY3D_WORK", REPO / "work/city3d"))
RAW, GRID, CACHE = WORK / "raw", WORK / "grid", WORK / "cache"
OUT = REPO / "public/city3d"

MANIFEST = json.loads((REPO / "data/city/manifest.json").read_text(encoding="utf-8"))
ORIGIN, SCALE = MANIFEST["origin"], MANIFEST["scale"]
TILES = sorted(tuple(map(int, key.split("_"))) for key in MANIFEST["tiles"])

# Extent of the rasters in local metres
X0, X1, Y0, Y1 = -11000, 10000, -10000, 10000

_from_utm = None


def lonlat_to_local(lon, lat):
    return (np.asarray(lon) - ORIGIN[0]) * SCALE[0], (np.asarray(lat) - ORIGIN[1]) * SCALE[1]


def utm_to_local(x, y):
    global _from_utm
    if _from_utm is None:
        from pyproj import Transformer

        _from_utm = Transformer.from_crs(25832, 4326, always_xy=True)
    return lonlat_to_local(*_from_utm.transform(np.asarray(x, float), np.asarray(y, float)))


def raster(name, dtype, resolution=1.0, bands=1):
    """Raster of the whole city made by rasters.py; row 0 is the northern edge."""
    width, height = round((X1 - X0) / resolution), round((Y1 - Y0) / resolution)
    shape = (height, width, bands) if bands > 1 else (height, width)
    return np.memmap(GRID / f"{name}.bin", dtype=dtype, mode="r", shape=shape)


def write(path, data):
    file = OUT / path
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_bytes(data)
    return len(data)


def write_packed(path, *columns):
    """Columns of numbers one after the other, raw deflate (DecompressionStream in the browser)."""
    packer = zlib.compressobj(9, zlib.DEFLATED, -15)
    raw = b"".join(np.ascontiguousarray(column).tobytes() for column in columns)
    return write(path, packer.compress(raw) + packer.flush())
