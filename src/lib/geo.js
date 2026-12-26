export function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export const pointInPolygon = (point, [outer, ...holes]) =>
  pointInRing(point, outer) && !holes.some((hole) => pointInRing(point, hole));

export const pointInMultiPolygon = (point, polygons) =>
  polygons.some((polygon) => pointInPolygon(point, polygon));

export function districtAt(point, { features }) {
  const inside = ({ geometry: { type, coordinates } }) =>
    type === 'Polygon' ? pointInPolygon(point, coordinates) : pointInMultiPolygon(point, coordinates);
  return features.find(inside)?.properties.id ?? null;
}

// The city data uses metres east and north of a fixed origin in Stuttgart.
export function createProjection({ origin, scale }) {
  return {
    toLocal: ([lon, lat]) => [(lon - origin[0]) * scale[0], (lat - origin[1]) * scale[1]],
    toLngLat: ([x, y]) => [origin[0] + x / scale[0], origin[1] + y / scale[1]],
  };
}

export const feature = (type, coordinates, properties = {}) => ({
  type: 'Feature',
  geometry: { type, coordinates },
  properties,
});

export const featureCollection = (features = []) => ({ type: 'FeatureCollection', features });

// Closest point of the segment a–b to p: `fraction` along it and distance in metres.
export function projectOnSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const squared = dx * dx + dy * dy;
  const fraction = squared
    ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / squared))
    : 0;
  const point = [a[0] + fraction * dx, a[1] + fraction * dy];
  return { fraction, point, distance: Math.hypot(p[0] - point[0], p[1] - point[1]) };
}

// Compass bearing in degrees from a to b (local metres).
export const bearingBetween = (a, b) => ((Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI + 360) % 360;
