// CSV and GeoJSON of the matching sections and of the places. Column names are used in evaluations outside
// the app, so they stay as they are.
import { CROSSING, CROSSING_QUALITY, PLACE_ROWS, placeValue } from './places.js';

const UNITS = { '%': 'pct', '°C': 'c', dB: 'db', m: 'm', cm: 'cm', s: 's' };
const snakeCase = (key) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

const columnName = (key, unit) => [snakeCase(key), UNITS[unit]].filter(Boolean).join('_');

// filtered: the keys of the filters, if only their attributes are wanted
export function exportColumns(attributes, filtered) {
  const values = attributes
    .filter(({ key }) => !filtered || key === 'length' || filtered.includes(key))
    .map(({ key, unit }) => ({ name: columnName(key, unit), value: (section) => section[key] }));
  return [
    { name: 'segment_id', value: ({ id }) => id },
    { name: 'atlas_id', value: (section) => section.wayId },
    { name: 'district_id', value: ({ district }) => district },
    { name: 'district', value: ({ districtName }) => districtName },
    { name: 'name', value: ({ name }) => name },
    ...values,
  ];
}

export function placeColumns({ kind, name: kindName }, districts) {
  const rows = PLACE_ROWS[kindName].map((row) => ({ row, column: columnName(row[0], row[2]) }));
  return [
    { name: 'place_id', value: ({ id }) => id },
    { name: 'kind', value: () => snakeCase(kindName) },
    { name: 'district_id', value: ({ d }) => d },
    { name: 'district', value: ({ d }) => districts.find(({ id }) => id === d).name },
    ...(kind === CROSSING ? [{ name: 'aids', value: ({ q }) => CROSSING_QUALITY[q]?.name }] : []),
    // The type of a barrier stands in one of two fields.
    ...[...new Set(rows.map(({ column }) => column))].map((name) => ({
      name,
      value: (place) =>
        rows
          .filter(({ column }) => column === name)
          .map(({ row }) => placeValue(place, row))
          .find((value) => value !== undefined),
    })),
    { name: 'source', value: ({ src }) => src },
  ];
}

// Names come from OpenStreetMap; the apostrophe keeps Excel from running one as a formula.
function csvCell(value) {
  const isFormula = typeof value === 'string' && /^[=+\-@\t]/.test(value);
  const text = `${isFormula ? "'" : ''}${value ?? ''}`;
  return /[",\n;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(features, columns) {
  const wkt = ({ geometry: { type, coordinates } }) =>
    type === 'Point'
      ? `POINT(${coordinates.join(' ')})`
      : `LINESTRING(${coordinates.map((point) => point.join(' ')).join(', ')})`;
  const rows = [
    [...columns.map(({ name }) => name), 'geometry_wkt', 'crs'],
    ...features.map((feature) => [
      ...columns.map(({ value }) => value(feature.properties)),
      wkt(feature),
      'EPSG:4326',
    ]),
  ];
  // Excel recognises UTF-8 only with a byte order mark.
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export const toGeoJson = (features, columns, name, about) =>
  JSON.stringify({
    type: 'FeatureCollection',
    name,
    sonnenpfad: {
      crs: 'EPSG:4326',
      ...about,
      licence: 'ODbL 1.0 – © OpenStreetMap contributors; Fußgängeratlas Stuttgart (M. Bakhshi)',
      created: new Date().toISOString(),
    },
    features: features.map(({ geometry, properties }) => ({
      type: 'Feature',
      geometry,
      properties: Object.fromEntries(
        columns.map(({ name: column, value }) => [column, value(properties) ?? null]),
      ),
    })),
  });

const UMLAUTS = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => UMLAUTS[letter])
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60);

export function fileName(districts, content = 'analyse') {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
  return `sonnenpfad-${slug(content)}_${slug(districts.join('-') || 'stuttgart')}_${stamp}`;
}
