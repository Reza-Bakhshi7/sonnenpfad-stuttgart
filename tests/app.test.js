import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/browser.js';
import { groupDays, listDays } from '../src/admin/periods.js';
import { isLongDetour } from '../src/engine/detour.js';
import { berlinToDate, berlinTime, formatClock, hasLeaves, isDate } from '../src/lib/time.js';
import { usageAllowed } from '../src/lib/usage.js';
import { parentTile } from '../src/map/aerial.js';
import { neededLayers, tilesInView } from '../src/map/tiles.js';
import { findTurns } from '../src/route/directions.js';
import { heightAt, locate, measureLine, pointAt } from '../src/route/line.js';
import { collectNotices } from '../src/route/result.js';
import { describePlace, parseQuery, refineResults } from '../src/route/search.js';
import { readAddress } from '../src/route/share.js';

test('time in Stuttgart, also when the clocks change', () => {
  assert.equal(berlinToDate('2026-07-01', 720).toISOString(), '2026-07-01T10:00:00.000Z');
  assert.equal(berlinToDate('2026-12-01', 720).toISOString(), '2026-12-01T11:00:00.000Z');
  assert.equal(berlinToDate('2026-03-29', 180).toISOString(), '2026-03-29T01:00:00.000Z');
  assert.deepEqual(berlinTime(new Date('2026-12-31T23:30:00Z')), { date: '2027-01-01', minutes: 30 });
  assert.equal(formatClock(65), '01:05');
  assert.deepEqual(['2026-03-31', '2026-04-01', '2026-10-31', '2026-11-01'].map(hasLeaves), [
    false,
    true,
    true,
    false,
  ]);
  assert.ok(isDate('2026-02-28') && !isDate('2026-2-3') && !isDate('2026-13-01') && !isDate(null));
});

test('positions along a route', () => {
  const line = measureLine([
    [0, 0],
    [30, 0],
    [30, 40],
  ]);
  assert.equal(line.length, 70);
  assert.deepEqual(pointAt(line, 35), [30, 5]);
  assert.deepEqual(pointAt(line, -5), [0, 0]);
  assert.deepEqual(pointAt(line, 99), [30, 40]);
  assert.deepEqual(locate(line, [33, 10]), { distance: 3, along: 40 });

  const profile = [
    [0, 200],
    [50, null],
    [100, 260],
    [200, 280],
  ];
  assert.equal(heightAt(profile, 25), null);
  assert.equal(heightAt(profile, 150), 270);
});

test('a route that returns on itself: the part ahead counts', () => {
  const there = measureLine([
    [0, 0],
    [200, 0],
    [200, 2],
    [0, 2],
  ]);
  assert.ok(locate(there, [100, 1]).along < 110);
  assert.ok(locate(there, [100, 1], 250).along > 290);
});

test('directions name real turns only', () => {
  const turns = (coords) => findTurns(coords).map(({ turn }) => turn);
  const right = [
    [0, 0],
    [0, 100],
    [100, 100],
  ];
  assert.deepEqual(turns(right), ['right', 'arrive']);
  assert.deepEqual(turns(right.map(([x, y]) => [-x, y])), ['left', 'arrive']);
  const winding = Array.from({ length: 40 }, (_, i) => [Math.sin(i / 4) * 2, i * 10]);
  assert.deepEqual(turns(winding), ['arrive']);
  assert.deepEqual(turns([[0, 0]]), []);
});

const place = (properties, coordinates = [9.18, 48.77]) => ({
  geometry: { type: 'Point', coordinates },
  properties: { city: 'Stuttgart', ...properties },
});

test('a long detour is mentioned, a small one is not', () => {
  assert.equal(isLongDetour(12_139, 4349), true);
  assert.equal(isLongDetour(6400, 4349), false); // less than half as long again
  assert.equal(isLongDetour(700, 300), false); // twice as long, but only 400 m
  assert.equal(isLongDetour(5000, undefined), false);

  const route = { relaxed: [], snapDistances: [0, 0], known: { surface: 1, slope: 1, wheelchair: 1 } };
  const detour = { own: 12_139, usual: 4349 };
  for (const phone of [false, true]) {
    assert.deepEqual(collectNotices({ ...route, detour: null }, 'wheelchair', phone).notes, []);
    const [note] = collectNotices({ ...route, detour }, 'wheelchair', phone).notes;
    assert.match(note, /4[.,]3/);
  }
});

