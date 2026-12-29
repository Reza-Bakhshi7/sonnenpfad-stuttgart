// Compares shade seen on site with the shadow model at the same place and time.
//   node pipeline/shade_validation.js observations.csv [report.md]
// The CSV comes from the shade survey of the app (docs/shade-validation.md).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { LOW_SUN } from '../src/config.js';
import { shadeModel } from '../src/engine/shadows.js';
import { sunPosition } from '../src/engine/sun.js';
import { createProjection } from '../src/lib/geo.js';
import { berlinTime, hasLeaves } from '../src/lib/time.js';

const CITY = path.resolve(import.meta.dirname, '../data/city');
const COLUMNS = ['time', 'lat', 'lon', 'accuracy_m', 'observation'];
const CANOPY = path.resolve(import.meta.dirname, '../public/city3d/canopy');
const readCity = (file) => JSON.parse(fs.readFileSync(path.join(CITY, file), 'utf8'));

export function parseObservations(text) {
  const [header, ...lines] = text
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r?\n/);
  const columns = header.split(',').map((name) => name.trim());
  for (const name of COLUMNS) if (!columns.includes(name)) throw new Error(`Column missing: ${name}`);
  return lines.map((line, i) => {
    const cells = line.split(',');
    const cell = (name) => cells[columns.indexOf(name)]?.trim() ?? '';
    const row = {
      line: i + 2,
      time: new Date(cell('time')),
      lat: Number(cell('lat') || NaN),
      lon: Number(cell('lon') || NaN),
      accuracy: Number(cell('accuracy_m')),
      seen: cell('observation'),
      note: cell('note'),
    };
    if (![row.time.getTime(), row.lat, row.lon].every(Number.isFinite)) throw new Error(`Line ${row.line}`);
    if (!['sun', 'half', 'shade'].includes(row.seen)) throw new Error(`Line ${row.line}: ${row.seen}`);
    return row;
  });
}

// Nine points: the spot and a circle with the radius of the GPS accuracy (3 to 15 m).
export function modelledShade({ time, lat, lon, accuracy }) {
  const manifest = readCity('manifest.json');
  const sun = sunPosition(time, lat, lon);
  const [x, y] = createProjection(manifest).toLocal([lon, lat]);
  const key = `${Math.floor(x / manifest.grid)}_${Math.floor(y / manifest.grid)}`;
  if (sun.altitude <= LOW_SUN || !manifest.tiles.includes(key)) return { sun, model: 'none' };

  const obstacles = {
    buildings: readCity(`shade/${key}.json`).buildings,
    crowns: new Map([[key, zlib.inflateRawSync(fs.readFileSync(path.join(CANOPY, `${key}.tile`)))]]),
  };
  const inShade = shadeModel(obstacles, sun, hasLeaves(berlinTime(time).date));
  const radius = Math.min(15, Math.max(3, accuracy || 3));
  const circle = Array.from({ length: 8 }, (_, i) => [
    x + radius * Math.cos((i * Math.PI) / 4),
    y + radius * Math.sin((i * Math.PI) / 4),
  ]);
  const share = [[x, y], ...circle].filter(inShade).length / 9;
  return { sun, share, model: share >= 0.8 ? 'shade' : share <= 0.2 ? 'sun' : 'edge' };
}

// Agreement and Cohen's kappa; half shade and the edge of a shadow are left out.
export function compare(results) {
  const count = (seen, model) => results.filter((r) => r.seen === seen && r.model === model).length;
  const table = {
    sun: [count('sun', 'sun'), count('sun', 'shade')],
    shade: [count('shade', 'sun'), count('shade', 'shade')],
  };
  const cases = [...table.sun, ...table.shade].reduce((a, b) => a + b);
  const agreement = (table.sun[0] + table.shade[1]) / cases;
  const seenSun = (table.sun[0] + table.sun[1]) / cases;
  const modelSun = (table.sun[0] + table.shade[0]) / cases;
  const byChance = seenSun * modelSun + (1 - seenSun) * (1 - modelSun);
  return { cases, table, agreement, kappa: (agreement - byChance) / (1 - byChance) };
}

function writeReport(results) {
  const { cases, table, agreement, kappa } = compare(results);
  const show = (value, digits) => (Number.isFinite(value) ? value.toFixed(digits) : '–');
  const rows = results.map(({ line, time, lat, lon, seen, model, share, sun, note }) =>
    [
      line,
      time.toISOString().slice(0, 16).replace('T', ' '),
      `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      seen,
      model,
      show(share, 2),
      `${sun.altitude.toFixed(0)}°`,
      note.replaceAll('|', '/'),
    ].join(' | '),
  );
  return `# Schatten: Beobachtung und Modell

${results.length} Beobachtungen, davon ${cases} eindeutig (ohne Halbschatten, Schattenrand und tief stehende Sonne).

Übereinstimmung ${show(agreement * 100, 0)} %, Cohens Kappa ${show(kappa, 2)}

| beobachtet | Modell: Sonne | Modell: Schatten |
| --- | --- | --- |
| Sonne | ${table.sun.join(' | ')} |
| Schatten | ${table.shade.join(' | ')} |

| Zeile | Zeit (UTC) | Ort | beobachtet | Modell | Anteil Schatten | Sonnenhöhe | Notiz |
| --- | --- | --- | --- | --- | --- | --- | --- |
${rows.map((row) => `| ${row} |`).join('\n')}
`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [input, output] = process.argv.slice(2);
  if (!input) throw new Error('Usage: node pipeline/shade_validation.js observations.csv [report.md]');
  const observations = parseObservations(fs.readFileSync(input, 'utf8'));
  const report = writeReport(observations.map((row) => ({ ...row, ...modelledShade(row) })));
  if (output) fs.writeFileSync(output, report);
  else console.log(report);
}
