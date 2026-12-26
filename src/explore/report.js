// The city report: slides through the topics, the 23 districts coloured on the map and a portrait
// of each district.
import { $, h, icon } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { featureCollection } from '../lib/geo.js';
import { cityFile, toLocal } from '../data/city.js';
import { fitTo, map } from '../map/map.js';
import { closePopup, openPopup } from '../map/popup.js';
import { tilesInView } from '../map/tiles.js';
import { state } from '../state.js';
import { formatNumber, t } from '../i18n/index.js';
import { districtIndex } from './analysis.js';
import { loadReport } from './districts.js';
import { badgeVars } from './place-symbols.js';
import { PLACE_KINDS } from './places.js';
import { classifier, houseColors, houseFeatures } from './report-houses.js';
import {
  cityValue,
  classesOf,
  colorsOf,
  isPath,
  placesOf,
  standOut,
  TOPICS,
  valuesOf,
} from './report-data.js';

const NAMES = Object.keys(TOPICS);
const LAYERS = ['report-fill', 'report-houses', 'report-borders', 'report-chosen', 'report-labels'];
const HOUSES_FROM = 13.5; // zoom level
const PARAM = 'bericht';

let report = null;
let [topic, relative, district] = [NAMES[0], true, null];
let houses = null;

// `bericht=slope` or `bericht=slope-10` for a district
export function setUpReport() {
  const [name, id] = (new URLSearchParams(location.search).get(PARAM) ?? '').split('-');
  if (name in TOPICS) {
    topic = name;
    district = districtIndex?.districts.find((item) => item.id === Number(id))?.id ?? null;
  }
  addLayers();
  for (const event of ['report', 'mode']) on(event, update);
  on('view', () => {
    if (isOpen()) map.setLayoutProperty('report-houses', 'visibility', state.view3d ? 'none' : 'visible');
    showFill();
    showHouses();
  });
  map.on('moveend', showHouses);
  on('language', render);
  map.on('click', ({ point, lngLat }) => {
    const id = districtAtPoint(point);
    if (!id) return;
    const value = map.getZoom() >= HOUSES_FROM ? houses?.valueAt(toLocal(lngLat.toArray())) : null;
    if (typeof value === 'number') openPopup(lngLat, placeCard(id, value));
    else showDistrict(id === district ? null : id);
  });
  map.on('mousemove', ({ point }) => {
    if (!isOpen()) return;
    const id = districtAtPoint(point);
    map.getCanvas().style.cursor = id ? 'pointer' : '';
    highlight(id);
  });
  update();
  return name in TOPICS;
}

const isOpen = () => state.report && state.mode === 'explore' && Boolean(report);
const districtAtPoint = (point) =>
  isOpen() ? map.queryRenderedFeatures(point, { layers: ['report-fill'] })[0]?.properties.id : undefined;

function addLayers() {
  if (!districtIndex) return;
  const hidden = { visibility: 'none' };
  const add = (id, source, type, paint, layout, before = 'route-casing') =>
    map.addLayer({ id, source, type, paint, layout: { ...layout, ...hidden } }, before);
  add('report-fill', 'districts', 'fill', { 'fill-color': '#fff' });
  showFill();
  map.addSource('report-houses', { type: 'geojson', data: featureCollection() });
  add('report-houses', 'report-houses', 'fill', {
    'fill-color': ['get', 'color'],
    'fill-outline-color': 'rgb(20 57 89 / 45%)',
    'fill-opacity': 0.92,
  });
  add('report-borders', 'districts', 'line', { 'line-color': '#fff', 'line-width': 1.5 });
  add('report-chosen', 'districts', 'line', { 'line-color': '#143959', 'line-width': 3.5 });
  add(
    'report-labels',
    'district-names',
    'symbol',
    { 'text-halo-width': 1.5 },
    {
      'text-font': ['Noto Sans Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 10, 10, 11, 12, 13, 15],
      'text-line-height': 1.15,
      'text-allow-overlap': true,
    },
    'city-line', // above the 3D city
  );
}

// Close up the houses carry the colour, so the districts step back.
function showFill() {
  const opacity = state.view3d ? [11, 0.5, 12.5, 0.12, 14, 0] : [12, 0.82, 13.5, 0.25, 15, 0.08];
  map.setPaintProperty('report-fill', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], ...opacity]);
}

