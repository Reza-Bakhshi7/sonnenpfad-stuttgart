import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { edgeCost, edgeViolations } from '../src/engine/costs.js';
import { MOBILITY_PROFILES, relaxationTiers } from '../src/engine/profiles.js';
import { buildAdjacency, buildComponents, findBestRoute, findRoute } from '../src/engine/routing.js';
import { readNetwork, root } from './helpers/city.js';

const network = readNetwork();
const adjacency = buildAdjacency(network);
const FIXTURE = path.join(root, 'tests/fixtures/routes.json');

// Pseudo-random numbers, the same in every run
function createRandom(seed) {
  let value = seed;
  return () => (value = (value * 1103515245 + 12345) % 2147483648) / 2147483648;
}

const cached = new Map();
function componentsFor(options) {
  const { avoidSteps, avoidEscalators, avoidPoorSurface, avoidWheelchairNo, maxSlope } = options;
  const key = [avoidSteps, avoidEscalators, avoidPoorSurface, avoidWheelchairNo, maxSlope].join();
  if (!cached.has(key)) cached.set(key, buildComponents(network, options));
  return cached.get(key);
}

function calculateRoutes(count) {
  const random = createRandom(42);
  const shades = Float32Array.from(network.edges, random);
  const profiles = Object.keys(MOBILITY_PROFILES);
  return Array.from({ length: count }, (_, i) => {
    const start = network.nodes[Math.floor(random() * network.nodes.length)];
    const distance = 400 + random() * 2500;
    const angle = random() * 2 * Math.PI;
    const end = [start[0] + Math.cos(angle) * distance, start[1] + Math.sin(angle) * distance];
    const options = {
      mobilityProfile: profiles[i % profiles.length],
      preference: ['balanced', 'shade', 'sun'][Math.floor(i / profiles.length) % 3],
      solarWeight: 1,
    };
    const { route } = findBestRoute(network, adjacency, shades, start, end, options, componentsFor);
    if (route.error) return { error: route.error };
    const line = route.coords.map((point) => point.map((value) => value.toFixed(2))).join();
    return {
      length: Number(route.length.toFixed(2)),
      minutes: route.minutes,
      shade: Number(route.shade.toFixed(3)),
      steps: route.steps,
      relaxed: route.relaxed,
      warnings: route.warnings.length,
      line: crypto.createHash('sha1').update(line).digest('hex').slice(0, 12),
    };
  });
}

// After a wanted change of the results: UPDATE_ROUTES=1 node --test tests/routing.test.js
test('36 routes across the city stay the same', () => {
  const routes = calculateRoutes(36);
  if (process.env.UPDATE_ROUTES) fs.writeFileSync(FIXTURE, `${JSON.stringify(routes, null, 2)}\n`);
  assert.deepEqual(routes, JSON.parse(fs.readFileSync(FIXTURE, 'utf8')));
});

test('a route is one connected line', () => {
  const { nodes, edges } = network;
  const shades = new Float32Array(edges.length);
  const route = findRoute(network, adjacency, shades, nodes[1000], [nodes[1000][0] + 900, nodes[1000][1]]);
  assert.ok(route.length > 900);
  const drawn = route.coords.slice(1).reduce((sum, [x, y], i) => {
    const [px, py] = route.coords[i];
    return sum + Math.hypot(x - px, y - py);
  }, 0);
  // The local metres of the map differ from the surveyed length by up to 0.3 %.
  assert.ok(Math.abs(drawn / route.length - 1) < 0.004);
  assert.ok(route.profile.every(([at], i) => !i || at >= route.profile[i - 1][0]));
});

test('places outside the city have no route', () => {
  const { nodes, edges } = network;
  const { route } = findBestRoute(network, adjacency, new Float32Array(edges.length), nodes[0], [90_000, 0]);
  assert.equal(route.error, 'outside');
});

const flat = { l: 10, sf: 0, surface: 1, way: 1, wheelchair: 1, crossing: 0, bench: 0, shelter: 0 };

test('only documented barriers exclude a path', () => {
  const { wheelchair } = MOBILITY_PROFILES;
  assert.deepEqual(edgeViolations(flat, true, wheelchair), []);
  assert.deepEqual(edgeViolations({ ...flat, surface: 0, wheelchair: 0, sf: NaN }, true, wheelchair), []);
  const bad = { ...flat, steps: true, surface: 3, wheelchair: 3, sf: -8 };
  assert.deepEqual(edgeViolations(bad, true, wheelchair), [
    'steps',
    'poorSurface',
    'wheelchairNo',
    'maxSlope',
  ]);
});

test('costs follow the preference and the direction', () => {
  assert.equal(edgeCost(flat), 1);
  assert.ok(edgeCost(flat, { preference: 'shade' }, 0) > edgeCost(flat, { preference: 'shade' }, 1));
  assert.ok(edgeCost(flat, { preference: 'sun' }, 0) < edgeCost(flat, { preference: 'sun' }, 1));
  const uphill = { slopeMode: 'uphill' };
  const steep = { ...flat, sf: 9 };
  assert.ok(edgeCost(steep, uphill, 0, true) > edgeCost(steep, uphill, 0, false));
});

test('requirements are given up in a fixed order, stairs last', () => {
  const tiers = relaxationTiers({ mobilityProfile: 'wheelchair', preference: 'balanced' });
  assert.deepEqual(tiers[0].relaxed, []);
  assert.deepEqual(tiers.at(-1).relaxed, ['maxSlope', 'poorSurface', 'wheelchairNo', 'escalators', 'steps']);
  assert.equal(tiers.at(-2).options.avoidSteps, true);
  assert.equal(relaxationTiers({ mobilityProfile: 'standard' }).length, 1);
});
