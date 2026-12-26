import assert from 'node:assert/strict';
import test from 'node:test';
import { createExpression } from '@maplibre/maplibre-gl-style-spec';
import './helpers/browser.js';
import { readSections } from '../src/explore/districts.js';
import { exportColumns, fileName, placeColumns, toCsv, toGeoJson } from '../src/explore/export.js';
import {
  analysis,
  decodeFilters,
  encodeFilters,
  histogram,
  isAnalysisPlace,
  mapFilter,
  matches,
  PRESETS,
  RANGES,
  strikingWays,
  summarize,
} from '../src/explore/filters.js';
import { PLACE_KINDS } from '../src/explore/places.js';
import { correctPlace } from '../scripts/correct-places.js';
import { readJson } from './helpers/city.js';

const { attributes, districts } = readJson('data/city/planner/districts.json');
const district = districts.find(({ name }) => name === 'Mitte');
const features = readSections(readJson(`data/city/planner/${district.file}`), district, attributes);
const sections = features.map(({ properties }) => properties);

const preset = (name) => ({
  districts: new Set(),
  filters: PRESETS[name].map((filter) => ({ ...filter, codes: filter.codes && new Set(filter.codes) })),
});

test('the files of the districts fit their index', () => {
  assert.equal(districts.length, 23);
  assert.equal(features.length, district.pieces);
  assert.ok(Math.abs(sections.reduce((sum, { length }) => sum + length, 0) / 1000 - district.km) < 0.1);
  assert.equal(new Set(sections.map(({ id }) => id)).size, sections.length);
  assert.deepEqual(
    Object.keys(RANGES).filter((key) => !attributes.some((attribute) => attribute.key === key)),
    [],
  );
});

test('map, list and figures use the same rules', () => {
  for (const name of Object.keys(PRESETS)) {
    const chosen = preset(name);
    const { value: expression } = createExpression(mapFilter(chosen), 'filter');
    const onMap = features.filter((feature) => expression.evaluate({ zoom: 12 }, feature));
    const inList = features.filter((feature) => matches(feature.properties, chosen));
    assert.ok(inList.length > 0, name);
    assert.equal(onMap.length, inList.length, name);
    assert.equal(summarize(sections, chosen).count, inList.length, name);
  }
});

test('missing values are never treated as "no"', () => {
  const unknown = { length: 10, district: 1 };
  const dark = { key: 'lit', type: 'category', mode: 'exclude', codes: new Set(['yes']), missing: false };
  const chosen = { districts: new Set(), filters: [dark] };
  assert.equal(matches(unknown, chosen), false);
  dark.missing = true;
  assert.equal(matches(unknown, chosen), true);
  assert.equal(summarize([unknown], chosen).withGaps, 1);
  // The noise map starts at 55 dB: no value means quiet.
  const quiet = { key: 'noise', type: 'number', op: 'lt', value: 55, missing: false };
  assert.equal(matches(unknown, { districts: new Set(), filters: [quiet] }), true);
});

test('shared links keep the filters', () => {
  const text = 'slope~gt~6~~1_noise~between~55~65~0_lit~include~no~0';
  assert.equal(encodeFilters(decodeFilters(text, attributes)), text);
  assert.deepEqual(decodeFilters('slope~gt~x~~1_unknown~gt~1~~0_~~_lit', attributes), []);
  assert.deepEqual(decodeFilters(null, attributes), []);
});

test('values beyond the slider belong to the last bar', () => {
  assert.deepEqual(histogram([-1, 0, 5, 10, 99, null], [0, 10], 2), [2, 3]);
});

test('the list starts with the worst way', () => {
  const ways = strikingWays(features, preset('steep'));
  assert.ok(ways.length > 1 && ways.length <= 10);
  assert.ok(ways[0].value >= ways[1].value);
});