let houseRequest = 0;
async function colorHouses(rows) {
  const id = ++houseRequest;
  const single = relative && topic in report.around.steps;
  const values = rows.map(({ value }) => value);
  const colors = await houseColors({
    grid: report.around,
    topic,
    rows,
    colors: colorsOf(topic),
    classOf: single
      ? classifier(
          values,
          rows.map((row) => row.class),
        )
      : null,
  }).catch((error) => console.warn(error));
  if (id !== houseRequest || !colors || !isOpen()) return;
  houses = colors;
  shownHouses = '';
  emit('houses', houses); // for the 3D view
  showHouses();
}

let shownHouses = '';
async function showHouses() {
  const flat = isOpen() && houses && !state.view3d && map.getZoom() >= HOUSES_FROM;
  if (!flat) return;
  const bounds = map.getBounds();
  const keys = tilesInView(
    state.city,
    toLocal(bounds.getSouthWest().toArray()),
    toLocal(bounds.getNorthEast().toArray()),
    toLocal(map.getCenter().toArray()),
    { limit: 24 },
  );
  const wanted = keys.toSorted().join();
  if (wanted === shownHouses) return;
  shownHouses = wanted;
  const tiles = await Promise.all(keys.map((key) => cityFile(`tiles/obstacles/${key}.json`))).catch((error) =>
    console.warn(error),
  );
  if (wanted !== shownHouses || !tiles) return;
  map
    .getSource('report-houses')
    .setData(featureCollection(tiles.flatMap((tile) => houseFeatures(tile, houses))));
}

function placeCard(id, value) {
  return h(
    'article',
    { class: 'card report-card' },
    h('h3', {}, t(`report.topics.${topic}.name`)),
    h('strong', {}, format(topic, value, true)),
    h('p', {}, t('report.around', { radius: report.around.radius })),
    h(
      'button',
      {
        type: 'button',
        class: 'text-button',
        onclick: () => {
          closePopup();
          showDistrict(id);
        },
      },
      `${nameOf(id)}: ${current().find((row) => row.id === id).text}`,
    ),
  );
}

let fitted = false;
async function update() {
  if (state.report && !report) {
    try {
      report = await loadReport();
    } catch (error) {
      console.warn(error);
      $('report').replaceChildren(h('p', { class: 'hint' }, t('analysis.failed')));
    }
  }
  const open = isOpen();
  document.body.classList.toggle('report', Boolean(open));
  writeAddress();
  if (!districtIndex) return;
  for (const id of LAYERS) map.setLayoutProperty(id, 'visibility', open ? 'visible' : 'none');
  map.setLayoutProperty('report-houses', 'visibility', open && !state.view3d ? 'visible' : 'none');
  if (!open) {
    houses = null;
    houseRequest++;
    emit('houses');
    return;
  }
  if (!fitted) fitTo(cityCorners(), { padding: { top: 24, right: 70, bottom: 36, left: 130 } });
  fitted = true;
  render();
}

const cityCorners = () =>
  districtIndex.districts.flatMap(({ bbox: [west, south, east, north] }) => [
    [west, south],
    [east, north],
  ]);

function writeAddress() {
  const url = new URL(location.href);
  if (state.report && state.mode === 'explore')
    url.searchParams.set(PARAM, district ? `${topic}-${district}` : topic);
  else url.searchParams.delete(PARAM);
  history.replaceState(null, '', url);
}

function showTopic(name) {
  topic = name;
  district = null;
  $('panel').scrollTop = 0;
  emit('report');
}

function showDistrict(id) {
  district = id;
  $('panel').scrollTop = 0;
  emit('report');
}

const step = (list, current, by) => list[(list.indexOf(current) + by + list.length) % list.length];

const nameOf = (id) => districtIndex.districts.find((item) => item.id === id).name;

function unitOf(name, isRelative) {
  if (isPath(report, name)) return isRelative ? '%' : 'km';
  return isRelative ? t('report.perKm2') : '';
}

function format(name, value, isRelative) {
  const counted = !isRelative && !isPath(report, name);
  const unit = unitOf(name, isRelative);
  return formatNumber(value, counted ? 0 : 1) + (unit && `\u00a0${unit}`);
}

// What the map, the list and the legend show for each district.
function current() {
  const values = valuesOf(report, topic, relative);
  const colors = colorsOf(topic);
  const classes = classesOf(values);
  // Ranking: place 1 is where most needs doing, as in the published table.
  const ranks = topic === 'ranking' && placesOf(values, 'low');
  return report.districts.map((id, i) => ({
    id,
    name: nameOf(id),
    value: values[i],
    class: classes[i],
    color: colors[classes[i]],
    text: ranks ? t('report.rank', { rank: ranks[i] }) : format(topic, values[i], relative),
  }));
}

