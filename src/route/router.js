// Sends start, destination and options to the route worker and stores the answer in the state.
import { ROUTING_API } from '../config.js';
import { cityBase, inCity, routingServerEnabled } from '../data/city.js';
import { $, isPhone } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { berlinToDate, hasLeaves } from '../lib/time.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';
import { setNow } from '../ui/time.js';
import { routeOptions } from './options.js';
import { bothChosen, startAtMyLocation } from './waypoints.js';

const TIME_PAUSE = 250;

let worker;
let latest = 0;
let pending = false;
let message = 'start';
let timer = 0;

export function setUpRouter() {
  worker = new Worker(new URL('../workers/route-worker.js', import.meta.url), { type: 'module' });
  worker.postMessage({
    type: 'init',
    city: state.city,
    base: cityBase,
    server: routingServerEnabled ? ROUTING_API : null,
  });
  worker.onmessage = ({ data }) => receive(data);
  worker.onerror = (event) => {
    console.error('Route worker:', event.message);
    receive({ id: latest, route: { error: 'failed' } });
  };

  on('waypoints', () => {
    cancel();
    // On a phone the destination is enough: the route starts at the own location.
    const typing = document.body.classList.contains('searching');
    if (bothChosen() || (isPhone() && state.waypoints[1] && !typing)) calculate();
    else say('start');
  });
  on('time', () => {
    clearTimeout(timer);
    // Nobody wants to be sent another way halfway because the sun has moved.
    if (state.preference !== 'balanced' && !state.navigating) timer = setTimeout(recalculate, TIME_PAUSE);
  });
  setPending(false);
  on('language', () => say(message));
  $('calculate').onclick = calculate;
  if (bothChosen()) calculate();
  else say('start');
}

function say(key) {
  message = key;
  $('status').textContent = key ? t(`status.${key === 'start' && isPhone() ? 'startPhone' : key}`) : '';
  $('status').classList.toggle('error', !['', 'start', 'calculating'].includes(key));
}

function setPending(value) {
  pending = value;
  $('calculate').disabled = value;
  $('route-panel').classList.toggle('calculating', value);
}

function setRoute(route, direct = null, error = null) {
  if (!route && !state.route && !error) return;
  state.route = route;
  state.directRoute = direct;
  emit('route', { error });
}

function cancel() {
  latest++;
  clearTimeout(timer);
  setPending(false);
  setRoute(null);
}

// After a change of time, profile or preference. Does nothing before the first route.
export function recalculate() {
  if (state.mode === 'route' && (state.route || pending)) calculate();
}

export async function calculate() {
  const [start, destination] = state.waypoints;
  if (!destination) {
    say('noDestination');
    $('destination').focus();
    return;
  }
  if (!start) {
    // Phones start at the own location unless a start was typed in.
    if (isPhone() && !$('start').value) {
      if (!(await startAtMyLocation())) say('noStart');
      return;
    }
    say('noStart');
    $('start').focus();
    return;
  }
  if (![start, destination].every(({ point }) => inCity(point))) {
    say('outsideCity');
    return;
  }
  // A phone route is for walking now; there is no time slider.
  if (isPhone()) setNow();
  clearTimeout(timer);
  setPending(true);
  say('calculating');
  worker.postMessage({
    id: ++latest,
    start: start.point,
    end: destination.point,
    options: routeOptions(),
    time: berlinToDate(state.date, state.minutes).toISOString(),
    leaves: hasLeaves(state.date),
  });
}

function receive({ id, route, direct }) {
  if (id !== latest) return;
  setPending(false);
  if (route.error) {
    say(route.error);
    setRoute(null, null, route.error);
    return;
  }
  say('');
  setRoute(route, direct);
}
