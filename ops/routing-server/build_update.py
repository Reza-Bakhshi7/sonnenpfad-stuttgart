"""Pack the routing service into one file that updates it on the server.

  python ops/routing-server/build_update.py    writes build/update_routing_server.py

Running this changes nothing on the server; docs/routing-server.md describes the update itself.
"""

import base64
import json
import re
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "services/profile-api-v1"
TEMPLATE = Path(__file__).with_name("update.template.py")
OUTPUT = ROOT / "build/update_routing_server.py"
NAMES = [
    "app.py",
    "test_adapter.py",
    "smoke_v2.py",
    "README.md",
    "profile_api.py",
    "routing_core.py",
    "sonnenpfad_profile_rules.py",
    "gap_supplement.json",
    "engine.py",
    "test_engine.py",
    "test_rules.py",
    "poi_points.json",
    "shadows.py",
    "test_shadows.py",
    "shade_fixture.json",
    "shade_tiles.zip",
]


def main():
    content = {name: base64.b64encode((SOURCE / name).read_bytes()).decode() for name in NAMES}
    packed = base64.b64encode(zlib.compress(json.dumps(content, sort_keys=True).encode(), 9)).decode()
    version = re.search(r'^VERSION = "([^"]+)"', (SOURCE / "app.py").read_text(encoding="utf-8"), re.M).group(
        1
    )
    output = (
        TEMPLATE.read_text(encoding="utf-8")
        .replace("__PAYLOAD_BASE64__", packed)
        .replace("__FILE_NAMES__", " ".join(NAMES))
        .replace("__API_VERSION__", version)
    )
    compile(output, str(OUTPUT), "exec")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(output, encoding="utf-8", newline="\n")
    print(str(OUTPUT))


if __name__ == "__main__":
    main()