function render() {
  if (!isOpen()) return;
  const rows = current();
  paintMap(rows);
  const focused = $('report').contains(document.activeElement) && document.activeElement.ariaLabel;
  $('report').replaceChildren(...(district ? portrait(district) : slide(rows)));
  // The buttons are new, the keyboard stays where it was.
  if (focused) $('report').querySelector(`[aria-label="${focused}"]`)?.focus();
  emit('legend');
}

const isDark = (color) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
  return 0.3 * r + 0.59 * g + 0.11 * b < 130;
};

function paintMap(rows) {
  const byId = (value) => ['match', ['get', 'id'], ...rows.flatMap((row) => [row.id, value(row)])];
  map.setPaintProperty('report-fill', 'fill-color', [...byId(({ color }) => color), '#fff']);
  map.setPaintProperty('report-labels', 'text-color', [
    ...byId(({ color }) => (isDark(color) ? '#fff' : '#0d2a43')),
    '#0d2a43',
  ]);
  map.setPaintProperty('report-labels', 'text-halo-color', [...byId(({ color }) => color), '#fff']);
  map.setLayoutProperty('report-labels', 'text-field', [...byId(({ name, text }) => `${name}\n${text}`), '']);
  highlight(null);
  colorHouses(rows);
}

function highlight(id) {
  map.setFilter('report-chosen', ['in', ['get', 'id'], ['literal', [id, district].filter(Boolean)]]);
  for (const row of $('report').querySelectorAll('[data-district]'))
    row.classList.toggle('near', Number(row.dataset.district) === id);
}

// Ranges of the colours; panel.js draws the legend.
export function reportLegend() {
  if (!isOpen()) return null;
  const rows = current();
  const colors = colorsOf(topic);
  const entries = colors.map((color, i) => {
    const members = rows.filter((row) => row.class === i).sort((a, b) => a.value - b.value);
    if (!members.length) return null;
    const [low, high] = [members[0].text, members.at(-1).text];
    return [color, low === high ? low : `${low.replace(/\u00a0.*/, '')} – ${high}`];
  });
  return {
    title: t(`report.topics.${topic}.name`),
    entries: entries.filter(Boolean),
    help: relative && topic in report.around.steps && t('report.houses', { radius: report.around.radius }),
  };
}

function symbolOf(name) {
  const { icon: symbol, place } = TOPICS[name];
  if (symbol) return icon(symbol);
  const vars = badgeVars(PLACE_KINDS.find((kind) => kind.name === place));
  return h('span', { class: 'place-symbol', vars });
}

function head(title, back, forward) {
  const button = (name, label, onclick) =>
    h('button', { type: 'button', class: 'icon-button', 'aria-label': t(label), onclick }, icon(name));
  return h(
    'header',
    { class: 'report-head' },
    button('chevron-left', 'report.back', back),
    title,
    button('chevron-right', 'report.next', forward),
  );
}

function slide(rows) {
  const { good } = TOPICS[topic];
  const choice = h(
    'select',
    { 'aria-label': t('report.topic'), onchange: () => showTopic(choice.value) },
    NAMES.map((name) => new Option(t(`report.topics.${name}.name`), name, false, name === topic)),
  );
  const next = step(NAMES, topic, 1);
  const isRanking = topic === 'ranking';
  const sorted = rows.toSorted((a, b) => (isRanking ? a.value - b.value : b.value - a.value));
  const highest = Math.max(...rows.map(({ value }) => value));
  const [few, many] = [sorted.toReversed(), sorted];
  const lowIsGood = isRanking || good === 'low';
  const [best, worst] = lowIsGood ? [few, many] : [many, few];
  // Plain numbers also depend on the size of a district, so the words only say "most" and "least".
  const [bestText, worstText] = isRanking
    ? ['best', 'first']
    : good && relative
      ? ['best', 'worst']
      : lowIsGood
        ? ['least', 'most']
        : ['most', 'least'];

  return [
    head(
      choice,
      () => showTopic(step(NAMES, topic, -1)),
      () => showTopic(next),
    ),
    h('progress', {
      max: NAMES.length,
      value: NAMES.indexOf(topic) + 1,
      'aria-label': t('report.progress', { number: NAMES.indexOf(topic) + 1, total: NAMES.length }),
    }),
    h(
      'div',
      { class: 'report-figure' },
      symbolOf(topic),
      h(
        'strong',
        {},
        isRanking ? sorted[0].name : format(topic, cityValue(report, topic, relative), relative),
      ),
      h('p', {}, t(`report.topics.${topic}.text`)),
    ),
    !isRanking && unitSwitch(),
    h(
      'div',
      { class: 'report-ends' },
      ends(good ? 'good' : '', `report.${bestText}`, best),
      ends(good ? 'bad' : '', `report.${worstText}`, worst),
    ),
    h(
      'ol',
      { class: 'report-bars' },
      sorted.map(({ id, name, value, color, text }) =>
        h(
          'li',
          {},
          h(
            'button',
            {
              type: 'button',
              'data-district': id,
              vars: { '--color': color, '--length': `${highest ? (100 * value) / highest : 0}%` },
              onclick: () => showDistrict(id),
              onmouseenter: () => highlight(id),
              onmouseleave: () => highlight(null),
            },
            h('span', {}, name),
            h('i', { 'aria-hidden': 'true' }),
            h('b', {}, text),
          ),
        ),
      ),
    ),
    note(),
    h(
      'button',
      { type: 'button', class: 'primary', onclick: () => showTopic(next) },
      t('report.nextTopic', { name: t(`report.topics.${next}.name`) }),
      icon('chevron-right'),
    ),
  ].filter(Boolean);
}

