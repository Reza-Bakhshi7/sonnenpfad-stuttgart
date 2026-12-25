// Requirements of the mobility groups. The routing server applies the same table
// (services/profile-api-v1/sonnenpfad_profile_rules.py); change both together.
//
// avoid… and maxSlope exclude an edge only if the atlas documents the barrier. Edges
// without a value stay usable, cost a little more (unknownFactor) and are reported.
export const MOBILITY_PROFILES = {
  standard: { slopeMode: 'none', speedMpm: 75, ascentMinutesPer10m: 1 },
  wheelchair: {
    avoidSteps: true,
    avoidEscalators: true,
    avoidPoorSurface: true,
    avoidWheelchairNo: true,
    maxSlope: 6,
    slopeMode: 'both',
    slopeFactor: 0.9,
    surfaceFactor: 1.3,
    wayFactor: 1.1,
    wheelchairFactor: 1.4,
    unknownFactor: 0.65,
    speedMpm: 60,
    ascentMinutesPer10m: 1.4,
  },
  powerWheelchair: {
    avoidSteps: true,
    avoidEscalators: true,
    avoidPoorSurface: true,
    avoidWheelchairNo: true,
    maxSlope: 10,
    slopeMode: 'both',
    slopeFactor: 0.55,
    surfaceFactor: 1,
    wayFactor: 1,
    wheelchairFactor: 1.1,
    unknownFactor: 0.5,
    speedMpm: 75,
    ascentMinutesPer10m: 0.5,
  },
  walkingAid: {
    avoidSteps: true,
    avoidEscalators: true,
    avoidPoorSurface: true,
    maxSlope: 10,
    slopeMode: 'both',
    slopeFactor: 0.65,
    surfaceFactor: 0.9,
    wayFactor: 0.7,
    benchFactor: 1.2,
    shelterFactor: 0.35,
    unknownFactor: 0.45,
    speedMpm: 50,
    ascentMinutesPer10m: 1.6,
  },
  vision: {
    slopeMode: 'none',
    wayFactor: 0.9,
    crossingFactor: 1.5,
    stairGuidanceFactor: 1.2,
    unknownFactor: 0.25,
    speedMpm: 65,
    ascentMinutesPer10m: 1.1,
  },
  stroller: {
    avoidSteps: true,
    avoidEscalators: true,
    avoidPoorSurface: true,
    maxSlope: 12,
    slopeMode: 'both',
    slopeFactor: 0.7,
    downhillFactor: 0.25,
    surfaceFactor: 1,
    wayFactor: 1.2,
    benchFactor: 0.35,
    unknownFactor: 0.4,
    speedMpm: 65,
    ascentMinutesPer10m: 1.2,
  },
};

export function resolveOptions(options = {}) {
  const profile = options.mobilityProfile || 'standard';
  if (profile === 'custom') return { ...options };
  return { ...(MOBILITY_PROFILES[profile] ?? MOBILITY_PROFILES.standard), ...options };
}

export const hasRestrictions = (options) =>
  Boolean(
    options.avoidSteps ||
    options.avoidEscalators ||
    options.avoidPoorSurface ||
    options.avoidWheelchairNo ||
    options.maxSlope,
  );

// If no route meets every requirement, requirements are dropped one by one: gradient and
// surface first, stairs last. `relaxed` lists what was dropped, for the notice in the result.
export function relaxationTiers(options = {}) {
  const current = resolveOptions(options);
  const tiers = [{ options: { ...current }, relaxed: [] }];
  const relaxed = [];
  for (const [key, label, off] of [
    ['maxSlope', 'maxSlope', 0],
    ['avoidPoorSurface', 'poorSurface', false],
    ['avoidWheelchairNo', 'wheelchairNo', false],
    ['avoidEscalators', 'escalators', false],
    ['avoidSteps', 'steps', false],
  ]) {
    if (!current[key]) continue;
    current[key] = off;
    relaxed.push(label);
    tiers.push({ options: { ...current }, relaxed: [...relaxed] });
  }
  return tiers;
}
