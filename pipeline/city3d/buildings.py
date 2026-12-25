"""Step 2: 3D building models LoD2 (CityGML) -> compact tiles.

Output public/city3d/buildings/<tile>.tile  walls and roofs of every building of a tile
       public/city3d/overview.tile          one simple block per building for the distance
       cache/footprints.pkl                for the steps after this one

Tile format (little endian): six uint32 (magic, parts, points, faces, indices, buildings), then
columns. Points are stored per building part as differences in units of 2 cm; the browser
expands them to triangles (src/workers/city3d-worker.js).
"""

import pickle
import re
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapely
from common import CACHE, RAW, X0, Y0, Y1, raster, utm_to_local, write_packed
from shapely import STRtree

MAGIC = 0x31444C42
OVERVIEW_MAGIC = 0x31524146
CITY_CODE = "08111000"  # municipality key of Stuttgart
ZERO = 150.0  # lowest height of the tile format, metres above sea level
UNIT = 0.02
MARGIN = 150.0  # how far a building may reach beyond its tile

# Façade types, drawn by src/map/city3d/facade.frag.glsl
HOUSE, SHOPS, OFFICE, FACTORY, PUBLIC, CHURCH, SHED, CANOPY, STONE, HOTEL, OTHER, CAR_PARK = range(12)

# Natural stone buildings which the register lists as offices or shops: Neues Schloss,
# Kunstgebäude, Altes Schloss, Königsbau, Hauptbahnhof.
STONE_ADDRESSES = {
    ("Schloßplatz", "4"),
    ("Schloßplatz", "2"),
    ("Schillerplatz", "6"),
    ("Königstraße", "28"),
    ("Arnulf-Klett-Platz", "2"),
}


def facade_type(function):
    """Façade type from the official building function (AdV code list, 31001_xxxx)."""
    group, _, code = function.partition("_")
    code = int(code) if code.isdigit() else 0
    if (group == "51009" and code in (1610, 1611, 1612)) or group == "53001":
        return CANOPY  # also bridge decks
    if group == "51002" and code == 1251:
        return None  # power pylon
    if group != "31001":
        return OTHER
    if code in (1313, 2463, 2465, 2723, 2523, 2740, 2513, 2512, 2522, 2612, 2620) or 2700 <= code < 2800:
        return SHED
    if code in (3041, 3042, 3043, 3045, 3046, 3047):
        return CHURCH
    if code in (3031, 3030, 3033, 3034, 3012, 3015):
        return STONE
    if code == 2461:
        return CAR_PARK
    if 2070 <= code < 2080:
        return HOTEL
    if 1100 <= code < 1200 or 2310 <= code < 2400 or 2050 <= code < 2060 or 2080 <= code < 2100:
        return SHOPS
    if code in (2010, 2030):
        return SHOPS
    if 1000 <= code < 1400:
        return HOUSE
    if 2020 <= code < 2050 or code in (3010, 3011, 3013, 3014, 3017, 3019):
        return OFFICE
    if 2060 <= code < 2070 or 2100 <= code < 2310 or 2400 <= code < 2700:
        return FACTORY
    if 3000 <= code < 3300:
        return PUBLIC
    return OFFICE if code >= 2000 else HOUSE


BUILDING = re.compile(r'<bldg:Building gml:id="([^"]+)">(.*?)</bldg:Building>', re.S)
PART = re.compile(r"<bldg:BuildingPart [^>]*>(.*?)</bldg:BuildingPart>", re.S)
SURFACE = re.compile(r"<bldg:(Wall|Roof|Ground)Surface [^>]*>(.*?)</bldg:\1Surface>", re.S)
POLYGON = re.compile(r"<gml:Polygon[ >].*?</gml:Polygon>", re.S)
RING = re.compile(r"<gml:posList[^>]*>([^<]+)</gml:posList>")


def first(pattern, text, default=""):
    match = re.search(pattern, text)
    return match.group(1) if match else default