// The three districts at one end, or how many share a zero.
function ends(kind, label, rows) {
  const zeros = rows.filter(({ value }) => value === 0).length;
  const names =
    zeros > 3 && rows[0].value === 0
      ? [h('span', {}, t('report.none', { count: zeros }))]
      : rows
          .slice(0, 3)
          .map(({ id, name }) => h('button', { type: 'button', onclick: () => showDistrict(id) }, name));
  return h('div', { class: kind }, h('h3', {}, t(label)), names);
}

function unitSwitch() {
  const kind = isPath(report, topic) ? 'paths' : 'objects';
  return h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-label': t('report.unit') },
    [true, false].map((value) =>
      h(
        'label',
        {},
        h('input', {
          type: 'radio',
          name: 'report-unit',
          checked: value === relative,
          onchange: () => {
            relative = value;
            render();
            $('report').querySelector('[name="report-unit"]:checked').focus();
          },
        }),
        h('span', {}, t(`report.${kind}.${value ? 'relative' : 'absolute'}`)),
      ),
    ),
  );
}

function note() {
  const key = topic === 'ranking' || topic === 'surface' ? topic : isPath(report, topic) ? '' : 'objects';
  return key && h('p', { class: 'hint' }, t(`report.notes.${key}`));
}

function portrait(id) {
  const index = report.districts.indexOf(id);
  const ids = districtIndex.districts.map((item) => item.id);
  const { strong, weak } = standOut(report, index);
  const list = (kind, label, topics, texts) =>
    topics.length > 0 &&
    h(
      'div',
      { class: kind },
      h('h3', {}, t(label)),
      topics.map(({ topic: name }) =>
        h('button', { type: 'button', onclick: () => showTopic(name) }, t(`report.${texts}.${name}`)),
      ),
    );
  return [
    head(
      h('h2', {}, nameOf(id)),
      () => showDistrict(step(ids, id, -1)),
      () => showDistrict(step(ids, id, 1)),
    ),
    h(
      'div',
      { class: 'report-figure' },
      icon('flag'),
      h('strong', {}, t('report.rank', { rank: placesOf(report.ranking, 'low')[index] })),
      h('p', {}, t('report.topics.ranking.portrait')),
    ),
    h(
      'div',
      { class: 'report-ends' },
      [
        list('good', 'report.strengths', strong, 'strong'),
        list('bad', 'report.weaknesses', weak, 'weak'),
      ].filter(Boolean),
    ),
    h(
      'ul',
      { class: 'report-topics' },
      NAMES.filter((name) => name !== 'ranking').map((name) => topicRow(name, index)),
    ),
    h(
      'button',
      { type: 'button', class: 'secondary', onclick: () => showDistrict(null) },
      t('report.overview'),
    ),
  ];
}

// One line per topic: where the district stands between the worst and the best.
function topicRow(name, index) {
  const { good } = TOPICS[name];
  const values = valuesOf(report, name, true);
  const place = placesOf(values, good)[index];
  const last = Math.max(...placesOf(values, good));
  const color = colorsOf(name)[classesOf(values)[index]];
  return h(
    'li',
    {},
    h(
      'button',
      {
        type: 'button',
        vars: { '--color': color, '--place': (last - place) / Math.max(1, last - 1) },
        onclick: () => showTopic(name),
      },
      symbolOf(name),
      h('span', {}, t(`report.topics.${name}.name`)),
      h('i', { 'aria-hidden': 'true' }),
      h('b', {}, format(name, values[index], true)),
    ),
  );
}