test('exports open in Excel and QGIS', () => {
  const columns = exportColumns(attributes);
  const names = columns.map(({ name }) => name);
  for (const name of ['segment_id', 'slope_pct', 'utci_summer_c', 'noise_db', 'length_m', 'surface_quality'])
    assert.ok(names.includes(name), name);

  const feature = structuredClone(features[0]);
  feature.properties.name = 'Weg "Süd", oben';
  const [header, row] = toCsv([feature], columns).split('\r\n');
  assert.ok(header.startsWith('\uFEFFsegment_id,'));
  assert.ok(row.includes('"Weg ""Süd"", oben"'));
  assert.match(row, /"LINESTRING\(9\.\d+ 48\.\d+, .*\)",EPSG:4326$/);

  const geoJson = JSON.parse(toGeoJson([feature], columns, 'test', {}));
  assert.equal(geoJson.features[0].properties.district, 'Mitte');
  assert.match(geoJson.sonnenpfad.licence, /ODbL/);
  assert.match(fileName(['Süd', 'West']), /^sonnenpfad-analyse_sued-west_\d{8}-\d{4}$/);
});

test('the export can be limited to the attributes of the filters', () => {
  const names = exportColumns(attributes, ['slope']).map(({ name }) => name);
  assert.deepEqual(names.slice(5).sort(), ['length_m', 'slope_pct']);
});

test('places can be exported', () => {
  const places = readJson('public/city/tiles/places.json');
  assert.ok(places.length > 13_000);
  const point = { type: 'Point', coordinates: [9.18, 48.77] };
  const columnsOf = (kind) =>
    placeColumns(
      PLACE_KINDS.find((place) => place.kind === kind),
      districts,
    );
  for (const { kind } of PLACE_KINDS) {
    const names = columnsOf(kind).map(({ name }) => name);
    assert.equal(new Set(names).size, names.length);
  }
  const row = (kind, test) => {
    const place = places.find((candidate) => candidate.k === kind && test(candidate));
    return JSON.parse(toGeoJson([{ geometry: point, properties: place }], columnsOf(kind), 'test'))
      .features[0].properties;
  };
  assert.equal(row(9, ({ br }) => br === 'yes').backrest, 'yes');
  assert.ok(!('sound' in row(9, ({ br }) => br === 'yes')));
  assert.equal(row(6, ({ bt }) => bt === 'gate').type, 'gate');
  assert.equal(row(7, ({ kh }) => kh).kind, 'lowered_kerb');
  assert.ok(row(7, ({ kh }) => kh).kerb_height_cm > 0);
  assert.match(
    toCsv([{ geometry: point, properties: places[0] }], columnsOf(places[0].k)),
    /,POINT\(9\.18 48\.77\),EPSG:4326/,
  );
});

test('signal crossings have the aids of OpenStreetMap, not those of the neighbouring column', () => {
  const atlas = { is: 'traffic_signals', mk: 'yes', a: 1, v: 2, kh: 'yes', t: 2, b: 0, q: 2 };
  const { ty, is, b, a, v, q } = correctPlace(1, atlas);
  assert.deepEqual({ ty, is, b, a, v, q }, { ty: 'traffic_signals', is: 'yes', b: 1, a: 2, v: 1, q: 2 });
  assert.equal(correctPlace(1, { a: 1, v: 2, kh: 'no', t: 2 }).q, 1);
  assert.equal(correctPlace(1, { a: 1, v: 0, t: 2 }).q, 0);
});

test('a cell never starts a formula', () => {
  const columns = [{ name: 'name', value: ({ name }) => name }];
  const line = { type: 'LineString', coordinates: [[9, 48]] };
  const csv = toCsv([{ geometry: line, properties: { name: '=HYPERLINK("x")' } }], columns);
  assert.ok(!/(^|[,\n"])[=+@]/.test(csv.slice(1)));
});

test('places of the analysis follow the chosen area', () => {
  analysis.placeKinds.add(9);
  assert.equal(isAnalysisPlace(9, 6), false); // nothing is analysed
  analysis.filters = [{}];
  assert.equal(isAnalysisPlace(9, 6), true); // the whole city
  analysis.districts.add(6);
  assert.deepEqual(
    [isAnalysisPlace(9, 6), isAnalysisPlace(9, 7), isAnalysisPlace(1, 6)],
    [true, false, false],
  );
});
