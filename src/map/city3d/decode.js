// Reads the files of public/city3d (written by pipeline/city3d) into arrays for WebGL.
// All positions: x east, y north, z metres above sea level.
const UNIT = 0.02; // metres per step of the building tiles
const MARGIN = 150; // buildings may reach this far beyond their tile
const ZERO = 150; // lowest height in the files

const FACE = { roof: 1, windowless: 2, triangles: 4 };
export const TYPE_FLAG = { windowless: 16, flatRoof: 32 };
const FLAT_ROOF = 10; // AdV roof type 1000 / 100
const OVERVIEW = { magic: 0x31524146, unit: 0.5, west: -11000, south: -10000 };
const SMALL_HOUSE = 300; // m² of ground

class Columns {
  constructor(bytes, headerFields) {
    this.bytes = bytes;
    this.header = Array.from({ length: headerFields }, (_, i) =>
      new DataView(bytes.buffer, bytes.byteOffset).getUint32(i * 4, true),
    );
    this.offset = headerFields * 4;
  }
  u8(length) {
    this.offset += length;
    return this.bytes.slice(this.offset - length, this.offset);
  }
  u16(length) {
    return new Uint16Array(this.u8(length * 2).buffer);
  }
}

// Points are stored as differences to the previous one, modulo 65536.
function undoDifferences(columns, counts) {
  let first = 0;
  for (const count of counts) {
    for (let i = first + 1; i < first + count; i++) for (const column of columns) column[i] += column[i - 1];
    first += count;
  }
}

const running = (counts) => {
  let sum = 0;
  return counts.map((count) => (sum += count) - count);
};

const growing = () => ({ low: Infinity, high: -Infinity });
function include(range, value) {
  if (value < range.low) range.low = value;
  if (value > range.high) range.high = value;
}

export function decodeBuildings(bytes) {
  const file = new Columns(bytes, 6);
  const [, partCount, pointCount, faceCount, indexCount, buildingCount] = file.header;
  const points = file.u16(partCount);
  const faces = file.u16(partCount);
  const owner = file.u16(partCount);
  const bottom = file.u16(partCount);
  const [x, y, z] = [file.u16(pointCount), file.u16(pointCount), file.u16(pointCount)];
  const corners = file.u16(faceCount);
  const indices = file.u16(indexCount);
  const [type, roofType] = [file.u8(partCount), file.u8(partCount)];
  const colour = [file.u8(partCount), file.u8(partCount), file.u8(partCount)];
  const bits = file.u8(faceCount);
  undoDifferences([x, y, z], points);

  const firstPoint = running(Array.from(points));
  const firstFace = running(Array.from(faces));
  const firstIndex = running(Array.from(corners));

  // Each building goes into the quarter of the tile where its first part stands. The base is
  // the lowest one of all its parts, so that the storeys line up.
  const base = new Uint16Array(buildingCount).fill(65535);
  const quarter = new Int8Array(buildingCount).fill(-1);
  for (let part = 0; part < partCount; part++) {
    const building = owner[part];
    base[building] = Math.min(base[building], bottom[part]);
    if (quarter[building] >= 0) continue;
    let [sumX, sumY] = [0, 0];
    for (let i = firstPoint[part]; i < firstPoint[part] + points[part]; i++) {
      sumX += x[i];
      sumY += y[i];
    }
    const middle = (sum) => (sum / points[part]) * UNIT - MARGIN;
    quarter[building] = (middle(sumX) >= 500 ? 1 : 0) + (middle(sumY) >= 500 ? 2 : 0);
  }

  let triangleCorners = 0;
  for (let f = 0; f < faceCount; f++)
    triangleCorners += bits[f] & FACE.triangles ? corners[f] : (corners[f] - 2) * 3;
  const result = {
    corner: new Uint16Array(indexCount * 4), // x, y, z, number of the building
    wall: new Uint16Array(indexCount * 4), // along the wall, wall length, eaves (cm), base (2 cm)
    roof: new Uint8Array(indexCount * 4), // colour, façade type and flags
    normal: new Int8Array(indexCount * 4),
    index: new Uint32Array(triangleCorners),
    quarters: [],
  };
  let vertex = 0;
  let next = 0;

  function addFace(part, face, height) {
    const at = (k) => firstPoint[part] + indices[firstIndex[face] + k];
    const count = corners[face];
    const isRoof = bits[face] & FACE.roof;
    const areTriangles = bits[face] & FACE.triangles;
    const [nx, ny, nz] = faceNormal(at, count, areTriangles, x, y, z);

    // Position along the wall and height of the eaves: the lower one of the two wall ends.
    const horizontal = Math.hypot(nx, ny) || 1;
    const along = (k) => ((-x[at(k)] * ny + y[at(k)] * nx) / horizontal) * UNIT;
    const span = growing();
    for (let k = 0; k < count; k++) include(span, along(k));
    const length = span.high - span.low;
    let [leftTop, rightTop] = [0, 0];
    if (!isRoof)
      for (let k = 0; k < count; k++) {
        const edge = length * 0.04 + 0.05;
        if (along(k) - span.low < edge) leftTop = Math.max(leftTop, z[at(k)]);
        if (span.high - along(k) < edge) rightTop = Math.max(rightTop, z[at(k)]);
      }
    const eaves = Math.max(0, Math.min(leftTop, rightTop) - base[owner[part]]) * UNIT;
    const flags =
      type[part] |
      (bits[face] & FACE.windowless ? TYPE_FLAG.windowless : 0) |
      (roofType[part] === FLAT_ROOF ? TYPE_FLAG.flatRoof : 0);

    const first = vertex;
    for (let k = 0; k < count; k++, vertex++) {
      const point = at(k);
      include(height, z[point] * UNIT + ZERO);
      result.corner.set([x[point], y[point], z[point], owner[part]], vertex * 4);
      const cm = (metres) => Math.min(65535, metres * 100);
      result.wall.set([cm(along(k) - span.low), cm(length), cm(eaves), base[owner[part]]], vertex * 4);
      result.roof.set([colour[0][part], colour[1][part], colour[2][part], flags], vertex * 4);
      result.normal.set([nx * 127, ny * 127, nz * 127, 0], vertex * 4);
    }
    if (areTriangles) for (let k = 0; k < count; k++) result.index[next++] = first + k;
    else
      for (let k = 1; k < count - 1; k++) {
        result.index[next++] = first;
        result.index[next++] = first + k;
        result.index[next++] = first + k + 1;
      }
  }

  for (let q = 0; q < 4; q++) {
    const start = next;
    const height = growing();
    for (let part = 0; part < partCount; part++) {
      if (quarter[owner[part]] !== q) continue;
      for (let face = firstFace[part]; face < firstFace[part] + faces[part]; face++)
        addFace(part, face, height);
    }
    if (next > start) result.quarters.push({ quarter: q, start, count: next - start, ...height });
  }
  return result;
}

