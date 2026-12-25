import { LOW_SUN } from '../config.js';
import { pointInPolygon } from '../lib/geo.js';

const CELL = 50; // metres
const SAMPLE = 4; // metres between two test points on an edge
const CROWN_CORNERS = 16;

// Shadow polygons of buildings and trees on flat ground, in local metres.
// buildings: { r: rings, h: height }, trees: { p: point, r: crown radius, h: height, evergreen }
export function castShadows({ buildings, trees }, sun, leaves = true) {
  if (sun.altitude <= LOW_SUN) return [];
  const azimuth = (sun.azimuth * Math.PI) / 180;
  const altitude = (sun.altitude * Math.PI) / 180;
  const cot = 1 / Math.tan(altitude);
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

  for (const tree of trees) {
    if (!leaves && !tree.evergreen) continue;
    const centre = Math.max(tree.r, tree.h - tree.r) * cot;
    const long = tree.r / Math.sin(altitude);
    const ring = [];
    for (let i = 0; i <= CROWN_CORNERS; i++) {
      const angle = (2 * Math.PI * i) / CROWN_CORNERS;
      const along = long * Math.cos(angle);
      const across = tree.r * Math.sin(angle);
      ring.push([
        tree.p[0] + east * centre + along * Math.sin(azimuth) + across * Math.cos(azimuth),
        tree.p[1] + north * centre + along * Math.cos(azimuth) - across * Math.sin(azimuth),
      ]);
    }
    polygons.push([ring]);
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
export function shadedShares(edges, polygons, night = false) {
  const inShadow = shadowIndex(polygons);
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
        if (inShadow([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])) shaded += length / samples;
        total += length / samples;
      }
    }
    return total ? shaded / total : 0;
  });
}
