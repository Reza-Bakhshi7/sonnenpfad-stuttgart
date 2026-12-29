import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { decodeBuildings, decodeOverview, decodeTrees } from '../src/map/city3d/decode.js';
import { PLACE_KINDS } from '../src/explore/places.js';
import { createProjection, districtAt } from '../src/lib/geo.js';
import { readBytes, readJson, root } from './helpers/city.js';

const filesIn = (folder) =>
  fs
    .readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name));

const source = readJson('data/city/manifest.json');
const published = readJson('public/city/manifest.json');

test('no file of the site is empty', () => {
  const empty = filesIn('public').filter((file) => fs.statSync(file).size === 0);
  assert.deepEqual(empty, []);
});

test('files stay below the limits of Cloudflare', () => {
  const files = filesIn('public');
  assert.ok(files.length < 20_000);
  assert.deepEqual(
    files.filter((file) => fs.statSync(file).size > 25 * 1024 * 1024),
    [],
  );
});

test('every path piece of the source reaches the map with its flags', () => {
  const directions = new Int8Array(readBytes('data/city/slope-directions.bin'));
  const stairs = readBytes('data/city/step-flags.bin');
  const structures = readBytes('data/city/structure-flags.bin');
  const seen = new Uint8Array(stairs.length);
  let downhill = 0;
  for (const key of source.tiles) {
    const { lines, edgeIds, flags } = readJson(`public/city/tiles/paths/${key}.json`);
    assert.equal(lines.length, flags.length);
    edgeIds.forEach((id, i) => {
      seen[id]++;
      if (directions[id] < 0) downhill++;
      if (flags[i][0] !== structures[id] || flags[i][1] !== stairs[id] || flags[i][2] !== directions[id])
        assert.fail(`flags of piece ${id}`);
    });
  }
  assert.ok(seen.every((times) => times === 1));
  assert.ok(downhill > 1000);
});

test('houses shade the paths in every district', () => {
  const { boundaries } = readJson('data/city/planner/districts.json');
  const { toLngLat } = createProjection(source);
  const houses = {};
  for (const key of source.tiles)
    readJson(`data/city/shade/${key}.json`).buildings.forEach(({ r }, i) => {
      if (i % 10) return;
      const district = districtAt(toLngLat(r[0][0]), boundaries);
      if (district) houses[district] = (houses[district] ?? 0) + 1;
    });
  assert.equal(Object.keys(houses).length, 23);
  assert.ok(Math.min(...Object.values(houses)) > 70, JSON.stringify(houses));
});

test('every path in the network has a height of this city, and rises with its gradient', () => {
  const { edges, edgeStride } = readJson('data/city/routing/routing.json');
  const bytes = Buffer.concat(edges.map((file) => readBytes(`data/city/${file}`)));
  for (let at = 0; at < bytes.length; at += edgeStride) {
    const [gradient, start, end] = [16, 20, 24].map((offset) => bytes.readFloatLE(at + offset));
    for (const height of [start, end])
      assert.ok(height > 200 && height < 550, `${at / edgeStride}: ${height}`);
    assert.ok(!(gradient * (end - start) < -1e-3), `${at / edgeStride}: ${gradient} %, ${start} to ${end}`);
  }
});

test('details exist for every place, and only known kinds', () => {
  const kinds = new Set(PLACE_KINDS.map(({ kind }) => kind));
  let count = 0;
  for (const [key, tile] of Object.entries(published.tiles)) {
    if (!tile.places) continue;
    const places = readJson(`public/city/tiles/places/${key}.json`);
    const { places: details } = readJson(`public/city/tiles/details/${key}.json`);
    count += places.length;
    for (const { id, k } of places) {
      assert.ok(kinds.has(k), id);
      assert.ok(details[id].src, id);
    }
  }
  assert.ok(count > 10_000);
});

test('the published manifest names no local files', () => {
  const text = JSON.stringify(published);
  assert.ok(!/[A-Z]:[\\/]|\.gpkg|\.json\.gz/.test(text));
  assert.deepEqual(Object.keys(published.tiles).sort(), source.tiles);
});

const unpack = (file) => new Uint8Array(inflateRawSync(readBytes(file)));

test('3D buildings can be drawn', () => {
  const { corner, normal, index, quarters } = decodeBuildings(unpack('public/city3d/buildings/0_0.tile'));
  const vertices = corner.length / 4;
  assert.ok(index.length > 10_000);
  assert.ok(index.every((i) => i < vertices));
  assert.equal(
    quarters.reduce((sum, { count }) => sum + count, 0),
    index.length,
  );
  for (const { low, high } of quarters) assert.ok(low > 150 && high < 560 && low < high);
  const { length } = normal.filter((value, i) => i % 4 === 2 && value > 100);
  assert.ok(length > 1000, 'roofs point upwards');
});

test('3D overview covers the city', () => {
  const { position, index, tiles } = decodeOverview(unpack('public/city3d/overview.tile'));
  assert.ok(tiles.length > 180);
  assert.ok(index.every((i) => i < position.length / 3));
  assert.ok(position.every(Number.isFinite));
});

test('3D trees stand in their tile', () => {
  const trees = decodeTrees(unpack('public/city3d/trees/0_0.tile'));
  assert.ok(trees.count > 500);
  for (let i = 0; i < trees.count; i++) {
    const { x, y, height, radius, ground } = trees.at(i);
    if (x < 0 || x > 1000 || y < 0 || y > 1000 || height < 1 || radius <= 0 || ground < 180)
      assert.fail(`tree ${i}`);
  }
});

test('no published file has an ending that download managers take over', () => {
  const files = fs.readdirSync('public', { recursive: true }).map(String);
  assert.deepEqual(
    files.filter((file) => /\.(bin|zip|gz|img|exe|pdf)$/i.test(file)),
    [],
  );
});
