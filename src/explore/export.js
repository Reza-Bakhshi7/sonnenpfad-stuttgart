// CSV and GeoJSON of the matching sections. Column names are used in evaluations outside
// the app, so they stay as they are.
const UNITS = { '%': 'pct', '°C': 'c', dB: 'db', m: 'm' };
const snakeCase = (key) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

export function exportColumns(attributes) {
  const values = attributes.map(({ key, unit }) => ({
    name: [snakeCase(key), UNITS[unit]].filter(Boolean).join('_'),
    value: (section) => section[key],
  }));
  return [
    { name: 'segment_id', value: ({ id }) => id },
    { name: 'atlas_id', value: (section) => section.wayId },
    { name: 'district_id', value: ({ district }) => district },
    { name: 'district', value: ({ districtName }) => districtName },
    { name: 'name', value: ({ name }) => name },
    ...values,
  ];
}

// Names come from OpenStreetMap; the apostrophe keeps Excel from running one as a formula.
function csvCell(value) {
  const isFormula = typeof value === 'string' && /^[=+\-@\t]/.test(value);
  const text = `${isFormula ? "'" : ''}${value ?? ''}`;
  return /[",\n;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(features, columns) {
  const wkt = ({ geometry }) =>
    `LINESTRING(${geometry.coordinates.map((point) => point.join(' ')).join(', ')})`;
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

export function fileName(districts) {
  const area = (districts.join('-') || 'stuttgart')
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
  return `sonnenpfad-analyse_${area}_${stamp}`;
}
