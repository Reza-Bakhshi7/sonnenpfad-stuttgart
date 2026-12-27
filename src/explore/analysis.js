// District analysis: loads the sections, shows the matching ones on the map and publishes
// the figures for the panel.
import { cityFile, toLngLat } from '../data/city.js';
import { saveFile } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { feature, featureCollection } from '../lib/geo.js';
import { track } from '../lib/usage.js';
import { fitTo, map } from '../map/map.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';
import { isLoaded, loadDistricts, loadSections } from './districts.js';
import { exportColumns, fileName, placeColumns, toCsv, toGeoJson } from './export.js';
import {
  analysis,
  analysisActive,
  decodeFilters,
  encodeFilters,
  isAnalysisPlace,
  mapFilter,
  summarize,
} from './filters.js';
import { setTheme } from './panel.js';
import { PLACE_KINDS } from './places.js';
import { themeOf, THEMES } from './themes.js';

const DOWNLOAD_PAUSE = 400;
const STAIRS = '#4a4f54';
const WITHOUT_THEME = '#143959';
const FOCUS_PADDING = 80;

// What the panel shows. summary is null while nothing is chosen or data is loading.
export const result = { status: 'idle', summary: null, features: [] };
export let districtIndex = null;

let latest = 0;

export async function setUpAnalysis() {
  readAddress();
  try {
    districtIndex = await loadDistricts();
  } catch (error) {
    console.warn(error);
    publish('failed');
    return;
  }
  const query = new URLSearchParams(location.search);
  analysis.filters = decodeFilters(query.get('filter'), districtIndex.attributes);
  // Links from versions 0.19 to 0.21: steigungAb=5 means steeper than 5 % without stairs.
  const slope = Number.parseFloat(query.get('steigungAb'));
  if (Number.isFinite(slope) && !analysis.filters.length)
    analysis.filters = decodeFilters(
      `slope~gt~${Math.max(0, Math.min(30, slope))}~~1_stairs~exclude~yes~0`,
      districtIndex.attributes,
    );
  addLayers();
  on('mode', updateAnalysis);
  on('report', updateLayers);
  on('theme', updateLayers);
  followFirstFilter();
  await updateAnalysis({ fit: analysis.districts.size > 0 });
}

// The lines show what the first filter asks for. Every other theme can still be chosen afterwards.
export function followFirstFilter() {
  const theme = themeOf(analysis.filters[0]?.key);
  if (theme) setTheme(theme);
}

function readAddress() {
  for (const id of (new URLSearchParams(location.search).get('bezirke') ?? '').split(','))
    if (Number(id) >= 1 && Number(id) <= 23) analysis.districts.add(Number(id));
}

function writeAddress() {
  const url = new URL(location.href);
  const set = (name, value) => (value ? url.searchParams.set(name, value) : url.searchParams.delete(name));
  const exploring = state.mode === 'explore';
  set('mode', exploring && 'explore');
  set('bezirke', exploring && [...analysis.districts].sort((a, b) => a - b).join(','));
  set('filter', exploring && encodeFilters(analysis.filters));
  url.searchParams.delete('steigungAb');
  history.replaceState(null, '', url);
}

function publish(status, values = { summary: null, features: [] }) {
  Object.assign(result, values, { status });
  emit('analysis');
}

function addLayers() {
  const labels = districtIndex.districts.map(({ id, label, name }) => feature('Point', label, { id, name }));
  const data = {
    districts: districtIndex.boundaries,
    'district-names': featureCollection(labels),
    sections: featureCollection(),
    'way-focus': featureCollection(),
  };
  for (const [id, value] of Object.entries(data)) map.addSource(id, { type: 'geojson', data: value });

  const width = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
  const layer = (id, source, type, paint, extra = {}) =>
    map.addLayer(
      { id, source, type, paint, ...extra, layout: { ...extra.layout, visibility: 'none' } },
      'route-casing',
    );
  const round = { layout: { 'line-cap': 'round', 'line-join': 'round' } };
  layer('district-dim', 'districts', 'fill', { 'fill-color': '#edf1f2', 'fill-opacity': 0.55 });
  layer(
    'sections-other',
    'sections',
    'line',
    {
      'line-color': '#8d9aa3',
      'line-width': width(10, 0.5, 14.5, 1.4, 17, 2.2, 20, 4),
      'line-opacity': 0.45,
    },
    round,
  );
  layer(
    'way-focus',
    'way-focus',
    'line',
    { 'line-color': '#1a73e8', 'line-width': width(10, 4, 17, 9), 'line-opacity': 0.55 },
    round,
  );
  layer(
    'sections',
    'sections',
    'line',
    { 'line-width': width(10, 0.8, 12.5, 1.4, 14.5, 2.4, 17, 3.6, 20, 6) },
    round,
  );
  layer('district-borders', 'districts', 'line', {
    'line-color': '#56636a',
    'line-width': width(10, 0.8, 14, 1.6),
    'line-dasharray': [3, 2],
  });
  layer('district-chosen', 'districts', 'line', {
    'line-color': '#1a73e8',
    'line-width': width(10, 2, 14, 3.5),
  });
  layer(
    'district-names',
    'district-names',
    'symbol',
    { 'text-color': '#143959', 'text-halo-color': '#fff', 'text-halo-width': 1.6 },
    {
      maxzoom: 14.5,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': width(10, 11, 13, 14),
      },
    },
  );
  colorSections();
}

