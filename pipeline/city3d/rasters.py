"""Step 1: bring terrain, surface heights and aerial photo onto the local metre grid.

Input  raw/dgm1.vrt    digital terrain model DGM1
       raw/ndom1/*.zip normalised surface model nDOM1 (height above ground)
       raw/dop20.tif   digital orthophotos DOP20
Output grid/dgm.bin, grid/ndom.bin (1 m), grid/dop.bin (0.4 m, RGB)
Needs GDAL on the PATH.
"""

import subprocess
import zipfile

from common import GRID, ORIGIN, RAW, SCALE, X0, X1, Y0, Y1


def warp(source, name, resolution, dtype, resampling, *options):
    target = GRID / f"{name}.bin"
    if target.exists():
        return
    extent = [
        ORIGIN[0] + X0 / SCALE[0],
        ORIGIN[1] + Y0 / SCALE[1],
        ORIGIN[0] + X1 / SCALE[0],
        ORIGIN[1] + Y1 / SCALE[1],
    ]
    size = [round((X1 - X0) / resolution), round((Y1 - Y0) / resolution)]
    command = ["gdalwarp", "-q", "-multi", "-wo", "NUM_THREADS=ALL_CPUS", "-wm", "2048"]
    command += ["-t_srs", "EPSG:4326", "-te", *extent, "-ts", *size, "-r", resampling]
    command += ["-ot", dtype, "-of", "ENVI", *options, source, target]
    subprocess.run([str(part) for part in command], check=True)


def surface_model():
    """One virtual raster over all tiles inside the ZIP files."""
    vrt, listing = GRID / "ndom.vrt", GRID / "ndom.txt"
    if not vrt.exists():
        tiles = [
            f"/vsizip/{archive.as_posix()}/{name}"
            for archive in sorted((RAW / "ndom1").glob("*.zip"))
            for name in zipfile.ZipFile(archive).namelist()
            if name.endswith(".tif")
        ]
        listing.write_text("\n".join(tiles))
        command = ["gdalbuildvrt", "-q", "-a_srs", "EPSG:25832", "-allow_projection_difference"]
        subprocess.run([*command, "-input_file_list", str(listing), str(vrt)], check=True)
    return vrt


if __name__ == "__main__":
    GRID.mkdir(parents=True, exist_ok=True)
    warp(RAW / "dgm1.vrt", "dgm", 1, "Float32", "bilinear", "-dstnodata", "-9999")
    warp(surface_model(), "ndom", 1, "Float32", "bilinear", "-dstnodata", "-9999")
    warp(RAW / "dop20.tif", "dop", 0.4, "Byte", "average", "-co", "INTERLEAVE=BIP")