test('place search finds addresses and merges doubles', () => {
  assert.deepEqual(parseQuery('Königstr. 5a, Stuttgart'), { street: 'königstrasse', number: '5a' });
  const five = place({ street: 'Königstraße', housenumber: '5', postcode: '70173' });
  const fifty = place({ street: 'Königstraße', housenumber: '50', postcode: '70173' });
  assert.deepEqual(refineResults([fifty, five], 'Königstr 5'), [five]);
  assert.equal(describePlace(five).name, 'Königstraße 5');

  const stop = place({ name: 'Schlossplatz', osm_value: 'station', osm_key: 'railway' });
  const cafe = {
    name: 'Café',
    street: 'Hirschstraße',
    housenumber: '3',
    postcode: '70173',
    city: 'Stuttgart',
  };
  assert.equal(describePlace(place(cafe)).area, 'Hirschstraße 3, 70173 Stuttgart');
  const square = place({ name: 'Schlossplatz', osm_value: 'square', osm_key: 'place', district: 'Mitte' });
  assert.equal(refineResults([square, square, stop], 'Schlossplatz').length, 2);
});

test('links open the same route again', () => {
  const link = '?lang=en&from=48.1,9.1&to=48.2,9.2&date=2026-07-01&time=900&pref=shade&profile=custom';
  const read = readAddress(`${link}&steps=1&slope=uphill`);
  assert.deepEqual(read.points, [
    [48.1, 9.1],
    [48.2, 9.2],
  ]);
  assert.deepEqual([read.lang, read.date, read.minutes, read.preference], ['en', '2026-07-01', 900, 'shade']);
  assert.equal(read.custom.avoidSteps, true);
  assert.equal(read.custom.slopeMode, 'uphill');
  assert.equal(readAddress('?gentle=1').custom.slopeMode, 'both');
});

test('nonsense in the address is ignored', () => {
  const read = readAddress('?lang=xx&from=a,b&to=1&date=x&time=99999&pref=x&profile=x&theme=x&poi=1,99,x');
  assert.deepEqual(read.points, [null, null]);
  assert.deepEqual(
    [read.lang, read.date, read.preference, read.profile, read.theme],
    ['de', undefined, undefined, undefined, undefined],
  );
  assert.equal(read.minutes, 1439);
  assert.deepEqual(read.placeKinds, [1]);
});

test('tiles around the view, nearest first', () => {
  const tiles = Object.fromEntries(['0_0', '1_0', '2_0', '5_5'].map((key) => [key, 1]));
  const view = { grid: 1000, tiles };
  assert.deepEqual(tilesInView(view, [100, 100], [900, 900], [500, 500], { limit: 9 }), ['0_0', '1_0']);
  assert.deepEqual(tilesInView(view, [100, 100], [900, 900], [500, 500], { limit: 1 }), ['0_0']);
});

test('phones load paths only when zoomed in', () => {
  const layers = (options) =>
    neededLayers({
      exploring: true,
      pathsShown: true,
      view3d: false,
      zoom: 12,
      anyPlaces: false,
      aroundRoute: false,
      ...options,
    });
  assert.equal(layers({ phone: false }).paths, true);
  assert.equal(layers({ phone: true }).paths, false);
  assert.equal(layers({ phone: true, zoom: 15 }).paths, true);
  const { paths, places } = layers({ phone: false, pathsShown: false, anyPlaces: true });
  assert.deepEqual([paths, places], [false, true]);
});

test('a missing aerial image comes from the next lower zoom', () => {
  const url = 'https://example.org/wmts?TILEMATRIX=GoogleMapsCompatible:18&TILECOL=5&TILEROW=8';
  const { url: parent, right, bottom } = parentTile(url);
  const query = new URL(parent).searchParams;
  assert.deepEqual(
    ['TILEMATRIX', 'TILECOL', 'TILEROW'].map((name) => query.get(name)),
    ['GoogleMapsCompatible:17', '2', '4'],
  );
  assert.deepEqual([right, bottom], [1, 0]);
});

test('visits are counted on the real site only, and never against an objection', () => {
  const hostname = 'sonnenpfad-stuttgart.de';
  assert.equal(usageAllowed({ navigator: {}, hostname, optedOut: false }), true);
  assert.equal(usageAllowed({ navigator: {}, hostname: 'localhost', optedOut: false }), false);
  assert.equal(usageAllowed({ navigator: {}, hostname, optedOut: true }), false);
  assert.equal(usageAllowed({ navigator: { doNotTrack: '1' }, hostname }), false);
  assert.equal(usageAllowed({ navigator: { globalPrivacyControl: true }, hostname }), false);
});

test('the dashboard groups days, weeks and months', () => {
  const groups = (from, to) => groupDays(listDays(from, to));
  assert.equal(groups('2026-03-01', '2026-03-31').length, 31);
  const weeks = groups('2026-01-05', '2026-03-29');
  assert.equal(weeks.length, 12);
  assert.equal(weeks[0].days.length, 7);
  const months = groups('2026-01-01', '2026-12-31');
  assert.deepEqual([months.length, months[1].days.length], [12, 28]);
});
