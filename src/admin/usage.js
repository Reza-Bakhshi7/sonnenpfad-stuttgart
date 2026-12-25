import { $, h } from '../lib/dom.js';
import { createProjection } from '../lib/geo.js';
import { barList, cellMap, columnChart, fillTable, formatCount, lineChart, percent } from './charts.js';
import { LABELS, nameOf, PREFERENCES } from './labels.js';
import { groupDays, listDays } from './periods.js';

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const SERIES = {
  visitors: { name: 'Besucher', color: 'var(--series-1)' },
  pv: { name: 'Aufrufe', color: 'var(--series-2)' },
};

export function showUsage(summary, city) {
  const { totals, live } = summary;
  const rows = (metric) => totals.filter((row) => row.metric === metric && row.n > 0);
  const entries = (metric, label = (dim) => dim) => mergeByLabel(rows(metric), label);
  const district = (id) => city.districts.get(Number(id)) ?? `Bezirk ${id}`;
  const attribute = (key) => city.attributes.get(key) ?? key;

  $('today').textContent =
    `Heute ${formatCount(live.visitors)} Besucher, ` +
    `${live.active ? formatCount(live.active) : 'niemand'} in den letzten fünf Minuten`;
  showFigures(summary);
  showVisits(summary);
  showTimes(rows);

  showRoutes(rows('route'));
  barList($('route-districts'), entries('route_area', district));
  barList(
    $('route-failures'),
    entries('route_fail', (dim) => nameOf('route_fail', dim)),
  );

  showViews(rows('view'), city);
  barList($('analysis-districts'), entries('district', district));
  const layers = rows('layer');
  const isPlace = ({ dim }) => dim.startsWith('poi');
  barList(
    $('themes'),
    mergeByLabel(
      layers.filter((row) => !isPlace(row)),
      (dim) => nameOf('theme', dim),
    ),
  );
  barList(
    $('places'),
    mergeByLabel(layers.filter(isPlace), (dim) => nameOf('place', dim)),
  );
  barList($('filters'), entries('filter', attribute));
  const uses = totals
    .map(({ metric, dim, n }) => [LABELS.use[`${metric} ${dim}`], n])
    .filter(([label, n]) => label && n > 0);
  barList($('uses'), uses);
  showUnused(totals, city);

  barList(
    $('devices'),
    entries('device', (dim) => nameOf('device', dim)),
    { shares: true },
  );
  barList($('browsers'), entries('browser'), { shares: true });
  barList($('systems'), entries('os'), { shares: true });
  barList(
    $('languages'),
    entries('lang', (dim) => nameOf('lang', dim)),
    { shares: true },
  );
}

// Different values can have the same name, for example errors of older versions.
export function mergeByLabel(rows, label) {
  const sums = new Map();
  for (const { dim, n } of rows) sums.set(label(dim), (sums.get(label(dim)) ?? 0) + n);
  return [...sums].sort(([, a], [, b]) => b - a);
}

// Below each number stands the one of the period of the same length before.
function showFigures({ totals, live }) {
  const sum = (metric, field) =>
    totals.filter((row) => row.metric === metric).reduce((total, row) => total + (row[field] ?? 0), 0);
  // The visitors of today are not part of the counts before the night.
  const extra = { visitors: live.visitors, sessions: live.sessions, duration_s: live.duration };
  const now = (metric) => sum(metric, 'n') + (extra[metric] ?? 0);
  const comparable = totals.some(({ before }) => before !== null);
  const before = (metric) => (comparable ? sum(metric, 'before') : null);

  const share = (part, whole) => (whole ? part / whole : null);
  const minutes = (value) =>
    value === null
      ? 'keine'
      : `${(value / 60).toLocaleString('de-DE', { maximumFractionDigits: value < 600 ? 1 : 0 })} min`;
  const percentOrNone = (value) => (value === null ? 'keine' : percent(value));
  const failed = (count) => share(count('route_fail'), count('route') + count('route_fail'));
  const length = (count) => share(count('duration_s'), count('sessions'));

  const figures = [
    ['Besucher', now('visitors'), before('visitors'), formatCount],
    ['Aufrufe', now('pv'), before('pv'), formatCount],
    ['Routen', now('route'), before('route'), formatCount],
    ['Routen ohne Ergebnis', failed(now), comparable ? failed(before) : null, percentOrNone],
    ['Dauer eines Besuchs', length(now), comparable ? length(before) : null, minutes],
    ['Downloads', now('export'), before('export'), formatCount],
  ];
  $('figures').replaceChildren(
    ...figures.map(([label, value, previous, format]) =>
      h(
        'div',
        {},
        h('dt', {}, label),
        h(
          'dd',
          {},
          h('strong', {}, format(value)),
          h('small', {}, previous === null ? 'noch kein Vergleich' : `zuvor ${format(previous)}`),
        ),
      ),
    ),
  );
}

