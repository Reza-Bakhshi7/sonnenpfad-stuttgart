// Turns the city data in data/city into the files the browser loads (public/city).
//
// The pipeline stores everything about a 1 km tile in one file. The browser needs very
// different parts of it at different times, so each tile is split: line geometry, one file
// per line theme, tree positions, place symbols, details for popups, and the buildings and
// trees for shadows.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { THEMES } from '../src/explore/themes.js';
import { createProjection, districtAt } from '../src/lib/geo.js';

const root = path.resolve(import.meta.dirname, '..');

// Steeper gradients on anything but stairs are errors of the terrain model
// (same limit as in pipeline/export_planner_data.py) and are shown as missing.
const MAX_SLOPE = 30;

export function buildTiles(source, target) {
  const readJson = (file) => JSON.parse(fs.readFileSync(path.join(source, file), 'utf8'));
  const manifest = readJson('manifest.json');
  const directions = new Int8Array(fs.readFileSync(path.join(source, 'slope-directions.bin')));
  const stairs = fs.readFileSync(path.join(source, 'step-flags.bin'));
  const structures = fs.readFileSync(path.join(source, 'structure-flags.bin'));
  const network = { ...readJson('routing/routing.json'), source: undefined };
  const placeDetails = readJson('poi-details.json');
  const { boundaries } = readJson('planner/districts.json');
  const { toLngLat } = createProjection(manifest);

  fs.rmSync(target, { recursive: true, force: true });
  for (const entry of ['routing', 'planner', 'stuttgart-boundary.json', 'bw-boundary.json'])
    fs.cpSync(path.join(source, entry), path.join(target, entry), {
      recursive: true,
      filter: (file) => path.basename(file) !== 'routing.json',
    });

  const hash = crypto.createHash('sha256');
  const write = (file, value) => {
    const text = JSON.stringify(value);
    const filename = path.join(target, 'tiles', file);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, text);
    hash.update(file).update(text);
  };

  const around = path.join(source, 'planner/around');
  for (const file of fs.readdirSync(around)) hash.update(fs.readFileSync(path.join(around, file)));

  // New hills in public/dem need new addresses, too.
  const hills = path.join(root, 'public/dem');
  for (const file of fs.readdirSync(hills, { recursive: true }).sort())
    if (file.endsWith('.png')) hash.update(fs.readFileSync(path.join(hills, file)));

  const themes = Object.entries(THEMES);
  const tiles = {};
  const allPlaces = []; // for the export, only within the city
  for (const key of manifest.tiles) {
    const tile = readJson(`display/${key}.json`);
    const { buildings, trees } = readJson(`shade/${key}.json`);
    const flags = tile.edgeIds.map((id) => [structures[id], stairs[id], directions[id]]);
    const values = tile.themes.map(([slope, ...rest], i) =>
      !flags[i][1] && Math.abs(slope) > MAX_SLOPE ? [null, ...rest] : [slope, ...rest],
    );
    const details = {};
    const places = tile.pois.map(({ p, k }) => {
      const id = `${k}:${p[0].toFixed(2)}:${p[1].toFixed(2)}`;
      details[id] = placeDetails[id] ?? {};
      const d = districtAt(toLngLat(p), boundaries);
      if (d) allPlaces.push({ p, k, d, id, ...details[id] });
      return { p, k, q: details[id].q, id, d: d ?? undefined };
    });

    write(`paths/${key}.json`, { lines: tile.lines, edgeIds: tile.edgeIds, flags });
    themes.forEach(([theme], column) =>
      write(
        `themes/${theme}/${key}.json`,
        values.map((row) => row[column] ?? null),
      ),
    );
    const crowns = trees.map(({ p, r, h, evergreen }) => ({ p, r, h, evergreen: evergreen || undefined }));
    write(`trees/${key}.json`, crowns);
    write(`places/${key}.json`, places);
    write(`obstacles/${key}.json`, { buildings, trees: crowns });
    write(`details/${key}.json`, {
      places: details,
      lines: Object.fromEntries(
        tile.edgeIds.map((id, i) => [
          id,
          {
            ...Object.fromEntries(
              themes.map(([, { key: name }], column) => [name, values[i][column] ?? null]),
            ),
            st: flags[i][0],
            steps: flags[i][1],
          },
        ]),
      ),
    });
    tiles[key] = { trees: trees.length, places: places.length };
  }

  write('places.json', allPlaces);

  const { origin, scale, bounds, grid, sourceVersion, sourceDate } = manifest;
  const published = {
    revision: hash.digest('hex').slice(0, 12),
    sourceVersion,
    sourceDate,
    origin,
    scale,
    bounds,
    grid,
    network,
    tiles,
  };
  fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(published));
  return published;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { revision, tiles } = buildTiles(path.join(root, 'data/city'), path.join(root, 'public/city'));
  console.log(`public/city: ${Object.keys(tiles).length} tiles, revision ${revision}`);
}