function faceNormal(at, count, areTriangles, x, y, z) {
  let [nx, ny, nz] = [0, 0, 0];
  const add = (a, b) => {
    nx += (y[a] - y[b]) * (z[a] + z[b]);
    ny += (z[a] - z[b]) * (x[a] + x[b]);
    nz += (x[a] - x[b]) * (y[a] + y[b]);
  };
  if (areTriangles)
    for (let k = 0; k < count; k += 3) {
      add(at(k), at(k + 1));
      add(at(k + 1), at(k + 2));
      add(at(k + 2), at(k));
    }
  else for (let k = 0; k < count; k++) add(at(k), at((k + 1) % count));
  const size = Math.hypot(nx, ny, nz) || 1;
  return [nx / size, ny / size, nz / size];
}

// The whole city as simple blocks. `tiles` lists the index range of each 1 km tile; the walls
// of small houses come last in it, because far away they are thinner than a pixel.
export function decodeOverview(bytes) {
  const file = new Columns(bytes, 3);
  const [magic, blockCount, pointCount] = file.header;
  if (magic !== OVERVIEW.magic) throw new Error('Unknown format of overview.tile');
  const [bottom, height] = [file.u16(blockCount), file.u16(blockCount)];
  const [x, y] = [file.u16(pointCount), file.u16(pointCount)];
  const counts = file.u8(blockCount);
  const colour = [file.u8(blockCount), file.u8(blockCount), file.u8(blockCount)];
  undoDifferences([x, y], counts);
  const first = running(Array.from(counts));

  const outline = (block) =>
    Array.from({ length: counts[block] }, (_, k) => [
      x[first[block] + k] * OVERVIEW.unit + OVERVIEW.west,
      y[first[block] + k] * OVERVIEW.unit + OVERVIEW.south,
    ]);
  const blocks = new Map();
  let [vertices, triangleCorners] = [0, 0];
  for (let block = 0; block < blockCount; block++) {
    const ring = outline(block);
    const middle = (axis) => ring.reduce((sum, point) => sum + point[axis], 0) / ring.length;
    const key = `${Math.floor(middle(0) / 1000)}_${Math.floor(middle(1) / 1000)}`;
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(block);
    vertices += ring.length * 5;
    triangleCorners += ring.length * 6 + (ring.length - 2) * 3;
  }

  const result = {
    position: new Float32Array(vertices * 3),
    roof: new Uint8Array(vertices * 4), // colour, 255 on the roof
    normal: new Int8Array(vertices * 4),
    index: new Uint32Array(triangleCorners),
    tiles: [],
  };
  let vertex = 0;
  let next = 0;
  const addVertex = (point, z, normal, block, isRoof) => {
    result.position.set([...point, z], vertex * 3);
    result.normal.set(normal, vertex * 4);
    result.roof.set([...colour.map((channel) => channel[block]), isRoof ? 255 : 0], vertex * 4);
    return vertex++;
  };
  const addTriangles = (...list) => {
    result.index.set(list, next);
    next += list.length;
  };

  for (const [key, list] of blocks) {
    const start = next;
    const range = growing();
    const smallWalls = [];
    for (const block of list) {
      const ring = outline(block);
      const low = bottom[block] / 10 + ZERO;
      const high = low + height[block] / 10;
      include(range, low);
      include(range, high);
      const roof = ring.map((point) => addVertex(point, high, [0, 0, 127], block, true))[0];
      addTriangles(...cutEars(ring).map((corner) => roof + corner));
      const small = Math.abs(ringArea(ring)) < SMALL_HOUSE;
      ring.forEach((a, k) => {
        const b = ring[(k + 1) % ring.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const normal = [((b[1] - a[1]) / length) * 127, (-(b[0] - a[0]) / length) * 127, 0];
        const wall = addVertex(a, low - 2, normal, block);
        addVertex(b, low - 2, normal, block);
        addVertex(b, high, normal, block);
        addVertex(a, high, normal, block);
        const corners = [wall, wall + 1, wall + 2, wall, wall + 2, wall + 3];
        if (small) smallWalls.push(...corners);
        else addTriangles(...corners);
      });
    }
    const withoutSmallWalls = next - start;
    result.index.set(smallWalls, next);
    next += smallWalls.length;
    result.tiles.push({ key, start, count: next - start, withoutSmallWalls, ...range });
  }
  result.index = result.index.slice(0, next);
  return result;
}

const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export const ringArea = (ring) =>
  ring.reduce((sum, a, i) => {
    const b = ring[(i + 1) % ring.length];
    return sum + (a[0] * b[1] - b[0] * a[1]) / 2;
  }, 0);

// Triangles of a counter-clockwise outline by ear clipping; returns indices into the ring.
export function cutEars(ring) {
  const left = ring.map((_, i) => i);
  const triangles = [];
  while (left.length > 3) {
    const ear = left.findIndex((b, i) => {
      const a = left.at(i - 1);
      const c = left[(i + 1) % left.length];
      if (cross(ring[a], ring[b], ring[c]) <= 0) return false;
      return !left.some(
        (k) =>
          k !== a &&
          k !== b &&
          k !== c &&
          cross(ring[a], ring[b], ring[k]) >= 0 &&
          cross(ring[b], ring[c], ring[k]) >= 0 &&
          cross(ring[c], ring[a], ring[k]) >= 0,
      );
    });
    const i = Math.max(0, ear); // an outline that crosses itself has no ear left
    triangles.push(left.at(i - 1), left[i], left[(i + 1) % left.length]);
    left.splice(i, 1);
  }
  return [...triangles, ...left];
}

export function decodeTrees(bytes) {
  const file = new Columns(bytes, 1);
  const [count] = file.header;
  const [x, y, ground, rgb565] = [file.u16(count), file.u16(count), file.u16(count), file.u16(count)];
  const [height, radius, conifer] = [file.u8(count), file.u8(count), file.u8(count)];
  return {
    count,
    at: (i) => ({
      x: x[i] / 65.535,
      y: y[i] / 65.535,
      ground: ground[i] / 10 + ZERO,
      height: height[i] / 4,
      radius: radius[i] / 10,
      conifer: conifer[i] === 1,
      colour: [
        ((rgb565[i] >> 11) * 255) / 31,
        (((rgb565[i] >> 5) & 63) * 255) / 63,
        ((rgb565[i] & 31) * 255) / 31,
      ],
    }),
  };
}
