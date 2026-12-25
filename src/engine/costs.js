// Codes in the network files (pipeline/README.md describes the binary format).
const POOR = 3;
const MEDIUM = 2;
const UNKNOWN = 0;
const NOT_WHEELCHAIR = 3;
const LIMITED_WHEELCHAIR = 2;
const NO_AIDS = 1;
const FEW_AIDS = 2;

const EXPOSURE_WEIGHT = 1.6;
const UNKNOWN_SLOPE = 24; // percent assumed when gradients matter but none is recorded

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Gradient in percent, positive uphill in the walking direction; null if unknown.
export function directedSlope(edge, forward = true) {
  if (!Number.isFinite(edge.sf)) return null;
  return forward ? edge.sf : -edge.sf;
}

// Requirements that this edge breaks, in the order they are explained to the user.
export function edgeViolations(edge, forward, options = {}) {
  const violations = [];
  const slope = directedSlope(edge, forward);
  if (options.avoidSteps && edge.steps) violations.push('steps');
  if (options.avoidEscalators && edge.escalator) violations.push('escalator');
  if (options.avoidPoorSurface && edge.surface === POOR) violations.push('poorSurface');
  if (options.avoidWheelchairNo && edge.wheelchair === NOT_WHEELCHAIR) violations.push('wheelchairNo');
  if (options.maxSlope && slope !== null && Math.abs(slope) > options.maxSlope) violations.push('maxSlope');
  return violations;
}

export const edgeAllowed = (edge, options = {}) => edgeViolations(edge, true, options).length === 0;

// Factor on the length of an edge; 1 is a neutral metre.
export function edgeCost(edge, options = {}, shade = 0, forward = true) {
  const slope = directedSlope(edge, forward);
  const exposure = { shade: 1 - shade, sun: shade }[options.preference] ?? 0;
  let cost = 1 + exposure * EXPOSURE_WEIGHT * clamp(options.solarWeight ?? 1, 0, 1);

  const slopeMode = options.slopeMode || 'none';
  if (slopeMode !== 'none') {
    let effort = UNKNOWN_SLOPE;
    if (slope !== null) {
      if (slopeMode === 'uphill') effort = Math.max(0, slope);
      else if (slopeMode === 'downhill') effort = Math.max(0, -slope);
      else effort = Math.abs(slope);
    }
    cost += Math.min(5, effort / 6) * (options.slopeFactor ?? 1);
  }
  if (options.downhillFactor && slope !== null)
    cost += Math.min(3, Math.max(0, -slope) / 8) * options.downhillFactor;
  if (options.surfaceFactor)
    cost += ({ [POOR]: 2.5, [MEDIUM]: 0.7 }[edge.surface] ?? 0) * options.surfaceFactor;
  if (options.wayFactor) cost += ({ [POOR]: 1.7, [MEDIUM]: 0.35 }[edge.way] ?? 0) * options.wayFactor;
  if (options.wheelchairFactor)
    cost +=
      ({ [NOT_WHEELCHAIR]: 4, [LIMITED_WHEELCHAIR]: 1.3 }[edge.wheelchair] ?? 0) * options.wheelchairFactor;
  if (options.crossingFactor)
    cost += ({ [NO_AIDS]: 2.4, [FEW_AIDS]: 0.55 }[edge.crossing] ?? 0) * options.crossingFactor;
  if (options.stairGuidanceFactor && edge.steps) cost += (edge.handrail ? 0 : 1.2) + (edge.tactile ? 0 : 1.2);
  if (options.benchFactor)
    cost += clamp((Math.min(edge.bench ?? 1000, 1000) - 100) / 450, 0, 2) * options.benchFactor;
  if (options.shelterFactor)
    cost += clamp((Math.min(edge.shelter ?? 1000, 1000) - 200) / 650, 0, 1.2) * options.shelterFactor;
  if (options.unknownFactor) {
    const missing =
      Number(edge.surface === UNKNOWN) +
      Number(!Number.isFinite(edge.sf)) +
      Number(Boolean(options.avoidWheelchairNo) && edge.wheelchair === UNKNOWN);
    cost += missing * options.unknownFactor;
  }
  return cost;
}
