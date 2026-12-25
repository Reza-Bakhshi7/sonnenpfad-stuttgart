// Positions along a route line. All coordinates are local metres, distances run from the start.
import { bearingBetween, projectOnSegment } from '../lib/geo.js';

export function measureLine(coords) {
  const distances = [0];
  for (let i = 1; i < coords.length; i++) {
    const [a, b] = [coords[i - 1], coords[i]];
    distances.push(distances[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { coords, distances, length: distances.at(-1) };
}

export function pointAt({ coords, distances, length }, distance) {
  const target = Math.max(0, Math.min(length, distance));
  let low = 1;
  let high = distances.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (distances[middle] < target) low = middle + 1;
    else high = middle;
  }
  const [a, b] = [coords[low - 1], coords[low]];
  const part = distances[low] - distances[low - 1];
  const f = part ? (target - distances[low - 1]) / part : 0;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

// Direction of travel, averaged over a few metres so that small kinks do not turn the map.
export const bearingAt = (line, distance, span = 16) =>
  bearingBetween(pointAt(line, distance - span / 2), pointAt(line, distance + span / 2));

// Where on the route is someone standing at `point`? Where the route passes the same spot
// twice, the part ahead of `travelled` is preferred.
export function locate({ coords, distances }, point, travelled = 0) {
  let best = { score: Infinity };
  for (let i = 1; i < coords.length; i++) {
    const { fraction, distance } = projectOnSegment(point, coords[i - 1], coords[i]);
    const along = distances[i - 1] + fraction * (distances[i] - distances[i - 1]);
    const score = distance + (along < travelled - 25 ? 15 : 0);
    if (score < best.score) best = { score, distance, along };
  }
  return { distance: best.distance, along: best.along };
}

// Height at a distance, null where the elevation profile has a gap.
export function heightAt(profile, distance) {
  for (let i = 1; i < profile.length; i++) {
    const [a, b] = [profile[i - 1], profile[i]];
    if (distance > b[0]) continue;
    if (![...a, ...b].every(Number.isFinite)) return null;
    return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (distance - a[0]) / (b[0] - a[0] || 1)));
  }
  return profile.at(-1)?.[1] ?? null;
}
