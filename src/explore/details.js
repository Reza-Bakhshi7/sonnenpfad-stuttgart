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
import { CROSSING, CROSSING_QUALITY, PLACE_KINDS } from './places.js';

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

const atlasSource = () => t('details.source', { date: state.city.sourceDate.split('-').reverse().join('.') });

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

// [label, property, unit] per kind of place; the short names come from the atlas export.
const PLACE_ROWS = {
  elevator: [
    ['doorWidth', 'dw', 'cm'],
    ['cabinWidth', 'cw', 'cm'],
    ['cabinLength', 'cl', 'cm'],
    ['wheelchair', 'wc'],
    ['connects', 'cf'],
    ['levels', 'lv'],
    ['speech', 'sp'],
    ['tactileWriting', 'tw'],
    ['access', 'ac'],
    ['operator', 'op'],
    ['recorded', 'dt'],
  ],
  ramp: [
    ['length', 'le', 'cm'],
    ['width', 'wi', 'cm'],
    ['slope', 'sl', '%'],
    ['crossSlope', 'cs', '%'],
    ['connects', 'cn'],
    ['recorded', 'dt'],
  ],
  escalator: [
    ['direction', 'di'],
    ['reversible', 'rv'],
    ['duration', 'du', 's'],
    ['connects', 'cn'],
    ['recorded', 'dt'],
  ],
  stairs: [
    ['steps', 'sc'],
    ['stepHeight', 'sh', 'cm'],
    ['handrailLeft', 'hl'],
    ['handrailRight', 'hr'],
    ['handrailCentre', 'hc'],
    ['bicycleRamp', 'bg'],
    ['connects', 'cn'],
    ['recorded', 'dt'],
  ],
  barrier: [
    ['type', 'bt'],
    ['type', 'gt'],
    ['passageWidth', 'wi', 'm'],
    ['wheelchair', 'wc'],
    ['access', 'ac'],
    ['onFoot', 'ft'],
    ['bicycle', 'bi'],
    ['locked', 'lk'],
    ['openingHours', 'oh'],
    ['operator', 'op'],
  ],
  loweredKerb: [
    ['kerb', 'kb'],
    ['kerbHeight', 'kh', 'cm'],
    ['tactilePaving', 'tp'],
    ['wheelchair', 'wc'],
    ['surface', 'sf'],
    ['crossing', 'cr'],
    ['island', 'is'],
  ],
  raisedKerb: [
    ['kerb', 'kb'],
    ['kerbHeight', 'kh', 'cm'],
    ['tactilePaving', 'tp'],
    ['wheelchair', 'wc'],
    ['surface', 'sf'],
  ],
  bench: [
    ['backrest', 'br'],
    ['armrest', 'ar'],
    ['seats', 'se'],
    ['wheelchair', 'wc'],
    ['covered', 'cv'],
    ['lit', 'li'],
    ['material', 'ma'],
    ['surface', 'sf'],
    ['access', 'ac'],
    ['openingHours', 'oh'],
  ],
  shelter: [
    ['type', 'ty'],
    ['bench', 'be'],
    ['bin', 'bi'],
    ['wheelchair', 'wc'],
    ['lit', 'li'],
    ['tactilePaving', 'tp'],
    ['departureBoard', 'db'],
    ['surface', 'sf'],
    ['covered', 'cv'],
    ['openingHours', 'oh'],
  ],
};

function placeCard({ k: kind, q: quality }, details = {}) {
  const { name } = PLACE_KINDS.find((place) => place.kind === kind);
  const title = t(`place.${name}`);
  if (kind === CROSSING) return crossingCard(title, quality, details);
  return card(
    title,
    PLACE_ROWS[name].map(([label, property, unit]) => [t(`attribute.${label}`), details[property], unit]),
    atlasSource(),
  );
}

// Signal crossings are stored as numbers: 1 yes, 2 no, 3 other, anything else unknown.
const CROSSING_ANSWERS = ['unknown', 'yes', 'no', 'other'];
const WHEELCHAIR_ANSWERS = ['unknown', 'yes', 'limited', 'no'];
const KERBS = ['unknown', 'lowered', 'flush', 'raised', 'none'];

function crossingCard(title, quality, details) {
  const answer = (value, answers = CROSSING_ANSWERS) => t(`value.${answers[value] ?? 'unknown'}`);
  const { name, color } = CROSSING_QUALITY[quality] ?? CROSSING_QUALITY[0];
  return card(
    title,
    [
      [t('attribute.sound'), answer(details.a)],
      [t('attribute.vibration'), answer(details.v)],
      [t('attribute.tactilePaving'), answer(details.t)],
      [t('attribute.wheelchair'), answer(details.w, WHEELCHAIR_ANSWERS)],
      [t('attribute.kerb'), answer(details.c, KERBS)],
      [t('attribute.button'), answer(details.b)],
      [t('attribute.island'), details.is],
      [t('attribute.marking'), details.mk],
      [t('attribute.lit'), details.li],
    ],
    atlasSource(),
    h('p', { class: 'crossing-quality', vars: { '--color': color } }, t(`crossing.${name}.name`)),
    h('p', { class: 'hint' }, t(`crossing.${name}.rule`)),
  );
}