def parse(job):
    """Reads one CityGML file; the result is cached because the files are huge."""
    archive, member = job
    cached = CACHE / "lod2" / f"{Path(member).stem}.pkl"
    if cached.exists():
        return cached
    buildings = []
    for gml_id, body in BUILDING.findall(zipfile.ZipFile(archive).read(member).decode("utf-8")):
        function = first(r"<bldg:function>([^<]+)", body)
        if first(r'Gemeindeschluessel">\s*<gen:value>(\d+)', body) != CITY_CODE:
            continue
        main = PART.sub("", body)
        parts = []
        for part in ([main] if "<bldg:boundedBy>" in main else []) + PART.findall(body):
            faces = []
            for kind, surface in SURFACE.findall(part):
                for polygon in POLYGON.findall(surface):
                    rings = [
                        np.array(ring.split(), float).reshape(-1, 3)[:-1] for ring in RING.findall(polygon)
                    ]
                    if rings and len(rings[0]) > 2:
                        faces.append((kind[0], rings))
            if faces:
                parts.append((int(first(r"<bldg:roofType>(\d+)", part, "0") or 0), faces))
        if parts:
            street = first(r"<xal:ThoroughfareName>([^<]+)", body)
            number = first(r"<xal:ThoroughfareNumber>([^<]+)", body)
            buildings.append((gml_id, function, street, number, parts))
    cached.write_bytes(pickle.dumps(buildings, 5))
    return cached


def load_buildings():
    (CACHE / "lod2").mkdir(parents=True, exist_ok=True)
    jobs = [
        (archive, member)
        for archive in sorted((RAW / "lod2").glob("*.zip"))
        for member in zipfile.ZipFile(archive).namelist()
        if member.endswith(".gml")
    ]
    with ProcessPoolExecutor(12) as pool:
        files = list(pool.map(parse, jobs, chunksize=2))
    # Buildings on a sheet edge are delivered twice.
    buildings = {}
    for file in files:
        for building in pickle.loads(file.read_bytes()):
            if facade_type(building[1]) is not None:
                buildings.setdefault(building[0], building)
    return list(buildings.values())


class Part:
    """One building part in local metres."""

    def __init__(self, building, roof_type, facade, faces):
        self.building, self.roof_type, self.facade = building, roof_type, facade
        self.walls = [rings for kind, rings in faces if kind == "W"]
        self.roofs = [rings for kind, rings in faces if kind == "R"]
        ground = [rings for kind, rings in faces if kind == "G"]
        self.footprint = shapely.union_all([flat_polygon(rings) for rings in ground or self.roofs])
        heights = np.concatenate([rings[0][:, 2] for _, rings in faces])
        self.bottom, self.top = heights.min(), heights.max()


def flat_polygon(rings):
    polygon = shapely.Polygon(rings[0][:, :2], [hole[:, :2] for hole in rings[1:]])
    return polygon if polygon.is_valid else polygon.buffer(0)


def project(buildings):
    """All parts in local metres. One call to the projection for all points is far quicker."""
    points = np.concatenate([r for b in buildings for part in b[4] for _, rings in part[1] for r in rings])
    x, y = utm_to_local(points[:, 0], points[:, 1])
    points = np.column_stack([x, y, points[:, 2]])
    position = 0
    parts = []
    for index, (_, function, street, number, raw_parts) in enumerate(buildings):
        # The source writes house numbers as "4, null" or "4, A".
        address = (street, number.removesuffix(", null"))
        facade = STONE if address in STONE_ADDRESSES else facade_type(function)
        for roof_type, raw_faces in raw_parts:
            faces = []
            for kind, rings in raw_faces:
                local = []
                for ring in rings:
                    local.append(points[position : position + len(ring)])
                    position += len(ring)
                faces.append((kind, local))
            parts.append(Part(index, roof_type, facade, faces))
    return parts


def ring_offsets(rings):
    lengths = np.array([len(ring) for ring in rings])
    return lengths, np.r_[0, np.cumsum(lengths)[:-1]]


