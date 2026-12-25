import assert from 'node:assert/strict';
import test from 'node:test';
import { compare, modelledShade, parseObservations } from '../pipeline/shade_validation.js';
import { castShadows, shadedShares, shadowIndex } from '../src/engine/shadows.js';
import { sunPosition } from '../src/engine/sun.js';
import { createProjection } from '../src/lib/geo.js';
import { readJson } from './helpers/city.js';

const HOUSE = {
  h: 10,
  r: [
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ],
  ],
};
const fromSouth = { altitude: 45, azimuth: 180 };

test('the sun stands where it should', () => {
  const noon = sunPosition(new Date('2026-06-21T11:25:00Z'));
  assert.ok(Math.abs(noon.altitude - 64.7) < 0.5);
  assert.ok(Math.abs(noon.azimuth - 180) < 3);
  assert.ok(Math.abs(sunPosition(new Date('2026-12-21T11:21:00Z')).altitude - 17.8) < 0.5);
  assert.ok(sunPosition(new Date('2026-06-21T00:00:00Z')).altitude < 0);
});

test('a house shades the ground behind it', () => {
  const inShade = shadowIndex(castShadows({ buildings: [HOUSE], trees: [] }, fromSouth));
  assert.ok(inShade([5, 15]));
  assert.ok(!inShade([5, 25]));
  assert.ok(!inShade([5, -5]));
});

test('bare trees give no shade, evergreen ones do', () => {
  const tree = { p: [0, 0], h: 10, r: 3 };
  const count = (trees, leaves) => castShadows({ buildings: [], trees }, fromSouth, leaves).length;
  assert.ok(count([tree], true) > 0);
  assert.equal(count([tree], false), 0);
  assert.ok(count([{ ...tree, evergreen: true }], false) > 0);
});

test('the share along a path; at night and in tunnels everything is dark', () => {
  const shadows = castShadows({ buildings: [HOUSE], trees: [] }, fromSouth);
  const path = [
    [5, 10],
    [5, 30],
  ];
  const [open, tunnel] = shadedShares([{ c: path }, { c: path, covered: true }], shadows);
  assert.ok(open > 0.35 && open < 0.65);
  assert.equal(tunnel, 1);
  assert.deepEqual([...shadedShares([{ c: path }], [], true)], [1]);
});

test('validation: the shadow of the tallest house in the centre is found', () => {
  const manifest = readJson('data/city/manifest.json');
  const { buildings } = readJson('data/city/shade/0_0.json');
  const tallest = buildings.reduce((a, b) => (b.h > a.h ? b : a));
  const time = new Date('2026-12-15T11:00:00Z');
  const [roof] = castShadows({ buildings: [tallest], trees: [] }, sunPosition(time));
  const ring = Array.isArray(roof[0][0]) ? roof[0] : roof;
  const corners = ring.slice(0, -1);
  const middle = [0, 1].map((axis) => corners.reduce((sum, p) => sum + p[axis], 0) / corners.length);
  const [lon, lat] = createProjection(manifest).toLngLat(middle);
  assert.equal(modelledShade({ time, lat, lon, accuracy: 3 }).model, 'shade');
  const night = new Date('2026-12-15T22:00:00Z');
  assert.equal(modelledShade({ time: night, lat, lon, accuracy: 3 }).model, 'none');
});

test('validation: reading and comparing observations', () => {
  const header = 'time,lat,lon,accuracy_m,observation,note';
  const [row] = parseObservations(`\uFEFF${header}\n2026-07-01T12:00:00Z,48.7,9.1,5,sun,Platz\n`);
  assert.deepEqual([row.line, row.lat, row.seen, row.note], [2, 48.7, 'sun', 'Platz']);
  assert.throws(() => parseObservations(`${header}\n2026-07-01T12:00:00Z,48.7,9.1,5,rain,`));
  assert.throws(() => parseObservations('time,lat\n'));

  const cases = (count, seen, model) => Array(count).fill({ seen, model });
  const results = [
    ...cases(8, 'sun', 'sun'),
    ...cases(2, 'sun', 'shade'),
    ...cases(1, 'shade', 'sun'),
    ...cases(9, 'shade', 'shade'),
    ...cases(3, 'half', 'sun'),
    ...cases(2, 'sun', 'edge'),
  ];
  const { cases: clear, agreement, kappa } = compare(results);
  assert.equal(clear, 20);
  assert.equal(agreement, 0.85);
  assert.ok(Math.abs(kappa - 0.7) < 1e-9);
});