function colorSections() {
  if (!map.getLayer('sections')) return;
  map.setPaintProperty('sections', 'line-color', [
    'case',
    ['==', ['get', 'stairs'], 'yes'],
    STAIRS,
    THEMES[state.theme]?.colors ?? WITHOUT_THEME,
  ]);
}

function updateLayers() {
  const exploring = state.mode === 'explore' && !state.report;
  const active = exploring && analysisActive();
  const borders = exploring && (state.theme !== 'none' || active);
  const chosen = ['in', ['get', 'id'], ['literal', [...analysis.districts]]];
  const visible = {
    'district-borders': borders,
    'district-names': borders,
    'district-chosen': exploring && analysis.districts.size > 0,
    'district-dim': exploring && analysis.districts.size > 0,
    sections: active,
    'sections-other': active && analysis.filters.length > 0,
    'way-focus': active,
  };
  for (const [id, show] of Object.entries(visible))
    map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
  map.setFilter('district-chosen', chosen);
  map.setFilter('district-dim', ['!', chosen]);
  map.setFilter('sections', mapFilter(analysis));
  map.setFilter('sections-other', ['!', mapFilter(analysis)]);
  colorSections();
}

// Call after every change of `analysis`.
export async function updateAnalysis({ fit = false } = {}) {
  if (!districtIndex) return;
  const id = ++latest;
  updateLayers();
  writeAddress();
  if (state.mode !== 'explore' || !analysisActive()) {
    map.getSource('way-focus').setData(featureCollection());
    publish('idle');
    return;
  }
  const chosen = districtIndex.districts.filter(
    ({ id: district }) => !analysis.districts.size || analysis.districts.has(district),
  );
  if (fit && analysis.districts.size)
    fitTo(
      chosen.flatMap(({ bbox: [west, south, east, north] }) => [
        [west, south],
        [east, north],
      ]),
    );
  if (!chosen.every(isLoaded)) publish('loading');
  let loaded;
  try {
    loaded = await Promise.all(chosen.map((district) => loadSections(district, districtIndex.attributes)));
  } catch (error) {
    console.warn(error);
    if (id === latest) publish('failed');
    return;
  }
  if (id !== latest) return;
  const features = loaded.flat();
  showSections(features, chosen);
  publish('ready', {
    summary: summarize(
      features.map(({ properties }) => properties),
      analysis,
    ),
    features,
  });
}

// Copying 100,000 sections to the map takes a moment, so only when the districts changed.
let shownDistricts = '';
function showSections(features, chosen) {
  const key = chosen.map(({ id }) => id).join();
  if (key === shownDistricts) return;
  shownDistricts = key;
  map.getSource('sections').setData(featureCollection(features));
}

export function focusWay(features) {
  map.getSource('way-focus').setData(featureCollection(features));
  fitTo(
    features.flatMap(({ geometry }) => geometry.coordinates),
    { padding: FOCUS_PADDING, maxZoom: 17.5 },
  );
}

export function exportSections(format, matching, describe, onlyFiltered) {
  const filtered = onlyFiltered && analysis.filters.map(({ key }) => key);
  save(format, 'analyse', matching, exportColumns(districtIndex.attributes, filtered), {
    filters: analysis.filters.map(describe),
    source: districtIndex.source,
  });
  track('export', format);
}

export const loadPlaces = () => cityFile('tiles/places.json');

// One file per kind, so that each is a layer of its own in a GIS. Returns the kinds the area has none of.
export async function exportPlaces(format) {
  const places = (await loadPlaces()).filter(({ k, d }) => isAnalysisPlace(k, d));
  const missing = [];
  for (const place of PLACE_KINDS.filter(({ kind }) => analysis.placeKinds.has(kind))) {
    const features = places
      .filter(({ k }) => k === place.kind)
      .map((item) =>
        feature(
          'Point',
          toLngLat(item.p).map((degrees) => +degrees.toFixed(6)),
          item,
        ),
      );
    if (!features.length) {
      missing.push(place);
      continue;
    }
    // Browsers drop files when more than ten start at the same moment.
    await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_PAUSE));
    save(format, t(`place.${place.name}`), features, placeColumns(place, districtIndex.districts), {
      source: `Fußgängeratlas Stuttgart, Version ${state.city.sourceVersion} (Datenstand ${state.city.sourceDate})`,
    });
  }
  return missing;
}

function save(format, content, features, columns, about) {
  const names = districtIndex.districts
    .filter(({ id }) => analysis.districts.has(id))
    .map(({ name }) => name);
  const name = fileName(names, content);
  const [text, type] =
    format === 'csv'
      ? [toCsv(features, columns), 'text/csv;charset=utf-8']
      : [
          toGeoJson(features, columns, name, {
            area: names.join(', ') || t('analysis.wholeCity'),
            ...about,
          }),
          'application/geo+json',
        ];
  saveFile(new Blob([text], { type }), `${name}.${format}`);
}