def party_walls(parts):
    """Walls next to another building: completely hidden ones and those without windows."""
    walls = [rings[0] for part in parts for rings in part.walls]
    owner = np.repeat(np.arange(len(parts)), [len(part.walls) for part in parts])
    tops = np.array([part.top for part in parts])
    lengths, start = ring_offsets(walls)
    points = np.concatenate(walls)
    following = np.arange(1, len(points) + 1)
    following[start + lengths - 1] = start

    normal = -np.add.reduceat(np.cross(points[following], points), start, 0)
    size = np.hypot(normal[:, 0], normal[:, 1])
    usable = size >= 1e-6
    normal = normal[:, :2] / np.maximum(size, 1e-9)[:, None]
    along = np.column_stack([-normal[:, 1], normal[:, 0]])
    position = (points[:, :2] * np.repeat(along, lengths, 0)).sum(1)
    left, right = np.minimum.reduceat(position, start), np.maximum.reduceat(position, start)
    offset = np.add.reduceat((points[:, :2] * np.repeat(normal, lengths, 0)).sum(1), start) / lengths
    wall_top = np.maximum.reduceat(points[:, 2], start)

    # Three points 35 cm in front of each wall: is another building there, and how high is it?
    tree = STRtree(np.array([part.footprint for part in parts], object))
    covered, touching = np.zeros(len(walls), np.uint8), np.zeros(len(walls), np.uint8)
    for fraction in (0.15, 0.5, 0.85):
        probe = normal * offset[:, None] + along * (left + (right - left) * fraction)[:, None] + normal * 0.35
        wall, neighbour = tree.query(shapely.points(probe), predicate="within")
        other = (neighbour != owner[wall]) & usable[wall]
        height = np.full(len(walls), -1e9)
        np.maximum.at(height, wall[other], tops[neighbour[other]])
        touching += height > -1e8
        covered += height >= wall_top - 0.4
    return covered == 3, touching >= 2


def roof_colours(parts):
    """Upper middle of the aerial photo over each roof, so that shadows and chimneys do not count."""
    photo = np.array(raster("dop", np.uint8, 0.4, 3)[::2, ::2])
    faces = [(index, rings[0][:, :2]) for index, part in enumerate(parts) for rings in part.roofs]
    lengths, start = ring_offsets([ring for _, ring in faces])
    corners = np.concatenate([ring for _, ring in faces])
    centre = np.repeat(np.add.reduceat(corners, start, 0) / lengths[:, None], lengths, 0)
    samples = np.concatenate([centre + (corners - centre) * f for f in (0.15, 0.45, 0.8)])
    owner = np.tile(np.repeat([index for index, _ in faces], lengths), 3)
    column = np.clip(((samples[:, 0] - X0) / 0.8).astype(int), 0, photo.shape[1] - 1)
    row = np.clip(((Y1 - samples[:, 1]) / 0.8).astype(int), 0, photo.shape[0] - 1)
    values = photo[row, column]
    colours = np.full((len(parts), 3), 110, np.uint8)
    present, begin, count = np.unique(np.sort(owner, kind="stable"), return_index=True, return_counts=True)
    pick = begin + (count * 0.6).astype(int).clip(0, count - 1)
    for channel in range(3):
        colours[present, channel] = values[np.lexsort((values[:, channel], owner)), channel][pick]
    return colours


def clip(rings, column, row):
    """The piece of a flat face inside a tile."""
    result = []
    for ring in rings:
        for axis, limit, sign in (
            (0, column * 1000, 1),
            (0, column * 1000 + 1000, -1),
            (1, row * 1000, 1),
            (1, row * 1000 + 1000, -1),
        ):
            distance = (ring[:, axis] - limit) * sign
            kept = []
            for a in range(len(ring)):
                b = (a + 1) % len(ring)
                if distance[a] >= 0:
                    kept.append(ring[a])
                if (distance[a] >= 0) != (distance[b] >= 0):
                    kept.append(ring[a] + (ring[b] - ring[a]) * distance[a] / (distance[a] - distance[b]))
            ring = np.array(kept)
            if len(ring) < 3:
                break
        if len(ring) > 2:
            result.append(ring)
        elif not result:
            return []
    return result


