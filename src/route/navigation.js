// Following the route with the position of the device.
import { Marker } from 'maplibre-gl';
import { toLngLat, toLocal } from '../data/city.js';
import { $, h, setIcon } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { track } from '../lib/usage.js';
import { map } from '../map/map.js';
import { closePopup } from '../map/popup.js';
import { state } from '../state.js';
import { formatDuration, formatMetres, t } from '../i18n/index.js';
import { setNow } from '../ui/time.js';
import { findTurns, turnIcon } from './directions.js';
import { bearingAt, locate, measureLine, pointAt } from './line.js';
import { startAtMyLocation } from './waypoints.js';

const OFF_ROUTE = 35; // metres
const FIXES_OFF_ROUTE = 2; // one bad GPS fix is not a wrong turn
const ARRIVED = 20;
const ANNOUNCE = 150;
const SHADE_REFRESH = 2 * 60_000;

// Seen from above, pointing in the direction of travel.
const markers = import.meta.glob('../assets/markers/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
});

let trip = null;
let stopPositions = () => {};

export function setUpNavigation() {
  $('navigate').hidden = !navigator.geolocation;
  $('navigate').onclick = start;
  $('navigation-stop').onclick = stop;
  $('navigation-reroute').onclick = reroute;
  on('route', ({ error }) => {
    if (!trip || (!state.route && !error)) return;
    trip.waiting = false;
    if (state.route) follow(state.route);
    else show({ icon: 'alert-triangle', text: t(`status.${error}`), reroute: true });
  });
  on('mode', stop);
}

function start() {
  if (trip || !state.route) return;
  closePopup();
  trip = { marker: createMarker(), lock: null, refreshed: Date.now() };
  follow(state.route);
  state.navigating = true;
  document.body.classList.add('navigating');
  $('navigation').hidden = false;
  show({ icon: 'current-location', text: t('navigation.searching') });
  // Keeps the screen on while walking, where the browser allows it.
  navigator.wakeLock
    ?.request('screen')
    .then((lock) => {
      if (trip) trip.lock = lock;
      else lock.release();
    })
    .catch(() => {});
  const simulated = new URLSearchParams(location.search).get('simulation') === '1';
  stopPositions = simulated ? simulatePositions() : watchPositions();
  track('nav', 'start');
  emit('navigation');
}

function stop() {
  if (!trip) return;
  stopPositions();
  trip.marker.remove();
  trip.lock?.release().catch(() => {});
  trip = null;
  state.navigating = false;
  document.body.classList.remove('navigating');
  $('navigation').hidden = true;
  map.easeTo({ bearing: 0, duration: 400 });
  emit('navigation');
}

function follow(route) {
  Object.assign(trip, {
    line: measureLine(route.coords),
    turns: findTurns(route.coords),
    minutes: route.minutes,
    travelled: 0,
    fixesOff: 0,
  });
}

function createMarker() {
  const image = (name) => markers[`../assets/markers/${name}.svg`];
  const drawing = new DOMParser().parseFromString(image(state.profile) ?? image('standard'), 'image/svg+xml');
  const element = h('div', { class: 'navigation-marker' }, drawing.documentElement);
  return new Marker({ element, rotationAlignment: 'map' });
}

function watchPositions() {
  const watch = navigator.geolocation.watchPosition(
    ({ coords }) => move([coords.longitude, coords.latitude], coords.speed > 0.6 ? coords.heading : null),
    () => show({ icon: 'alert-triangle', text: t('navigation.noLocation') }),
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20_000 },
  );
  return () => navigator.geolocation.clearWatch(watch);
}

// ?simulation=1 walks the route at three times walking speed, for tests and demonstrations.
function simulatePositions() {
  let distance = 0;
  const step = () => {
    move(toLngLat(pointAt(trip.line, distance)), null);
    distance = Math.min(trip.line.length, distance + 4);
  };
  const interval = setInterval(step, 1000);
  step();
  return () => clearInterval(interval);
}

function move(position, heading) {
  const { line, marker } = trip;
  const { distance, along } = locate(line, toLocal(position), trip.travelled);
  if (distance > OFF_ROUTE) trip.fixesOff++;
  else {
    trip.fixesOff = 0;
    trip.travelled = Math.max(trip.travelled - 10, along);
  }
  const bearing = Number.isFinite(heading) ? heading : bearingAt(line, trip.travelled);
  marker.setLngLat(position).setRotation(bearing).addTo(map);
  map.easeTo({
    center: position,
    zoom: Math.max(map.getZoom(), 17.5),
    bearing,
    duration: 900,
    essential: true,
  });
  if (Date.now() - trip.refreshed > SHADE_REFRESH) {
    trip.refreshed = Date.now();
    setNow();
  }
  if (!trip.waiting) announce();
}

function announce() {
  const { line, travelled, turns, minutes } = trip;
  const remaining = line.length - travelled;
  const summary = [formatMetres(remaining)];
  if (minutes) summary.push(formatDuration((minutes * remaining) / line.length));
  const detail = summary.join(' · ');

  if (trip.fixesOff >= FIXES_OFF_ROUTE) {
    show({ icon: 'alert-triangle', text: t('navigation.offRoute'), detail, reroute: true });
    return;
  }
  if (remaining < ARRIVED) {
    if (!trip.arrived) track('nav', 'arrive');
    trip.arrived = true;
    show({ icon: 'flag', text: t('navigation.arrived') });
    return;
  }
  const next = turns.find(({ at }) => at > travelled + 3) ?? turns.at(-1);
  const distance = next.at - travelled;
  const straight = distance > ANNOUNCE && next.turn !== 'arrive';
  show({
    icon: turnIcon(straight ? 'straight' : next.turn),
    text: t(straight ? 'navigation.straight' : 'navigation.turn', {
      distance: formatMetres(distance),
      turn: t(`directions.${next.turn}`),
    }),
    detail,
  });
}

function show({ icon, text, detail = '', reroute: offer = false }) {
  setIcon($('navigation-icon'), icon);
  if ($('navigation-text').textContent !== text) $('navigation-text').textContent = text;
  $('navigation-detail').textContent = detail;
  $('navigation-reroute').hidden = !offer;
}

// The new start triggers the calculation; the "route" event continues the trip with it.
async function reroute() {
  track('nav', 'reroute');
  trip.waiting = true;
  show({ icon: 'refresh', text: t('navigation.recalculating') });
  const located = await startAtMyLocation({ enableHighAccuracy: true, timeout: 15_000, maximumAge: 5000 });
  if (!located && trip) {
    trip.waiting = false;
    announce();
  }
}
