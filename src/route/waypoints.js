// Start (0) and destination (1): their state and the pins on the map.
import { Marker } from 'maplibre-gl';
import { inCity } from '../data/city.js';
import { h } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { map } from '../map/map.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';
import { showToast } from '../ui/toast.js';

const pins = [null, null];

export function setWaypoint(index, point, { label = null, own = false } = {}) {
  state.waypoints[index] = point ? { point, label, own } : null;
  emit('waypoints');
}

export function swapWaypoints() {
  state.waypoints.reverse();
  emit('waypoints');
}

export const bothChosen = () => state.waypoints.every(Boolean);

export function waypointLabel({ point, label, own }) {
  if (own) return t('waypoint.myLocation');
  return label ?? `${t('waypoint.onMap')} ${point[1].toFixed(4)}, ${point[0].toFixed(4)}`;
}

export function setUpPins() {
  const draw = () =>
    state.waypoints.forEach((waypoint, i) => {
      if (!waypoint) {
        pins[i]?.remove();
        pins[i] = null;
        return;
      }
      pins[i] ??= new Marker({ element: h('div', { class: `pin pin-${'ab'[i]}` }, 'AB'[i]) });
      pins[i].setLngLat(waypoint.point).addTo(map);
    });
  on('waypoints', draw);
  draw();
}

export const currentPosition = (options) =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) reject(new Error('No geolocation'));
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => resolve([coords.longitude, coords.latitude]),
      reject,
      { timeout: 10_000, maximumAge: 60_000, ...options },
    );
  });

// Uses the device location as start. Returns false with a message if that is not possible.
export async function startAtMyLocation(options) {
  let point;
  try {
    point = await currentPosition(options);
  } catch {
    showToast(t('waypoint.noLocation'));
    return false;
  }
  if (!inCity(point)) {
    showToast(t('waypoint.outsideCity'));
    return false;
  }
  setWaypoint(0, point, { own: true });
  return true;
}
