import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MAP_BOUNDS, MIN_ZOOM, MIN_ZOOM_3D } from '../config.js';
import { analysisActive } from '../explore/filters.js';
import { state } from '../state.js';
import { $, describe, isPhone, setPressed } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { t } from '../i18n/index.js';
import { baseStyle } from './basemap-style.js';
import { showBasemap } from './basemap.js';
import { addLayers } from './layers.js';

maplibregl.setWorkerUrl(workerUrl);

export let map = null;
// The background is remembered separately for both views. In 3D the drawn map comes first,
// because an aerial photo has the shadows of the moment it was taken.
const basemap = { flat: 'osm', city: 'vector' };
const currentView = () => (state.view3d ? 'city' : 'flat');
export const currentBasemap = () => basemap[currentView()];
let switching = false;

export function createMap() {
  map = new maplibregl.Map({
    container: 'map',
    style: baseStyle,
    bounds: state.city.bounds,
    fitBoundsOptions: { padding: mapPadding() },
    minZoom: MIN_ZOOM,
    maxZoom: 20,
    maxPitch: 0,
    maxBounds: MAP_BOUNDS,
    centerClampedToGround: true,
    attributionControl: false,
    locale: mapTexts(),
    canvasContextAttributes: { antialias: true },
  });
  map.touchPitch.disable();
  map.addControl(
    new maplibregl.AttributionControl({
      compact: false,
      customAttribution:
        '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>',
    }),
    'bottom-right',
  );
  map.getCanvas().addEventListener('contextmenu', (event) => event.preventDefault());
  setUpControls();

  return new Promise((resolve, reject) => {
    map.once('load', () => {
      addLayers(map);
      updateBasemap();
      resolve(map);
    });
    // Without WebGL the map reports an error and never loads.
    map.once('webglcontextcreationerror', reject);
  });
}

// Hills drawn from path heights (pipeline/generate_terrain.py), which come from the DGM1. The
// credit also covers the buildings, roofs and trees, which only appear together with them.
const terrainSource = () => ({
  type: 'raster-dem',
  tiles: [`${location.origin}/dem/{z}/{x}/{y}.png?v=${state.city.revision}`],
  tileSize: 256,
  minzoom: 12,
  maxzoom: 14,
  encoding: 'mapbox',
  bounds: state.city.bounds,
  attribution: '<a href="https://www.lgl-bw.de">LGL, www.lgl-bw.de</a>, dl-de/by-2-0',
});

const basemapInputs = () => $('basemap-menu').querySelectorAll('input');

function updateBasemap() {
  const selected = currentBasemap();
  for (const input of basemapInputs()) input.checked = input.value === selected;
  if (!map.getLayer('basemap-osm')) return; // still loading, the start calls this again
  const colored = state.theme !== 'none' || analysisActive() || state.report;
  showBasemap(map, selected, { view3d: state.view3d, exploring: state.mode === 'explore' && colored });
  emit('basemap');
}

const mapTexts = () => ({
  'Map.Title': t('map.label'),
  'Popup.Close': t('close'),
});

function setUpControls() {
  $('zoom-in').onclick = () => map.zoomIn();
  $('zoom-out').onclick = () => map.zoomOut();
  $('north').onclick = () => map.easeTo({ bearing: 0, duration: 400 });
  map.on('rotate', () => {
    const bearing = map.getBearing();
    $('north').hidden = Math.abs(bearing) < 0.5;
    $('north').style.setProperty('--bearing', `${-bearing}deg`);
  });
  $('view3d').onclick = () => setView3d(!state.view3d);

  for (const input of basemapInputs())
    input.onchange = () => {
      basemap[currentView()] = input.value;
      updateBasemap();
    };

  for (const event of ['mode', 'theme', 'analysis', 'report']) on(event, updateBasemap);
  on('language', () => {
    map.getCanvas().setAttribute('aria-label', t('map.label'));
    Object.assign(map._locale, mapTexts());
    labelViewButton();
  });
  labelViewButton();
}

function labelViewButton() {
  setPressed($('view3d'), state.view3d);
  $('view3d').textContent = state.view3d ? '2D' : '3D';
  describe($('view3d'), t(state.view3d ? 'map.show2d' : 'map.show3d'));
}

export async function setView3d(on3d) {
  if (switching || on3d === state.view3d) return;
  switching = true;
  state.view3d = on3d;
  $('view3d').disabled = true;
  labelViewButton();
  map.stop();

  if (on3d && !map.getSource('terrain')) {
    map.addSource('terrain', terrainSource());
    map.addSource('relief', terrainSource());
    map.addLayer(
      {
        id: 'relief',
        type: 'hillshade',
        source: 'relief',
        paint: {
          'hillshade-exaggeration': 0.25,
          'hillshade-shadow-color': '#425046',
          'hillshade-accent-color': '#647368',
        },
      },
      'network-line',
    );
  }
  map.setTerrain(on3d ? { source: 'terrain', exaggeration: 1 } : null);
  map.setLayoutProperty('relief', 'visibility', on3d ? 'visible' : 'none');
  updateBasemap();
  if (!on3d) map.setMinZoom(MIN_ZOOM);
  map.setMaxPitch(60);
  const zoom = Math.max(map.getZoom(), on3d ? MIN_ZOOM_3D : 0);
  await easeTo({ pitch: on3d ? 55 : 0, zoom, duration: 450, essential: true });
  if (on3d) {
    map.setMinZoom(MIN_ZOOM_3D); // only now, or the map would jump
    map.touchPitch.enable();
  } else {
    map.touchPitch.disable();
    map.setMaxPitch(0);
  }

  switching = false;
  $('view3d').disabled = false;
  emit('view');
}

function easeTo(options) {
  return new Promise((resolve) => {
    map.once('moveend', resolve);
    setTimeout(resolve, options.duration + 300); // the animation may be interrupted
    map.easeTo(options);
  });
}

export const isSwitchingView = () => switching;

// Free space around the visible part of the map, in pixels.
export function mapPadding() {
  if (!isPhone()) return { top: 80, right: 80, bottom: 170, left: 60 };
  const height = $('map').clientHeight;
  const sheet = height - $('panel').getBoundingClientRect().top;
  return { top: 76, right: 56, bottom: Math.min(sheet + 24, height * 0.6), left: 32 };
}

export function fitTo(points, options) {
  if (!points.length) return;
  const bounds = new maplibregl.LngLatBounds();
  for (const point of points) bounds.extend(point);
  map.fitBounds(bounds, {
    padding: mapPadding(),
    maxZoom: state.view3d ? 16.3 : 17,
    duration: 500,
    ...options,
  });
}
