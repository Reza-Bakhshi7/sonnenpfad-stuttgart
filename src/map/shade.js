// The shadow picture on the map. It is drawn in a worker for the visible area and appears in
// 3D, when switched on, and next to a route on phones and during navigation.
import { state } from '../state.js';
import { cityFile, toLocal } from '../data/city.js';
import { shadowOpacity } from '../engine/shade-raster.js';
import { $, isPhone, setPressed } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { berlinToDate, hasLeaves } from '../lib/time.js';
import { track } from '../lib/usage.js';
import { t } from '../i18n/index.js';
import { showToast } from '../ui/toast.js';
import { aroundRoute } from './display.js';
import { currentBasemap, isSwitchingView, map } from './map.js';
import { tilesInView } from './tiles.js';

const FROM_ZOOM = 14;
const MAX_TILES = 16;
const MAX_PIXELS = 2048;

let switchedOn = false;
let switchedOnOnce = false;
let worker;
let busy = false;
let waiting = null;
let obstacleTiles = '';
let latest = 0;
let timer = 0;

const active = () => switchedOn || state.view3d || aroundRoute();

export function setUpShade() {
  $('shade').onclick = () => {
    setShade(!switchedOn);
    if (!switchedOn) return;
    track('shade', 'on');
    if (map.getZoom() < FROM_ZOOM) showToast(t('shade.zoomIn'));
  };
  map.on('moveend', () => refreshSoon(400));
  for (const event of ['view', 'route', 'navigation', 'mode']) on(event, () => refreshSoon(200));
  on('route', showShadeOnce);
  on('time', () => refreshSoon(0));
  on('forecast', updateOpacity);
  on('basemap', updateOpacity);
}

function setShade(value) {
  switchedOn = value;
  setPressed($('shade'), value);
  refreshSoon(0);
}

// The first shady or sunny route also shows where the shade is.
function showShadeOnce() {
  if (switchedOnOnce || isPhone() || !state.route || state.preference === 'balanced') return;
  switchedOnOnce = true;
  setShade(true);
}

function refreshSoon(delay) {
  clearTimeout(timer);
  timer = setTimeout(() => refresh().catch((error) => console.warn('Shade:', error)), delay);
}

async function refresh() {
  if (!active() || map.getZoom() < FROM_ZOOM || isSwitchingView()) {
    latest++;
    map.setLayoutProperty('shade', 'visibility', 'none');
    return;
  }
  const id = ++latest;
  const bounds = map.getBounds();
  const [west, south] = toLocal(bounds.getSouthWest().toArray());
  const [east, north] = toLocal(bounds.getNorthEast().toArray());
  const centre = map.getCenter().toArray();
  const keys = tilesInView(state.city, [west, south], [east, north], toLocal(centre), {
    limit: MAX_TILES,
    bearing: map.getBearing(),
  });
  const signature = [state.view3d, ...keys.toSorted()].join();
  let obstacles;
  if (signature !== obstacleTiles) {
    const tiles = await Promise.all(keys.map((key) => cityFile(`tiles/obstacles/${key}.json`)));
    if (id !== latest) return;
    obstacles = {
      buildings: tiles.flatMap((tile) => tile.buildings),
      trees: state.view3d ? [] : tiles.flatMap((tile) => tile.trees),
      measuredTrees: state.view3d ? keys : [], // the shadows belong to the trees that are shown
    };
    obstacleTiles = signature;
  }

  const { clientWidth, clientHeight } = map.getCanvas();
  const ratio = Math.min(devicePixelRatio, 2);
  const scale = Math.min(ratio, MAX_PIXELS / Math.max(clientWidth, clientHeight));
  draw({
    id,
    obstacles: obstacles ?? waiting?.obstacles,
    time: berlinToDate(state.date, state.minutes).toISOString(),
    leaves: hasLeaves(state.date),
    centre,
    view: {
      west,
      south,
      east,
      north,
      width: Math.round(clientWidth * scale),
      height: Math.round(clientHeight * scale),
    },
    corners: [
      [bounds.getWest(), bounds.getNorth()],
      [bounds.getEast(), bounds.getNorth()],
      [bounds.getEast(), bounds.getSouth()],
      [bounds.getWest(), bounds.getSouth()],
    ],
  });
}

// While one picture is being drawn only the newest request waits, so that dragging the
// time slider never queues up work.
function draw(request) {
  if (busy) {
    waiting = request;
    return;
  }
  busy = true;
  if (!worker) {
    worker = new Worker(new URL('../workers/shade-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      show(data);
      finish();
    };
    worker.onerror = (event) => {
      console.warn('Shade:', event.message);
      finish();
    };
  }
  worker.postMessage(request);
}

function finish() {
  busy = false;
  const next = waiting;
  waiting = null;
  if (next) draw(next);
}

function show({ picture, corners }) {
  if (active() && map.getZoom() >= FROM_ZOOM) {
    const source = map.getSource('shade');
    const canvas = source.getCanvas();
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext('2d').drawImage(picture, 0, 0);
    source.setCoordinates(corners);
    // The layer reads the canvas only while "playing"; one frame is enough.
    source.play();
    map.once('render', () => source.pause());
    map.setLayoutProperty('shade', 'visibility', 'visible');
    updateOpacity();
  }
  picture.close();
}

// On the dark aerial photo the shadows have to be stronger to be seen.
function updateOpacity() {
  const opacity = shadowOpacity(state.sun?.altitude, state.forecast?.directSun);
  map.setPaintProperty('shade', 'raster-opacity', currentBasemap() === 'aerial' ? opacity * 1.6 : opacity);
}
