// Shade validation: compares what someone saw on site (sun, half shade, shade) with the app's own shadow model
// (core.mjs: buildings and trees of the city tiles, sun position, leaves April–October) at the same place and time.
// Usage: node scripts/shade-validation.mjs observations.csv [report.md]
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {sunPosition,makeShadows,shadowIndex} from './core.mjs';

const OBSERVATIONS = new Set(['sun', 'half', 'shade']);

export function parseObservationCsv(text) {
  const [header, ...lines] = String(text).replace(/^﻿/, '').trim().split(/\r?\n/);
  const columns = header.split(',').map(column => column.trim());
  for (const needed of ['time', 'lat', 'lon', 'accuracy_m', 'observation']) if (!columns.includes(needed)) throw Error(`Column missing: ${needed}`);
  return lines.filter(line => line.trim()).map((line, i) => {
    const cells = line.split(','), row = Object.fromEntries(columns.map((column, j) => [column, (cells[j] ?? '').trim()]));
    const item = {line: i + 2, time: new Date(row.time), lat: Number(row.lat), lon: Number(row.lon), accuracy: Number(row.accuracy_m), observation: row.observation, note: row.note || ''};
    if (Number.isNaN(item.time.getTime()) || !Number.isFinite(item.lat) || !Number.isFinite(item.lon) || !OBSERVATIONS.has(item.observation)) throw Error(`Line ${item.line} is not valid`);
    return item;
  });
}

// Share of shaded sample points: the spot itself and eight points on a circle of the GPS accuracy (3–15 m).
export function modelShadeAt(item, manifest, loadTile) {
  const sun = sunPosition(item.time, item.lat, item.lon);
  if (sun.altitude <= 2) return {sun, fraction: null};
  const x = (item.lon - manifest.origin[0]) * manifest.scale[0], y = (item.lat - manifest.origin[1]) * manifest.scale[1], grid = manifest.obstacles.grid;
  const tile = loadTile(`${Math.floor(x / grid)}_${Math.floor(y / grid)}`);
  if (!tile) return {sun, fraction: null, missingTile: true};
  const month = item.time.getUTCMonth() + 1, leafOn = month >= 4 && month <= 10;
  const hit = shadowIndex(makeShadows({buildings: tile.buildings || [], trees: tile.trees || []}, sun, leafOn));
  const radius = Math.min(15, Math.max(3, item.accuracy || 3)), samples = [[x, y]];
  for (let k = 0; k < 8; k++) samples.push([x + radius * Math.cos(k * Math.PI / 4), y + radius * Math.sin(k * Math.PI / 4)]);
  return {sun, leafOn, fraction: samples.filter(hit).length / samples.length};
}

export function modelClass(fraction) {
  if (fraction == null) return 'none';
  return fraction >= .8 ? 'shade' : fraction <= .2 ? 'sun' : 'edge';
}

// Agreement and Cohen's kappa on the clear cases (seen sun/shade and model sun/shade); half shade and edges are counted apart.
export function evaluate(results) {
  const clear = results.filter(r => (r.observation === 'sun' || r.observation === 'shade') && (r.model === 'sun' || r.model === 'shade'));
  const count = (o, m) => clear.filter(r => r.observation === o && r.model === m).length;
  const table = {sunSun: count('sun', 'sun'), sunShade: count('sun', 'shade'), shadeSun: count('shade', 'sun'), shadeShade: count('shade', 'shade')};
  const n = clear.length, agree = table.sunSun + table.shadeShade;
  const po = n ? agree / n : null, pSunObs = n ? (table.sunSun + table.sunShade) / n : 0, pSunModel = n ? (table.sunSun + table.shadeSun) / n : 0;
  const pe = pSunObs * pSunModel + (1 - pSunObs) * (1 - pSunModel), kappa = n && pe < 1 ? (po - pe) / (1 - pe) : null;
  return {n, table, agreement: po, kappa, half: results.filter(r => r.observation === 'half').length, edge: results.filter(r => r.model === 'edge').length, night: results.filter(r => r.model === 'none' && !r.missingTile).length, missingTile: results.filter(r => r.missingTile).length, disagreements: clear.filter(r => r.observation !== r.model)};
}

export function report(stats, results) {
  const pct = v => v == null ? '–' : (100 * v).toFixed(0) + ' %';
  const rows = results.map(r => `| ${r.line} | ${r.time.toISOString().slice(0, 16).replace('T', ' ')} | ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)} | ${Math.round(r.accuracy)} m | ${r.observation} | ${r.model} | ${r.fraction == null ? '–' : r.fraction.toFixed(2)} | ${r.sunAltitude.toFixed(0)}° | ${r.note.replace(/\|/g, '/')} |`);
  return [
    '# Schatten-Validierung', '',
    `Punkte gesamt: ${results.length} · eindeutige Fälle: ${stats.n} · Halbschatten beobachtet: ${stats.half} · Modell am Schattenrand: ${stats.edge} · Sonne unter 2° (nicht gewertet): ${stats.night}${stats.missingTile ? ` · außerhalb der Stadtdaten: ${stats.missingTile}` : ''}`, '',
    `**Übereinstimmung: ${pct(stats.agreement)}** · Cohens Kappa: ${stats.kappa == null ? '–' : stats.kappa.toFixed(2)}`, '',
    '| beobachtet \\ Modell | Sonne | Schatten |', '|---|---|---|',
    `| Sonne | ${stats.table.sunSun} | ${stats.table.sunShade} |`, `| Schatten | ${stats.table.shadeSun} | ${stats.table.shadeShade} |`, '',
    'Modell: Gebäude und Bäume des Fußgängeratlas, Sonnenstand zum Zeitpunkt der Beobachtung, Laub April–Oktober; Anteil = 9 Prüfpunkte im Umkreis der GPS-Genauigkeit (3–15 m). Schatten ab 80 %, Sonne bis 20 %, dazwischen Rand.', '',
    '| Zeile | Zeit (UTC) | Ort | GPS | beobachtet | Modell | Anteil | Sonne | Notiz |', '|---|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n');
}

export function runValidation(csvText, cityDir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(cityDir, 'manifest.json'), 'utf8')), cache = new Map();
  const loadTile = key => { if (!cache.has(key)) { const file = path.join(cityDir, 'obstacles', key + '.json'); cache.set(key, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null); } return cache.get(key); };
  const results = parseObservationCsv(csvText).map(item => { const model = modelShadeAt(item, manifest, loadTile); return {...item, fraction: model.fraction, missingTile: Boolean(model.missingTile), sunAltitude: model.sun.altitude, model: modelClass(model.fraction)}; });
  return {results, stats: evaluate(results)};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, output] = process.argv.slice(2);
  if (!input) { console.error('Usage: node scripts/shade-validation.mjs observations.csv [report.md]'); process.exit(1); }
  const {results, stats} = runValidation(fs.readFileSync(input, 'utf8'), path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'city'));
  const text = report(stats, results);
  if (output) fs.writeFileSync(output, text);
  console.log(text);
}
