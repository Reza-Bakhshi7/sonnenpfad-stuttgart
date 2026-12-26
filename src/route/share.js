// The state of the app in the address, so that a link opens the same route or map.
// Parameter names are part of links people have shared; do not rename them.
import { PLACE_KINDS } from '../explore/places.js';
import { THEMES } from '../explore/themes.js';
import { $ } from '../lib/dom.js';
import { isDate } from '../lib/time.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';
import { showToast } from '../ui/toast.js';
import { customOptions, PREFERENCES, PROFILES } from './options.js';

const oneOf = (value, allowed) => (allowed.includes(value) ? value : undefined);

function readPoint(text) {
  const point = (text ?? '').split(',').map(Number);
  return point.length === 2 && point.every(Number.isFinite) && point[0] && point[1] ? point : null;
}

export function readAddress(search) {
  const query = new URLSearchParams(search);
  const minutes = Number.parseInt(query.get('time'), 10);
  const on = (name) => query.get(name) === '1';
  return {
    lang: query.get('lang') === 'en' ? 'en' : 'de',
    mode: query.get('mode') === 'explore' ? 'explore' : 'route',
    date: isDate(query.get('date')) ? query.get('date') : undefined,
    minutes: Number.isFinite(minutes) ? Math.max(0, Math.min(1439, minutes)) : undefined,
    points: [readPoint(query.get('from')), readPoint(query.get('to'))],
    preference: oneOf(query.get('pref'), PREFERENCES),
    profile: oneOf(query.get('profile'), PROFILES),
    custom: {
      avoidSteps: on('steps'),
      avoidEscalators: on('escalators'),
      avoidPoorSurface: on('poorSurface'),
      avoidWheelchairNo: on('wheelchairNo'),
      // Links from the first versions only knew "gentle".
      slopeMode:
        oneOf(query.get('slope'), ['uphill', 'downhill', 'both']) ?? (on('gentle') ? 'both' : 'none'),
    },
    theme: oneOf(query.get('theme'), ['none', ...Object.keys(THEMES)]),
    placeKinds: (query.get('poi') ?? '')
      .split(',')
      .map(Number)
      .filter((kind) => PLACE_KINDS.some((place) => place.kind === kind)),
  };
}

function routeLink() {
  const coordinate = (value) => value.toFixed(6);
  const query = new URLSearchParams({
    lang: state.lang,
    from: state.waypoints[0].point.map(coordinate).join(','),
    to: state.waypoints[1].point.map(coordinate).join(','),
    date: state.date,
    time: state.minutes,
    pref: state.preference,
    profile: state.profile,
  });
  if (state.profile === 'custom') {
    const { avoidSteps, avoidEscalators, avoidPoorSurface, avoidWheelchairNo, slopeMode } = customOptions();
    if (avoidSteps) query.set('steps', 1);
    if (avoidEscalators) query.set('escalators', 1);
    if (avoidPoorSurface) query.set('poorSurface', 1);
    if (avoidWheelchairNo) query.set('wheelchairNo', 1);
    if (slopeMode !== 'none') query.set('slope', slopeMode);
  }
  return `${location.origin}/?${query}`;
}

export async function copyLink(url) {
  try {
    await navigator.clipboard.writeText(url);
    showToast(t('share.copied'));
  } catch {
    showToast(t('share.failed'));
  }
}

export function setUpSharing() {
  $('share').onclick = () => {
    const url = routeLink();
    history.replaceState(null, '', url);
    copyLink(url);
  };
}
