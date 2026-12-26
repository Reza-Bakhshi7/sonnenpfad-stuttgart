// Benches, shelters and signal crossings for the costs of the routing server.
//   node pipeline/server/export_poi_points.js    writes services/profile-api-v1/poi_points.json
import fs from 'node:fs';
import path from 'node:path';
import { correctPlace } from '../../scripts/correct-places.js';

const root = path.resolve(import.meta.dirname, '../..');
const readCity = (file) => JSON.parse(fs.readFileSync(path.join(root, 'data/city', file), 'utf8'));

const KINDS = { 1: 'crossing', 9: 'bench', 10: 'shelter' };
const { origin, scale, sourceDate, tiles } = readCity('manifest.json');
const details = readCity('poi-details.json');
const crossingClass = (p) => correctPlace(1, details[`1:${p[0].toFixed(2)}:${p[1].toFixed(2)}`] ?? {}).q;
const degrees = (value, axis) => +(origin[axis] + value / scale[axis]).toFixed(8);

const found = new Map();
for (const key of tiles)
  for (const { k, p } of readCity(`display/${key}.json`).pois)
    if (KINDS[k])
      found.set(`${k}:${p}`, [k, k === 1 ? crossingClass(p) : 0, degrees(p[0], 0), degrees(p[1], 1)]);

const points = [...found.values()].sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[3] - b[3]);
const counts = Object.fromEntries(
  Object.entries(KINDS).map(([kind, name]) => [name, points.filter((point) => point[0] === +kind).length]),
);
fs.writeFileSync(
  path.join(root, 'services/profile-api-v1/poi_points.json'),
  JSON.stringify({
    version: 1,
    source: 'data/city',
    sourceDate,
    columns: ['kind', 'crossing_class', 'lon', 'lat'],
    kinds: KINDS,
    counts,
    points,
  }),
);
console.log(counts);