def sort_into_tiles(parts, colours, hidden, blank, count):
    """A building belongs to the tile of its centre; halls longer than the margin are cut."""
    boxes = shapely.bounds(np.array([part.footprint for part in parts], object))
    owner = np.array([part.building for part in parts])
    low, high = np.full((count, 2), 1e9), np.full((count, 2), -1e9)
    np.minimum.at(low, owner, boxes[:, :2])
    np.maximum.at(high, owner, boxes[:, 2:])
    home = np.floor((low + high) / 2 / 1000)
    fits = lambda box_low, box_high, tile: (
        (box_low >= tile * 1000 - MARGIN + 1) & (box_high <= tile * 1000 + 1000 + MARGIN - 1)
    ).all(-1)
    too_large = ~fits(low, high, home)
    own_centre = np.floor((boxes[:, :2] + boxes[:, 2:]) / 2 / 1000)
    target = np.where(too_large[owner][:, None], own_centre, home[owner]).astype(int)

    first_wall = np.r_[0, np.cumsum([len(part.walls) for part in parts])]
    tiles = defaultdict(list)
    for index, part in enumerate(parts):
        walls = slice(first_wall[index], first_wall[index + 1])
        about = (part.building, part.roof_type, part.facade, part.bottom, hidden[walls], blank[walls])
        about += (colours[index],)
        if fits(boxes[index, :2], boxes[index, 2:], target[index]):
            tiles[tuple(target[index].tolist())].append((*about, part.walls, part.roofs))
            continue
        start, end = (
            np.floor(boxes[index, :2] / 1000).astype(int),
            np.floor(boxes[index, 2:] / 1000).astype(int),
        )
        for column in range(start[0], end[0] + 1):
            for row in range(start[1], end[1] + 1):
                tiles[(column, row)].append(
                    (
                        *about,
                        [clip(face, column, row) for face in part.walls],
                        [clip(face, column, row) for face in part.roofs],
                    )
                )
    return tiles


def triangulate(rings, normal):
    """Triangles of a flat face as indices into its concatenated rings."""
    points = np.concatenate(rings)
    flat = np.delete(points, int(np.argmax(np.abs(normal))), 1)
    ends = np.cumsum([len(ring) for ring in rings])
    polygon = shapely.Polygon(flat[: ends[0]], [flat[a:b] for a, b in zip(ends[:-1], ends[1:])])
    if not polygon.is_valid:
        return None
    index = {tuple(point): i for i, point in reversed(list(enumerate(map(tuple, flat))))}
    result = []
    for triangle in shapely.constrained_delaunay_triangles(polygon).geoms:
        corner = [index.get(point) for point in list(triangle.exterior.coords)[:3]]
        if None in corner:
            return None
        a, b, c = points[corner]
        if np.dot(np.cross(b - a, c - a), normal) < 0:
            corner.reverse()
        result += corner
    return result


def is_convex(ring, normal):
    edges = np.roll(ring, -1, 0) - ring
    return (np.cross(edges, np.roll(edges, -1, 0)) @ normal > -1e-6 * (1 + np.abs(edges).max())).all()


# Bits of a face
ROOF, BLANK, TRIANGLES = 1, 2, 4


