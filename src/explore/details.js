// Popups with everything the atlas knows about a path or a place.
import { cityFile, inCity, toLngLat } from '../data/city.js';
import { definitionList, h } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { feature, featureCollection } from '../lib/geo.js';
import { map } from '../map/map.js';
import { closePopup, openPopup } from '../map/popup.js';
import { isFlying } from '../route/preview.js';
import { state } from '../state.js';
import { formatNumber, formatTagValue, t } from '../i18n/index.js';
import { districtIndex } from './analysis.js';
import { CROSSING, CROSSING_QUALITY, PLACE_KINDS, PLACE_ROWS, placeValue } from './places.js';

const FROM_ZOOM = 14.5;
const TOLERANCE = 5; // pixels around the pointer

let request = 0;

export function setUpDetails() {
  map.on('click', open);
  map.on('mousemove', ({ point }) => {
    if (state.mode !== 'explore' || state.report) return;
    map.getCanvas().style.cursor = map.getZoom() >= FROM_ZOOM && itemAt(point) ? 'pointer' : '';
  });
  for (const event of ['mode', 'report']) on(event, closePopup);
  on('language', closePopup);
}

function itemAt({ x, y }) {
  const layers = ['places', 'sections', 'network-line'].filter(
    (id) => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none',
  );
  const box = [
    [x - TOLERANCE, y - TOLERANCE],
    [x + TOLERANCE, y + TOLERANCE],
  ];
  const found = map.queryRenderedFeatures(box, { layers });
  return layers.map((id) => found.find(({ layer }) => layer.id === id)).find(Boolean);
}

async function open({ point, lngLat }) {
  if (state.mode !== 'explore' || state.report || isFlying() || map.getZoom() < FROM_ZOOM) return;
  if (!inCity([lngLat.lng, lngLat.lat])) return;
  const id = ++request;
  const item = itemAt(point);
  closePopup();
  if (!item) return;

  const { properties, geometry, layer } = item;
  const isPlace = layer.id === 'places';
  select(geometry);
  const popup = openPopup(
    isPlace ? geometry.coordinates : lngLat,
    h('p', { class: 'card' }, t('details.loading')),
    () => select(null),
  );
  try {
    const card = isPlace
      ? placeCard(properties, (await tileDetails(properties)).places[properties.id])
      : layer.id === 'sections'
        ? sectionCard(properties)
        : pathCard((await tileDetails(properties)).lines[properties.edge]);
    if (id === request) popup.setDOMContent(card);
  } catch (error) {
    console.warn(error);
    if (id === request) popup.setDOMContent(h('p', { class: 'card' }, t('details.failed')));
    return;
  }
  // The map cuts lines at its own tiles; mark the whole piece.
  if (layer.id === 'network-line') {
    const { lines, edgeIds } = await cityFile(`tiles/paths/${properties.tile}.json`);
    if (id === request)
      select({ type: 'LineString', coordinates: lines[edgeIds.indexOf(properties.edge)].map(toLngLat) });
  }
}

const tileDetails = ({ tile }) => cityFile(`tiles/details/${tile}.json`);

const select = (geometry) =>
  map
    .getSource('selected')
    .setData(featureCollection(geometry ? [feature(geometry.type, geometry.coordinates)] : []));

function card(title, rows, source, ...extra) {
  const known = rows
    .map(([label, value, unit]) => [label, formatTagValue(value), unit])
    .filter(([, value]) => value !== null)
    .map(([label, value, unit]) => [label, unit ? `${value} ${unit}` : value]);
  return h(
    'article',
    { class: 'card' },
    h('h3', {}, title),
    ...extra,
    known.length ? definitionList(known) : h('p', {}, t('details.nothing')),
    h('small', {}, source),
  );
}

function atlasSource() {
  const { sourceVersion: version, sourceDate } = state.city;
  return t('details.source', { version, date: sourceDate.split('-').reverse().join('.') });
}

const rounded = (value, digits) =>
  value === null || value === undefined ? null : formatNumber(value, digits);

const surfaceClass = (value) => (value ? t(`surface.${['good', 'medium', 'poor'][value - 1]}`) : null);

const environment = (line) => [
  [t('theme.slope.name'), rounded(line.sl, 1), '%'],
  [t('theme.surface.name'), surfaceClass(line.su)],
  [t('theme.shadeSummer.name'), rounded(line.ss), '%'],
  [t('theme.shadeWinter.name'), rounded(line.sw), '%'],
  [t('theme.utciSummer.name'), rounded(line.us, 1), '°C'],
  [t('theme.utciWinter.name'), rounded(line.uw, 1), '°C'],
  [t('theme.noise.name'), line.n == null ? t('noise.quiet') : rounded(line.n), line.n == null ? '' : 'dB'],
  [t('theme.wind.name'), rounded(line.w, 2)],
];

function pathTitle({ steps, st: structure }) {
  if (steps) return t('details.stairs');
  if (structure & 1) return t('details.bridge');
  return t(structure & 2 ? 'details.tunnel' : 'details.path');
}

const pathCard = (line) => card(pathTitle(line), environment(line), atlasSource());

const SHOWN_ELSEWHERE = ['stairs', 'bridge', 'tunnel', 'surfaceQuality'];

function sectionCard(section) {
  const structure = (section.bridge === 'yes' ? 1 : 0) | (section.tunnel === 'yes' ? 2 : 0);
  const attributes = districtIndex.attributes
    .filter(({ key }) => section[key] !== undefined && !SHOWN_ELSEWHERE.includes(key))
    .filter(({ key, type }) => type === 'category' || key === 'width')
    .map(({ key, type, categories, ...names }) => [
      names[state.lang],
      type === 'number'
        ? rounded(section[key], 1)
        : categories.find(({ code }) => code === section[key])[state.lang],
      type === 'number' ? 'm' : '',
    ]);
  return card(
    section.name || pathTitle({ st: structure, steps: section.stairs === 'yes' }),
    [
      [t('details.district'), section.districtName],
      [t('details.length'), rounded(section.length), 'm'],
      ...environment(section),
      ...attributes,
      [t('details.atlasId'), section.wayId],
    ],
    t('details.analysisSource'),
  );
}

const placeRows = (name, details) =>
  PLACE_ROWS[name].map((row) => {
    const value = placeValue(details, row);
    return [t(`attribute.${row[0]}`), row[3] ? t(`value.${value}`) : value, row[2]];
  });

function placeCard({ k: kind, q: quality }, details = {}) {
  const { name } = PLACE_KINDS.find((place) => place.kind === kind);
  const title = t(`place.${name}`);
  if (kind === CROSSING) return crossingCard(title, quality, details);
  return card(title, placeRows(name, details), atlasSource());
}

function crossingCard(title, quality, details) {
  const { name, color } = CROSSING_QUALITY[quality] ?? CROSSING_QUALITY[0];
  return card(
    title,
    placeRows('crossing', details),
    atlasSource(),
    h('p', { class: 'crossing-quality', vars: { '--color': color } }, t(`crossing.${name}.name`)),
    h('p', { class: 'hint' }, t(`crossing.${name}.rule`)),
  );
}
