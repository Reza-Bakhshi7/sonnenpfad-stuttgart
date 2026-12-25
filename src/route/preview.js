// Flight along the route in 3D.
import { toLngLat } from '../data/city.js';
import { $, describe, setIcon, setPressed } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { isSwitchingView, map, setView3d } from '../map/map.js';
import { closePopup } from '../map/popup.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';
import { bearingAt, measureLine, pointAt } from './line.js';
import { setPreviewing, showPosition } from './profile-chart.js';

const SPEED = 18; // metres per second at normal speed
const APPROACH = 650; // milliseconds from the current view to the start
const LOOK_AHEAD = 25;
const CAMERA = { zoom: 17, pitch: 50 };

let flight = null;
let frame = 0;

export const isFlying = () => flight !== null;

export function setUpPreview() {
  $('preview').onclick = start;
  $('preview-stop').onclick = () => stop(true);
  $('preview-pause').onclick = () => {
    flight.paused = !flight.paused;
    showControls();
  };
  for (const button of document.querySelectorAll('[data-speed]'))
    button.onclick = () => {
      flight.speed = Number(button.dataset.speed);
      showControls();
    };
  for (const event of ['route', 'mode', 'navigation']) on(event, () => stop());
  on('view', () => {
    if (!state.view3d) stop();
  });
  // The first touch of the map ends the flight and gives the camera back.
  for (const event of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'])
    map.on(event, ({ originalEvent }) => originalEvent && stop());
  document.addEventListener('visibilitychange', () => document.hidden && stop());
  document.addEventListener('keydown', ({ key }) => key === 'Escape' && stop(true));
}

function showControls() {
  $('preview-bar').hidden = !flight;
  if (!flight) return;
  setIcon($('preview-pause'), flight.paused ? 'player-play' : 'player-pause');
  describe($('preview-pause'), t(flight.paused ? 'preview.resume' : 'preview.pause'));
  for (const button of document.querySelectorAll('[data-speed]'))
    setPressed(button, Number(button.dataset.speed) === flight.speed);
}

async function start() {
  if (flight || !state.route || isSwitchingView()) return;
  const { route } = state;
  if (!state.view3d) await setView3d(true);
  if (state.route !== route) return;
  closePopup();
  map.stop();
  const camera = {
    center: map.getCenter().toArray(),
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
  };
  flight = {
    camera,
    line: measureLine(route.coords),
    distance: 0,
    bearing: camera.bearing,
    speed: 1,
    paused: false,
    started: performance.now(),
    last: performance.now(),
  };
  setPreviewing(true);
  showControls();
  frame = requestAnimationFrame(fly);
}

function fly(now) {
  const { camera, line } = flight;
  const seconds = Math.min(0.1, (now - flight.last) / 1000);
  flight.last = now;
  const approach = Math.min(1, (now - flight.started) / APPROACH);
  if (approach === 1 && !flight.paused)
    flight.distance = Math.min(line.length, flight.distance + seconds * SPEED * flight.speed);

  const turn = ((bearingAt(line, flight.distance, 2 * LOOK_AHEAD) - flight.bearing + 540) % 360) - 180;
  flight.bearing += turn * (1 - Math.exp(-seconds * 4));
  const target = toLngLat(pointAt(line, flight.distance));
  const mix = 1 - (1 - approach) ** 3;
  const between = (from, to) => from + (to - from) * mix;
  map.jumpTo({
    center: [between(camera.center[0], target[0]), between(camera.center[1], target[1])],
    zoom: between(camera.zoom, CAMERA.zoom),
    pitch: between(camera.pitch, CAMERA.pitch),
    bearing: flight.bearing,
  });
  showPosition(flight.distance / line.length);
  if (flight.distance >= line.length) stop();
  else frame = requestAnimationFrame(fly);
}

function stop(goBack = false) {
  if (!flight) return;
  const { camera } = flight;
  cancelAnimationFrame(frame);
  flight = null;
  setPreviewing(false);
  showControls();
  if (goBack) map.easeTo({ ...camera, duration: 500 });
}
