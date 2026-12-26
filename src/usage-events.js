// Which events count for the statistics (worker/stats.js knows the same names). Route ends
// are only counted as districts, map views only as square kilometres.
import { inCity, toLocal } from './data/city.js';
import { loadDistricts } from './explore/districts.js';
import { districtAt } from './lib/geo.js';
import { on } from './lib/events.js';
import { track } from './lib/usage.js';
import { map } from './map/map.js';
import { state } from './state.js';

const VIEW_PAUSE = 3000;
const VIEW_ZOOM = 12;

export function setUpUsageEvents() {
  track('pv', state.mode);
  on('route', ({ error }) => {
    if (error) track('route_fail', error);
    if (!state.route) return;
    track('route', `${state.profile}|${state.preference}`);
    countDistricts(state.waypoints.map(({ point }) => point));
  });
  on('mode', () => track('mode', state.mode));
  on('view', () => state.view3d && track('view3d', 'on'));
  on('theme', () => state.theme !== 'none' && track('layer', state.theme));

  const counted = new Set();
  on('places', () => {
    for (const kind of state.placeKinds) {
      if (!counted.has(kind)) track('layer', `poi${kind}`);
      counted.add(kind);
    }
  });

  let timer = 0;
  let last = '';
  map.on('moveend', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const centre = map.getCenter().toArray();
      if (state.mode !== 'explore' || map.getZoom() < VIEW_ZOOM || !inCity(centre)) return;
      const cell = toLocal(centre)
        .map((metres) => Math.floor(metres / 1000))
        .join('_');
      if (cell !== last) track('view', cell);
      last = cell;
    }, VIEW_PAUSE);
  });
}

async function countDistricts(points) {
  const { boundaries } = await loadDistricts().catch(() => ({}));
  if (!boundaries) return;
  for (const point of points) {
    const id = districtAt(point, boundaries);
    if (id) track('route_area', id);
  }
}
