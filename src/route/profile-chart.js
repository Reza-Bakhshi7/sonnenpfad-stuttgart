// Elevation chart below the result. Pointing at it shows the place on the map.
import { Marker } from 'maplibre-gl';
import { toLngLat } from '../data/city.js';
import { $, svg } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { map } from '../map/map.js';
import { state } from '../state.js';
import { formatKilometres, formatNumber, t } from '../i18n/index.js';
import { bearingAt, heightAt, measureLine, pointAt } from './line.js';

const WIDTH = 300;
const HEIGHT = 80;
const TOP = 6;
const STEP = 0.02; // share of the route per arrow key

let line = null;
let marker = null;
let share = 0;
let previewing = false;

// Small hills must not look like mountains: the axis spans at least 35 m, and more on
// long routes.
export function heightRange(profile) {
  const points = profile.filter((point) => point.every(Number.isFinite));
  if (points.length < 2) return null;
  const heights = points.map(([, height]) => height);
  const lowest = Math.min(...heights);
  const highest = Math.max(...heights);
  const total = points.at(-1)[0] || 1;
  const range = Math.max(35, (highest - lowest) * 1.6, total * 0.012);
  const low = (lowest + highest - range) / 2;
  return { low, high: low + range, lowest, highest, total };
}

// One line per uninterrupted stretch: unknown heights stay a visible gap.
export function profilePaths(profile, { low, high, total }) {
  const parts = [[]];
  for (const [distance, height] of profile) {
    if (!Number.isFinite(height)) {
      if (parts.at(-1).length) parts.push([]);
      continue;
    }
    const x = (distance / total) * WIDTH;
    const y = TOP + ((high - height) / (high - low)) * (HEIGHT - TOP);
    parts.at(-1).push([x.toFixed(2), y.toFixed(2)]);
  }
  const drawn = parts.filter((points) => points.length > 1);
  const path = (points) => `M${points.map((point) => point.join(' ')).join('L')}`;
  return {
    line: drawn.map(path).join(''),
    area: drawn.map((points) => `${path(points)}V${HEIGHT}H${points[0][0]}Z`).join(''),
  };
}

export function setUpProfileChart() {
  const chart = $('profile-chart');
  on('route', () => {
    hidePosition();
    draw();
  });
  on('language', draw);

  const shareAt = ({ clientX }) => {
    const { left, width } = chart.getBoundingClientRect();
    return (clientX - left) / width;
  };
  const point = (event) => {
    if (!previewing) showPosition(shareAt(event));
  };
  const leave = () => {
    if (!previewing) hidePosition();
  };
  chart.onpointermove = point;
  chart.onpointerdown = point;
  chart.onpointerleave = leave;
  chart.onblur = leave;
  chart.onkeydown = (event) => {
    const next = { ArrowLeft: share - STEP, ArrowRight: share + STEP, Home: 0, End: 1 }[event.key];
    if (next === undefined || previewing) return;
    event.preventDefault();
    showPosition(next);
  };
}

function draw() {
  const { route } = state;
  const range = route && heightRange(route.profile);
  $('profile').hidden = !range;
  line = route && measureLine(route.coords);
  if (!range) return;
  const { line: outline, area } = profilePaths(route.profile, range);
  $('profile-chart').replaceChildren(
    svg('path', { class: 'profile-area', d: area }),
    svg('path', { class: 'profile-line', d: outline }),
    svg('path', { class: 'profile-cursor', d: '' }),
  );
  const height = (value) => (Number.isFinite(value) ? `${formatNumber(value)} m` : '–');
  $('profile-climb').textContent = t('profileChart.climb', {
    up: height(route.ascent),
    down: height(route.descent),
  });
  $('profile-high').textContent = height(range.high);
  $('profile-low').textContent = height(range.low);
  $('profile-end').textContent = formatKilometres(range.total);
}

export function showPosition(value) {
  if (!line) return;
  share = Math.max(0, Math.min(1, value));
  const distance = share * line.length;
  marker ??= new Marker({
    element: Object.assign(document.createElement('div'), { className: 'position-arrow' }),
    rotationAlignment: 'map',
    pitchAlignment: 'map',
  });
  marker
    .setLngLat(toLngLat(pointAt(line, distance)))
    .setRotation(bearingAt(line, distance))
    .addTo(map);

  const { profile } = state.route;
  const travelled = share * (profile.at(-1)?.[0] ?? line.length);
  const height = heightAt(profile, travelled);
  const text = [formatKilometres(travelled), height !== null && `${formatNumber(height)} m`]
    .filter(Boolean)
    .join(' · ');
  $('profile-position').textContent = text;
  const chart = $('profile-chart');
  chart.querySelector('.profile-cursor')?.setAttribute('d', `M${share * WIDTH} 0V${HEIGHT}`);
  chart.setAttribute('aria-valuenow', Math.round(share * 100));
  chart.setAttribute('aria-valuetext', text);
}

export function hidePosition() {
  marker?.remove();
  marker = null;
  share = 0;
  $('profile-position').textContent = '';
  $('profile-chart').querySelector('.profile-cursor')?.setAttribute('d', '');
}

// During the 3D preview the camera moves the position, not the pointer.
export function setPreviewing(value) {
  previewing = value;
  if (!value) hidePosition();
}