def encode(job):
    key, parts = job
    west, south = key[0] * 1000 - MARGIN, key[1] * 1000 - MARGIN
    buildings = {}
    points, point_count, face_count, faces, indices, attributes = [], [], [], [], [], []
    for building, roof_type, facade, bottom, hidden, blank, colour, walls, roofs in parts:
        corners, part_faces = {}, []

        def corner(point):
            key = (
                round((point[0] - west) / UNIT),
                round((point[1] - south) / UNIT),
                round((point[2] - ZERO) / UNIT),
            )
            return corners.setdefault(key, len(corners))

        surfaces = (
            [] if facade == CANOPY else [(BLANK * b, w) for w, h, b in zip(walls, hidden, blank) if not h]
        )
        for bits, rings in surfaces + [(ROOF, roof) for roof in roofs]:
            if not rings:
                continue
            outer = rings[0]
            normal = np.cross(outer - outer[0], np.roll(outer, -1, 0) - outer[0]).sum(0)
            length = np.linalg.norm(normal)
            if length < 0.02:
                continue
            normal /= length
            triangles = None
            if len(rings) > 1 or not is_convex(outer, normal):
                triangles = triangulate(rings, normal)
            if triangles is None:
                part_faces.append((bits, [corner(point) for point in outer]))
            else:
                every = np.concatenate(rings)
                part_faces.append((bits | TRIANGLES, [corner(every[i]) for i in triangles]))
        if not part_faces:
            continue
        number = buildings.setdefault(building, len(buildings))
        point_count.append(len(corners))
        face_count.append(len(part_faces))
        points += list(corners)
        for bits, corner_list in part_faces:
            faces.append((bits, len(corner_list)))
            indices += corner_list
        base = round((bottom - ZERO) / UNIT)
        attributes.append((number, base, facade, min(255, roof_type // 100), *colour))
    if not attributes:
        return key, None

    points = np.array(points, np.int64)
    if points.min() < 0 or points.max() > 65535:
        raise ValueError(f"tile {key}: a point does not fit into 16 bits")
    first_points = np.cumsum([0] + point_count[:-1])
    delta = np.diff(points, axis=0, prepend=0)
    delta[first_points] = points[first_points]
    attributes, faces = np.array(attributes, np.int64), np.array(faces, np.int64)
    u16 = lambda values: (np.asarray(values, np.int64) & 0xFFFF).astype("<u2")
    header = [MAGIC, len(point_count), len(points), len(faces), len(indices), len(buildings)]
    return key, [
        np.array(header, "<u4"),
        u16(point_count),
        u16(face_count),
        u16(attributes[:, 0]),
        u16(attributes[:, 1]),
        *(u16(delta[:, axis]) for axis in range(3)),
        u16(faces[:, 1]),
        u16(indices),
        *(attributes[:, column].astype(np.uint8) for column in range(2, 7)),
        faces[:, 0].astype(np.uint8),
    ]


def write_overview(parts, colours):
    """One block per part with a flat roof between eaves and ridge."""
    rows, rings = [], []
    for part, colour in zip(parts, colours):
        footprint = part.footprint
        if footprint.geom_type != "Polygon":
            footprint = max(footprint.geoms, key=lambda polygon: polygon.area)
        if footprint.area < 24 or part.top - part.bottom < 2.2 or not part.roofs:
            continue
        simple = shapely.simplify(footprint, 1.1)
        outline = (simple if simple.geom_type == "Polygon" else footprint).exterior
        ring = shapely.get_coordinates(outline)[:-1]
        if not shapely.LinearRing(ring).is_ccw:
            ring = ring[::-1]
        roof = np.concatenate([rings[0][:, 2] for rings in part.roofs])
        height = roof.min() + 0.55 * (roof.max() - roof.min()) - part.bottom
        rows.append((len(ring), round((part.bottom - ZERO) * 10), min(65535, round(height * 10)), *colour))
        rings.append(np.round((ring - [X0, Y0]) / 0.5).astype(np.int64))
    rows, points = np.array(rows, np.int64), np.concatenate(rings)
    start = np.cumsum([0, *rows[:-1, 0]])
    delta = np.diff(points, axis=0, prepend=0)
    delta[start] = points[start]
    size = write_packed(
        "overview.tile",
        np.array([OVERVIEW_MAGIC, len(rows), len(points)], "<u4"),
        *(rows[:, column].astype("<u2") for column in (1, 2)),
        *((delta[:, axis] & 0xFFFF).astype("<u2") for axis in range(2)),
        *(rows[:, column].astype(np.uint8) for column in (0, 3, 4, 5)),
    )
    print(f"overview: {len(rows)} blocks, {size / 1e6:.1f} MB")


def main():
    buildings = load_buildings()
    parts = project(buildings)
    print(f"{len(buildings)} buildings, {len(parts)} parts")
    footprints = [(part.building, part.facade, part.footprint) for part in parts]
    (CACHE / "footprints.pkl").write_bytes(pickle.dumps(footprints))
    hidden, blank = party_walls(parts)
    colours = roof_colours(parts)
    write_overview(parts, colours)
    tiles = sort_into_tiles(parts, colours, hidden, blank, len(buildings))
    size = 0
    with ProcessPoolExecutor(10) as pool:
        largest_first = sorted(tiles.items(), key=lambda item: -len(item[1]))
        for (column, row), columns in pool.map(encode, largest_first):
            if columns:
                size += write_packed(f"buildings/{column}_{row}.tile", *columns)
    print(f"buildings: {len(tiles)} tiles, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
