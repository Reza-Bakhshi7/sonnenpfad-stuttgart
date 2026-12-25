"""Step 4: the aerial photo of the roofs (DOP20).

Output public/city3d/roofs/<tile>_<0..3>.avif, a quarter of a tile (south-west, south-east,
north-west, north-east) plus 12 m on each side, 0.4 m per pixel. Only roofs are kept: the rest
is filled with the mean colour, which leaves about a fifth of the file size.
"""

import io
import pickle
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import shapely
from common import CACHE, OUT, TILES, X0, Y1, raster, write
from PIL import Image, ImageDraw

PIXEL = 0.4
MARGIN = 12
SIDE = round((500 + 2 * MARGIN) / PIXEL)


def load_footprints():
    global footprints, index
    footprints = np.array([f[2] for f in pickle.loads((CACHE / "footprints.pkl").read_bytes())], object)
    index = shapely.STRtree(footprints)


def make_quarter(job):
    (column, row), quarter = job
    west = column * 1000 + quarter % 2 * 500 - MARGIN
    north = row * 1000 + quarter // 2 * 500 + 500 + MARGIN
    nearby = index.query(shapely.box(west, north - SIDE * PIXEL, west + SIDE * PIXEL, north))
    if not len(nearby):
        return 0
    mask = Image.new("L", (SIDE, SIDE))
    draw = ImageDraw.Draw(mask)
    for footprint in footprints[nearby]:
        grown = footprint.buffer(1.2, join_style="mitre")  # eaves
        for part in getattr(grown, "geoms", [grown]):
            outline = shapely.get_coordinates(part.exterior)
            draw.polygon([((x - west) / PIXEL, (north - y) / PIXEL) for x, y in outline], fill=255)
    mask = np.asarray(mask, bool)

    photo = raster("dop", np.uint8, PIXEL, 3)
    top, left = round((Y1 - north) / PIXEL), round((west - X0) / PIXEL)
    image = np.full((SIDE, SIDE, 3), 128, np.uint8)
    rows = slice(max(top, 0), min(top + SIDE, photo.shape[0]))
    columns = slice(max(left, 0), min(left + SIDE, photo.shape[1]))
    image[rows.start - top : rows.stop - top, columns.start - left : columns.stop - left] = photo[
        rows, columns
    ]
    if not mask.any():
        return 0
    image[~mask] = image[mask].mean(0)

    buffer = io.BytesIO()
    Image.fromarray(image).save(buffer, "AVIF", quality=46, speed=5, subsampling="4:2:0")
    return write(f"roofs/{column}_{row}_{quarter}.avif", buffer.getvalue())


if __name__ == "__main__":
    (OUT / "roofs").mkdir(parents=True, exist_ok=True)
    jobs = [(tile, quarter) for tile in TILES for quarter in range(4)]
    with ProcessPoolExecutor(6, initializer=load_footprints) as pool:
        sizes = [size for size in pool.map(make_quarter, jobs, chunksize=4) if size]
    print(f"{len(sizes)} pictures, {sum(sizes) / 1e6:.1f} MB, largest {max(sizes) / 1e3:.0f} kB")
