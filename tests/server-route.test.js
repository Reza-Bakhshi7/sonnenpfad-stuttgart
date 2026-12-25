import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { MOBILITY_PROFILES } from '../src/engine/profiles.js';
import { buildRequest, readRoute, requestRoute, supportsRequest } from '../src/engine/server-route.js';
import { root } from './helpers/city.js';

const API = 'https://example.org/profile-v2/';
const toLocal = ([lon, lat]) => [(lon - 9) * 100_000, (lat - 48) * 100_000];
const request = (mobilityProfile = 'wheelchair', preference = 'balanced') =>
  buildRequest([9, 48], [9.001, 48], { mobilityProfile, preference }, { time: null, leaves: true });

function answer({ tiers, mobility_profile, preference }, changes = {}) {
  const line = { type: 'LineString', coordinates: [9, 9.001].map((lon) => [lon, 48]) };
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: line }],
    properties: {
      profile_contract_version: 1,
      segment_metadata_version: 1,
      requested_profile: mobility_profile,
      preference,
      fallback_level: 0,
      relaxed_criteria: [],
      effective_options: tiers[0].options,
      distance_m: 100,
      route_parts: 1,
      segments: [
        { length_m: 100, geometry: line, atlas_fid: 1, atlas_attributes: { surface_class: 'poor' } },
      ],
      elevation_profile: [
        [0, 200],
        [100, 210],
      ],
      ascent_m: 10,
      descent_m: 0,
      estimated_minutes: 4,
      shade: null,
      attribute_coverage: { surface: 1, elevation: 1, wheelchair: 0 },
      snapped_start: [9, 48],
      snapped_end: [9.001, 48],
      start_snap_distance_m: 0,
      end_snap_distance_m: 0,
      ...changes,
    },
  };
}

test('a complete answer becomes a route', () => {
  const route = readRoute(answer(request()), request(), toLocal);
  assert.equal(route.length, 100);
  assert.equal(route.ascent, 10);
  assert.equal(route.poorSurface, 1);
  assert.equal(route.known.wheelchair, 0);
  assert.equal(route.coords.length, 2);
});

test('an answer that does not fit is refused', () => {
  const reject = (changes, wanted = request()) =>
    assert.throws(() => readRoute(answer(wanted, changes), wanted, toLocal), /Routing server/);
  reject({ profile_contract_version: 2 });
  reject({ requested_profile: 'standard' });
  reject({ effective_options: { ...request().tiers[0].options, avoidSteps: false } });
  reject({ relaxed_criteria: ['steps'] });
  reject({ distance_m: 120 });
  reject({ route_parts: 2 });
  reject({ elevation_profile: [], ascent_m: 10 });
  reject({ attribute_coverage: { surface: 1.4, elevation: 1, wheelchair: 0 } });
  reject({ shade: null }, request('standard', 'shade'));
  assert.throws(() => readRoute({}, request(), toLocal));
});

test('only the released server with the shadow model is used', () => {
  const capabilities = {
    production_ready: true,
    deployment_stage: 'production',
    profile_contract_version: 1,
    segment_metadata_version: 1,
    topology: 'audited-osm-nodes',
    explicit_relaxation: true,
    preferences: ['balanced', 'shade', 'sun'],
    mobility_profiles: Object.keys(MOBILITY_PROFILES),
    shadow_model: 'geometric-time-aware',
  };
  assert.ok(supportsRequest(capabilities, request('standard', 'shade')));
  assert.ok(!supportsRequest({ ...capabilities, production_ready: false }, request()));
  assert.ok(!supportsRequest({ ...capabilities, shadow_model: null }, request('standard', 'sun')));
});

test('final errors are shown, everything else falls back to the browser', async () => {
  const ask = (status, body) =>
    requestRoute(API, request(), toLocal, { fetchImpl: async () => Response.json(body, { status }) });
  assert.deepEqual(await ask(422, { error: 'no_matching_snap' }), { error: 'outside' });
  assert.deepEqual(await ask(409, { error: 'no_route' }), { error: 'profileBlocked' });
  await assert.rejects(ask(503, { error: 'busy' }), /503 busy/);
  await assert.rejects(ask(200, {}));
});

// The table of requirements exists twice; both sides have to give the same steps.
const python = process.env.PYTHON ?? 'python';
const hasPython = spawnSync(python, ['--version']).status === 0;
test('server and browser know the same requirements', { skip: !hasPython && 'needs Python' }, () => {
  const script = `
import json, sys
from sonnenpfad_profile_rules import relaxation_tiers, resolved_options
print(json.dumps([
    relaxation_tiers(resolved_options({"mobilityProfile": name, "preference": "shade"})) for name in json.load(sys.stdin)
]))`;
  const names = Object.keys(MOBILITY_PROFILES);
  const { stdout, stderr } = spawnSync(python, ['-B', '-c', script], {
    cwd: path.join(root, 'services/profile-api-v1'),
    input: JSON.stringify(names),
    encoding: 'utf8',
  });
  assert.equal(stderr, '');
  const browser = names.map((name) => request(name, 'shade').tiers);
  assert.deepEqual(normalize(JSON.parse(stdout)), normalize(browser));
});

const normalize = (profiles) =>
  profiles.map((tiers) =>
    tiers.map((tier) => ({ options: tier.options, relaxed: tier.relaxed_criteria ?? tier.relaxed })),
  );
