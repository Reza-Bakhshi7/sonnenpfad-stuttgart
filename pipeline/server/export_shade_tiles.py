"""Pack buildings and tree crowns for the shadow model of the routing server.

python pipeline/server/export_shade_tiles.py    writes services/profile-api-v1/shade_tiles.zip
"""

import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CITY = ROOT / "data/city"
CANOPY = ROOT / "public/city3d/canopy"
OUTPUT = ROOT / "services/profile-api-v1/shade_tiles.zip"
DATE = (2026, 1, 1, 0, 0, 0)  # fixed, so that the same data gives the same file


def main():
    manifest = json.loads((CITY / "manifest.json").read_text(encoding="utf-8"))
    meta = {key: manifest[key] for key in ("origin", "scale", "grid", "sourceDate", "tiles")}
    with zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        archive.writestr(zipfile.ZipInfo("meta.json", DATE), json.dumps(meta))
        for key in manifest["tiles"]:
            shade = json.loads((CITY / f"shade/{key}.json").read_text(encoding="utf-8"))
            data = json.dumps({"buildings": shade["buildings"]}, separators=(",", ":"))
            archive.writestr(zipfile.ZipInfo(f"{key}.json", DATE), data, zipfile.ZIP_DEFLATED)
            archive.writestr(zipfile.ZipInfo(f"{key}.tile", DATE), (CANOPY / f"{key}.tile").read_bytes())
    print(f"{len(manifest['tiles'])} tiles, {OUTPUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
