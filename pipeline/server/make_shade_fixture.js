// Shade values of the browser for one tile, which the port on the server has to reproduce.
//   node pipeline/server/make_shade_fixture.js    writes services/profile-api-v1/shade_fixture.json
// Needed again only after a change in src/engine/shadows.js or sun.js.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { shadedShares, shadeModel } from '../../src/engine/shadows.js';
import { sunPosition } from '../../src/engine/sun.js';

const TILE = '0_0';
const COUNT = 400;
const TIMES = [
  ['2026-06-21T11:00:00Z', true],
  ['2026-06-21T05:30:00Z', true],
  ['2026-12-21T11:00:00Z', false],
  ['2026-09-16T16:30:00Z', true],
];

const root = path.resolve(import.meta.dirname, '../..');
const city = path.join(root, 'data/city');
const readCity = (file) => JSON.parse(fs.readFileSync(path.join(city, file), 'utf8'));

const { buildings } = readCity(`shade/${TILE}.json`);
const packed = fs.readFileSync(path.join(root, `public/city3d/canopy/${TILE}.tile`));
const crowns = new Map([[TILE, zlib.inflateRawSync(packed)]]);
const structures = fs.readFileSync(path.join(city, 'structure-flags.bin'));
const { lines: all, edgeIds } = readCity(`display/${TILE}.json`);
const step = Math.ceil(all.length / COUNT);
const lines = all
  .map((c, i) => ({ c, covered: Boolean(structures[edgeIds[i]] & 2) }))
  .filter((_, i) => i % step === 0);

const cases = TIMES.map(([iso, leafOn]) => {
  const sun = sunPosition(new Date(iso));
  const shades = shadedShares(lines, shadeModel({ buildings, crowns }, sun, leafOn), sun.altitude <= 0);
  return { iso, epochMs: Date.parse(iso), leafOn, sun, shades };
});
const file = path.join(root, 'services/profile-api-v1/shade_fixture.json');
fs.writeFileSync(
  file,
  JSON.stringify({ tile: TILE, buildings, crowns: packed.toString('base64'), lines, cases }),
);
console.log(`${lines.length} paths, ${cases.length} times`);
