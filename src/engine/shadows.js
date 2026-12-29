import { LOW_SUN } from '../config.js';
import { pointInPolygon } from '../lib/geo.js';

const CELL = 50; // metres
const SAMPLE = 4; // metres between two test points on an edge
// The crowns of the trees (pipeline/city3d/canopy.py): one tile per kilometre with the height in
// metres on a 2 m grid, plus 128 for conifers, first row in the north. A crown is taken to begin
// at a quarter of its height.
const TILE = 1000;
const CROWN_CELL = 2;
const CROWN_CELLS = TILE / CROWN_CELL;
const CONIFER = 128;
const CROWN_BASE = 0.25;
const REACH = 300; // no shadow of a tree is followed further

// Returns a function that tells whether a point lies in the shade.
// buildings: { r: rings, h: height } in local metres, crowns: Map from "x_y" to the tile
export function shadeModel({ buildings, crowns }, sun, leaves = true) {
  const inShadow = shadowIndex(castShadows(buildings, sun));
  const behindCrown = crownShade(crowns, sun, leaves);
  return (point) => behindCrown(point) || inShadow(point);
}

// Follows the ray from a point to the sun until it meets a crown.
export function crownShade(crowns, sun, leaves = true) {
  const { heights, west, north, columns, rows, tallest } = joinTiles(crowns);
  if (sun.altitude <= LOW_SUN || !tallest) return () => false;
  const azimuth = (sun.azimuth * Math.PI) / 180;
  const right = Math.sin(azimuth);
  const down = -Math.cos(azimuth);
  const rise = CROWN_CELL * Math.tan((sun.altitude * Math.PI) / 180); // metres per cell
  const steps = Math.min(REACH / CROWN_CELL, tallest / rise);
  return ([x, y]) => {
    const column = (x - west) / CROWN_CELL;
    const row = (north - y) / CROWN_CELL;
    for (let i = 0.5; i < steps; i++) {
      const c = Math.floor(column + i * right);
      const r = Math.floor(row + i * down);
      if (c < 0 || r < 0 || c >= columns || r >= rows) continue;
      const value = heights[r * columns + c];
      if (!value || (!leaves && value < CONIFER)) continue;
      const height = value % CONIFER;
      if (i * rise < height && i * rise >= height * CROWN_BASE) return true;
    }
    return false;
  };
}

function joinTiles(crowns) {
  const tiles = [...crowns]
    .filter(([, tile]) => tile)
    .map(([key, tile]) => [...key.split('_').map(Number), tile]);
  const west = Math.min(...tiles.map(([x]) => x));
  const north = Math.max(...tiles.map(([, y]) => y)) + 1;
  const columns = tiles.length && (Math.max(...tiles.map(([x]) => x)) + 1 - west) * CROWN_CELLS;
  const rows = tiles.length && (north - Math.min(...tiles.map(([, y]) => y))) * CROWN_CELLS;
  const heights = new Uint8Array(columns * rows);
  for (const [x, y, tile] of tiles)
    for (let row = 0; row < CROWN_CELLS; row++)
      heights.set(
        tile.subarray(row * CROWN_CELLS, (row + 1) * CROWN_CELLS),
        ((north - 1 - y) * CROWN_CELLS + row) * columns + (x - west) * CROWN_CELLS,
      );
  const tallest = heights.reduce((max, value) => Math.max(max, value % CONIFER), 0);
  return { heights, west: west * TILE, north: north * TILE, columns, rows, tallest };
}

// Shadow polygons of buildings on flat ground.
export function castShadows(buildings, sun) {
  if (sun.altitude <= LOW_SUN) return [];
  const azimuth = (sun.azimuth * Math.PI) / 180;
  const cot = 1 / Math.tan((sun.altitude * Math.PI) / 180);
  const east = -Math.sin(azimuth);
  const north = -Math.cos(azimuth);
  const polygons = [];

  for (const { r: rings, h: height } of buildings) {
    const dx = east * height * cot;
    const dy = north * height * cot;
    polygons.push(rings.map((ring) => ring.map(([x, y]) => [x + dx, y + dy])));
    // One quadrilateral per wall between footprint and projected roof. Together they
    // also cover concave footprints, which a convex hull would fill in.
    for (const ring of rings)
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1];
        const b = ring[i];
        polygons.push([[a, b, [b[0] + dx, b[1] + dy], [a[0] + dx, a[1] + dy], a]]);
      }
  }
  return polygons;
}

// Returns a function that tells whether a point lies in any of the polygons.
export function shadowIndex(polygons) {
  const cells = new Map();
  polygons.forEach(([outer], index) => {
    let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of outer) {
      west = Math.min(west, x);
      south = Math.min(south, y);
      east = Math.max(east, x);
      north = Math.max(north, y);
    }
    for (let x = Math.floor(west / CELL); x <= Math.floor(east / CELL); x++)
      for (let y = Math.floor(south / CELL); y <= Math.floor(north / CELL); y++) {
        const key = `${x},${y}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(index);
      }
  });
  return (point) => {
    const cell = cells.get(`${Math.floor(point[0] / CELL)},${Math.floor(point[1] / CELL)}`) ?? [];
    return cell.some((index) => pointInPolygon(point, polygons[index]));
  };
}

// Shaded share (0–1) of every edge.
export function shadedShares(edges, inShade, night = false) {
  return edges.map((edge) => {
    if (edge.covered || night) return 1;
    let shaded = 0;
    let total = 0;
    for (let i = 1; i < edge.c.length; i++) {
      const a = edge.c[i - 1];
      const b = edge.c[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const samples = Math.max(1, Math.ceil(length / SAMPLE));
      for (let j = 0; j < samples; j++) {
        const t = (j + 0.5) / samples;
        if (inShade([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])) shaded += length / samples;
        total += length / samples;
      }
    }
    return total ? shaded / total : 0;
  });
}
