// Shade validation tool: CSV parsing, model lookup on real city tiles, agreement and kappa.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {parseObservationCsv,modelShadeAt,modelClass,evaluate,runValidation,report} from './shade-validation.mjs';
import {sunPosition,makeShadows} from './core.mjs';

const manifest = JSON.parse(fs.readFileSync('dist/city/manifest.json', 'utf8')), tile = JSON.parse(fs.readFileSync('dist/city/obstacles/0_0.json', 'utf8'));
// The tallest building of the central tile at noon in December: the middle of its roof shadow must be shade.
const building = tile.buildings.reduce((a, b) => (b.h > a.h ? b : a)), time = new Date('2026-12-15T11:00:00Z');
const sun = sunPosition(time, 48.777, 9.18), roof = makeShadows({buildings: [building], trees: []}, sun)[0][0];
const [cx, cy] = roof.slice(0, -1).reduce(([x, y], p, i, all) => [x + p[0] / all.length, y + p[1] / all.length], [0, 0]);
const lon = manifest.origin[0] + cx / manifest.scale[0], lat = manifest.origin[1] + cy / manifest.scale[1];
const shaded = modelShadeAt({time, lat, lon, accuracy: 3}, manifest, key => key === '0_0' ? tile : JSON.parse(fs.readFileSync(`dist/city/obstacles/${key}.json`, 'utf8')));
assert(shaded.fraction >= .8, 'point in the roof shadow of the tallest building must be shade, got ' + shaded.fraction);
assert.equal(modelClass(shaded.fraction), 'shade');

// Night and parsing.
const csv = `time,lat,lon,accuracy_m,observation,note\n${time.toISOString()},${lat},${lon},3,shade,Hochhaus\n2026-12-15T22:00:00Z,${lat},${lon},5,sun,\n`;
assert.equal(parseObservationCsv(csv).length, 2);
assert.throws(() => parseObservationCsv('time,lat,lon,accuracy_m,observation\nx,1,2,3,rain'));
const {results, stats} = runValidation(csv, 'dist/city');
assert.equal(results[0].model, 'shade');assert.equal(results[1].model, 'none');assert.equal(stats.night, 1);assert.equal(stats.agreement, 1);
assert(report(stats, results).includes('Übereinstimmung: 100 %'));

// Agreement and kappa on a known table: 8 sun/sun, 2 sun/shade, 1 shade/sun, 9 shade/shade -> 85 %, kappa 0.70.
const rows = [...Array(8).fill(['sun', 'sun']), ...Array(2).fill(['sun', 'shade']), ['shade', 'sun'], ...Array(9).fill(['shade', 'shade']), ['half', 'sun'], ['sun', 'edge']].map(([observation, model]) => ({observation, model}));
const s = evaluate(rows);
assert.equal(s.n, 20);assert.equal(s.agreement, .85);assert(Math.abs(s.kappa - .7) < .001, 'kappa ' + s.kappa);assert.equal(s.half, 1);assert.equal(s.edge, 1);
console.log(`Shade validation: roof shadow of the tallest central building found (${shaded.fraction.toFixed(2)}), agreement 85 % / kappa 0.70 on a known table.`);