function showVisits({ daily, live, from, today }) {
  const byDay = Map.groupBy(daily, ({ day }) => day);
  const count = (day, metric) => {
    if (metric === 'visitors' && day === today) return live.visitors;
    return byDay.get(day)?.find((row) => row.metric === metric)?.n ?? 0;
  };
  const groups = groupDays(listDays(from, today)).map(({ label, title, days }) => {
    const sum = (metric) => days.reduce((total, day) => total + count(day, metric), 0);
    return { label, title, visitors: sum('visitors'), pv: sum('pv'), route: sum('route') };
  });
  lineChart($('visits-chart'), {
    label: 'Besucher und Aufrufe im Zeitraum',
    labels: groups.map(({ label }) => label),
    titles: groups.map(({ title }) => title),
    series: Object.entries(SERIES).map(([metric, series]) => ({
      ...series,
      values: groups.map((group) => group[metric]),
    })),
    height: 260,
  });
  fillTable(
    $('visits-table'),
    ['Zeit', 'Besucher', 'Aufrufe', 'Routen'],
    groups
      .toReversed()
      .map(({ title, visitors, pv, route }) => [title, ...[visitors, pv, route].map(formatCount)]),
  );
}

function showTimes(rows) {
  const values = (metric, length) =>
    Array.from({ length }, (_, i) => rows(metric).find(({ dim }) => Number(dim) === i)?.n ?? 0);
  const hours = Array.from({ length: 24 }, (_, hour) => String(hour));
  columnChart($('hours-chart'), {
    label: 'Aufrufe nach Uhrzeit',
    labels: hours,
    titles: hours.map((hour) => `${hour} bis ${Number(hour) + 1} Uhr`),
    values: values('hour', 24),
    name: 'Aufrufe',
  });
  columnChart($('weekdays-chart'), {
    label: 'Aufrufe nach Wochentag',
    labels: WEEKDAYS.map((name) => name.slice(0, 2)),
    titles: WEEKDAYS,
    values: values('weekday', 7),
    name: 'Aufrufe',
  });
}

function showRoutes(rows) {
  const counts = new Map(rows.map(({ dim, n }) => [dim, n]));
  const lines = Object.entries(LABELS.profile).map(([profile, name]) => {
    const byPreference = PREFERENCES.map((preference) => counts.get(`${profile}|${preference}`) ?? 0);
    return { name, byPreference, sum: byPreference.reduce((a, b) => a + b, 0) };
  });
  const max = Math.max(1, ...lines.map(({ sum }) => sum));
  fillTable(
    $('routes-table'),
    ['Profil', ...PREFERENCES.map((preference) => nameOf('preference', preference)), 'Summe', ''],
    lines
      .toSorted((a, b) => b.sum - a.sum)
      .map(({ name, byPreference, sum }) => [
        name,
        ...byPreference.map(formatCount),
        h('strong', {}, formatCount(sum)),
        sum ? h('i', { class: 'bar', vars: { '--share': sum / max } }) : '',
      ]),
  );
}

function showViews(rows, { outlines }) {
  const cells = rows.map(({ dim, n }) => {
    const [x, y] = dim.split('_').map(Number);
    return { x, y, count: n };
  });
  if (cells.length && outlines.length)
    cellMap($('view-map'), { cells, outlines, label: 'Karte der betrachteten Quadratkilometer' });
  else barList($('view-map'), []);
}

function showUnused(totals, { attributes }) {
  const used = new Set(totals.filter(({ n }) => n > 0).map(({ metric, dim }) => `${metric} ${dim}`));
  for (const { metric, dim, n } of totals)
    if (metric === 'route' && n) used.add(`profile ${dim.split('|')[0]}`);
  const missing = (names, key) =>
    Object.entries(names)
      .filter(([dim]) => !used.has(key(dim)))
      .map(([, name]) => name);
  const groups = {
    Profile: missing(LABELS.profile, (dim) => `profile ${dim}`),
    Themen: missing(LABELS.theme, (dim) => `layer ${dim}`),
    Orte: missing(LABELS.place, (dim) => `layer ${dim}`),
    Filter: missing(Object.fromEntries(attributes), (dim) => `filter ${dim}`),
    Weiteres: missing(LABELS.use, (dim) => dim),
  };
  $('unused').replaceChildren(
    ...Object.entries(groups).flatMap(([title, names]) =>
      names.length ? [h('dt', {}, title), h('dd', {}, names.join(', '))] : [],
    ),
  );
  if (!$('unused').childElementCount) $('unused').append(h('dd', {}, 'Alles wurde genutzt.'));
}

// Names and borders of the districts, from the files of the app.
export async function loadCityNames() {
  const load = async (path) => {
    const response = await fetch(`/city/${path}`);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  };
  const [{ districts, attributes, boundaries }, manifest] = await Promise.all([
    load('planner/districts.json'),
    load('manifest.json'),
  ]);
  const { toLocal } = createProjection(manifest);
  return {
    districts: new Map(districts.map(({ id, name }) => [id, name])),
    attributes: new Map(attributes.map(({ key, de }) => [key, de])),
    outlines: boundaries.features.flatMap(({ geometry }) =>
      geometry.coordinates.map(([ring]) => ring.map(toLocal)),
    ),
  };
}
