// Request and answer of the routing server (services/profile-api-v1). The answer is
// checked completely before it is drawn: a wrong gradient or a gap in the line is worse
// for a wheelchair user than no route.
import { relaxationTiers, resolveOptions } from './profiles.js';

const VERSION = 1;
const GAP = 0.03; // metres

function check(condition, what) {
  if (!condition) throw new Error(`Routing server: ${what}`);
}

const isShare = (value) => Number.isFinite(value) && value >= 0 && value <= 1 + 1e-9;
const isLength = (value) => Number.isFinite(value) && value >= 0;
const near = (a, b, tolerance) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolerance;

function sameValues(a, b) {
  const keys = Object.keys(a ?? {});
  return (
    Boolean(a && b) &&
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && a[key] === b[key])
  );
}

export function buildRequest(start, end, options, { time, leaves }) {
  const resolved = resolveOptions(options);
  return {
    contract_version: VERSION,
    start,
    end,
    max_snap_m: 50,
    include_segments: true,
    preference: options.preference,
    mobility_profile: options.mobilityProfile,
    options: resolved,
    time,
    timezone: 'Europe/Berlin',
    leaf_on: leaves,
    allow_relaxation: true,
    tiers: relaxationTiers(resolved).map((tier) => ({
      options: tier.options,
      relaxed_criteria: tier.relaxed,
    })),
  };
}

export function supportsRequest(capabilities, request) {
  return (
    capabilities.production_ready === true &&
    capabilities.deployment_stage === 'production' &&
    capabilities.profile_contract_version === VERSION &&
    capabilities.segment_metadata_version === 1 &&
    capabilities.topology === 'audited-osm-nodes' &&
    capabilities.explicit_relaxation === true &&
    capabilities.preferences.includes(request.preference) &&
    capabilities.mobility_profiles.includes(request.mobility_profile) &&
    (request.preference === 'balanced' || capabilities.shadow_model === 'geometric-time-aware')
  );
}

function osmTags(value) {
  if (typeof value !== 'string') return value ?? {};
  try {
    return JSON.parse(value) ?? {};
  } catch {
    return {};
  }
}

export function readRoute(data, request, toLocal) {
  const p = data?.properties;
  check(p?.profile_contract_version === VERSION && p.segment_metadata_version === 1, 'unknown version');
  check(
    p.requested_profile === request.mobility_profile && p.preference === request.preference,
    'other request',
  );

  // The requirements it dropped have to be one of the steps we offered.
  const tier = request.tiers[p.fallback_level];
  check(
    tier &&
      sameValues(p.relaxed_criteria, tier.relaxed_criteria) &&
      sameValues(p.effective_options, tier.options),
    'unexpected requirements',
  );

  const { segments } = p;
  check(isLength(p.distance_m) && Array.isArray(segments) && segments.length === p.route_parts, 'bad length');
  if (!segments.length) {
    check(p.distance_m <= 0.01, 'no segments');
    return { error: 'same' };
  }

  const coords = [];
  const warnings = [];
  let length = 0;
  let poorSurface = 0;
  let steps = 0;
  let escalators = 0;
  let previous = {};
  for (const segment of segments) {
    const attributes = segment.atlas_attributes ?? {};
    const line = segment.geometry?.coordinates;
    check(
      segment.length_m > 0 && line?.length > 1 && line.every((c) => c.every(Number.isFinite)),
      'bad segment',
    );
    const points = line.map(toLocal);
    if (coords.length) {
      check(near(coords.at(-1), points[0], GAP), 'gap in the line');
      points.shift();
    }
    coords.push(...points);
    length += segment.length_m;
    if (attributes.surface_class === 'poor') poorSurface += segment.length_m;

    // One flight of stairs may consist of several segments of the same way.
    const tags = osmTags(attributes.routing_osm_tags);
    const current = {
      way: segment.atlas_fid,
      steps: tags.highway === 'steps' || attributes.fclass === 'steps',
      escalator: Boolean(tags.conveying) && tags.conveying !== 'no',
    };
    const continues = previous.way === current.way;
    if (current.steps && !(continues && previous.steps)) steps++;
    if (current.escalator && !(continues && previous.escalator)) escalators++;
    previous = current;

    if (segment.profile_violations?.length)
      warnings.push({
        coords: line.map(toLocal),
        reasons: segment.profile_violations,
        slope: Number.isFinite(attributes.slope_pct) ? Math.abs(attributes.slope_pct) : null,
        surface: attributes.surface ?? null,
        name: attributes.display_name || attributes.name || null,
        limit: request.tiers[0].options.maxSlope,
      });
  }
  check(Math.abs(length - p.distance_m) <= 0.1, 'length differs from segments');
  const drawn = data.features?.[0]?.geometry?.coordinates?.map(toLocal);
  check(
    drawn?.length === coords.length && drawn.every((point, i) => near(point, coords[i], GAP)),
    'line differs from segments',
  );

  const profile = p.elevation_profile;
  check(
    Array.isArray(profile) && profile.every((point) => point.length === 2 && point.every(Number.isFinite)),
    'bad elevation profile',
  );
  const heights = profile.length > 0;
  for (const value of [p.ascent_m, p.descent_m, p.estimated_minutes])
    check(heights ? isLength(value) : value === null, 'bad ascent or walking time');
  check(p.shade === null ? request.preference === 'balanced' : isShare(p.shade), 'bad shade');
  const coverage = p.attribute_coverage ?? {};
  check([coverage.surface, coverage.elevation, coverage.wheelchair].every(isShare), 'bad coverage');

  return {
    source: 'server',
    coords,
    length: p.distance_m,
    minutes: p.estimated_minutes,
    shade: p.shade,
    profile,
    ascent: p.ascent_m,
    descent: p.descent_m,
    steps,
    escalators,
    poorSurface: poorSurface / length,
    known: { surface: coverage.surface, slope: coverage.elevation, wheelchair: coverage.wheelchair },
    avoidWheelchairNo: Boolean(p.effective_options.avoidWheelchairNo),
    relaxed: p.relaxed_criteria,
    warnings,
    snaps: [p.snapped_start, p.snapped_end].map(toLocal),
    snapDistances: [p.start_snap_distance_m, p.end_snap_distance_m],
  };
}

// Answers that are final. Anything else (busy, out of reach, bad answer) is thrown as an
// ordinary error and the browser calculates the route itself.
const FINAL_ERRORS = { no_matching_snap: 'outside', same_point: 'same', no_route: 'disconnected' };

export async function requestRoute(api, request, toLocal, { signal, fetchImpl = fetch } = {}) {
  const response = await fetchImpl(new URL('v1/route', api), {
    method: 'POST',
    signal,
    credentials: 'omit',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  const data = await response.json();
  if (response.ok) return readRoute(data, request, toLocal);
  const error = FINAL_ERRORS[data?.error];
  if (!error) throw new Error(`Routing server: ${response.status} ${data?.error ?? ''}`);
  return {
    error: error === 'disconnected' && request.mobility_profile !== 'standard' ? 'profileBlocked' : error,
  };
}
