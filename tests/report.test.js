import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import './helpers/browser.js';
import {
  cityValue,
  classesOf,
  colorsOf,
  placesOf,
  standOut,
  TOPICS,
  valuesOf,
} from '../src/explore/report-data.js';
import { classifier } from '../src/explore/report-houses.js';
import { themeOf } from '../src/explore/themes.js';
import { readJson } from './helpers/city.js';

const report = readJson('data/city/planner/report.json');
const round = (value, digits = 2) => Number(value.toFixed(digits));

test('crossings and ranking have the figures of the thesis', () => {
  const total = (topic) => report.count[topic].reduce((a, b) => a + b);
  assert.deepEqual(['crossings', 'audible', 'vibration', 'tactile'].map(total), [2029, 323, 904, 638]);
  const places = placesOf(report.ranking, 'low');
  const names = new Map(
    readJson('data/city/planner/districts.json').districts.map(({ id, name }) => [name, id]),
  );
  const placeOf = (name) => places[report.districts.indexOf(names.get(name))];
  assert.deepEqual(
    ['Wangen', 'Birkach', 'Ost', 'Hedelfingen', 'Obertürkheim', 'Untertürkheim', 'Mitte'].map(placeOf),
    [1, 2, 3, 4, 4, 6, 23],
  );
});

test('the browser network and the routing server know the same crossings', () => {
  const counts = Object.groupBy(
    readJson('services/profile-api-v1/poi_points.json').points.filter(([kind]) => kind === 1),
    ([, quality]) => quality,
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((quality) => counts[quality].length),
    [405, 480, 553, 593],
  );
});

test('the report has the published figures of the network analysis', () => {
  assert.equal(round(report.networkKm.reduce((a, b) => a + b)), 4305.45);
  assert.equal(round(cityValue(report, 'slope', true)), 15.76);
  assert.equal(round(cityValue(report, 'shadeSummer', true)), 61.32);
  assert.equal(round(cityValue(report, 'noise', true)), 18.99);
  assert.equal(round(cityValue(report, 'wind', true)), 11.25);
  for (const topic of Object.keys(TOPICS))
    assert.equal(valuesOf(report, topic, true).filter(Number.isFinite).length, 23, topic);
});

test('groups and places', () => {
  assert.deepEqual(classesOf([5, 1, 3, 2, 4]), [4, 0, 2, 1, 3]);
  assert.deepEqual(classesOf([0, 0, 0, 7]), [0, 0, 0, 3], 'equal values share a group');
  assert.deepEqual(placesOf([10, 30, 30, 5]), [3, 1, 1, 4]);
  assert.deepEqual(placesOf([10, 30, 30, 5], 'low'), [2, 3, 3, 1]);
  const { strong, weak } = standOut(report, 0);
  assert(strong.every(({ place }) => place <= 5) && weak.every(({ place }) => place > 18));
});

test('green is always the good end', () => {
  const [green, red] = ['#17806d', '#c9432f'];
  for (const [topic, { good }] of Object.entries(TOPICS)) {
    if (!good) continue;
    const colors = colorsOf(topic);
    assert.deepEqual([colors[0], colors.at(-1)], good === 'low' ? [green, red] : [red, green], topic);
  }
});

test('houses use the groups of the districts', () => {
  const classOf = classifier([2, 4, 10, 20], [0, 0, 1, 4]);
  assert.deepEqual([0, 6.9, 7, 14.9, 15, 99].map(classOf), [0, 0, 1, 1, 4, 4]);
  for (const topic of Object.keys(report.around.steps)) {
    const values = valuesOf(report, topic, true);
    const classes = classesOf(values);
    assert.deepEqual(values.map(classifier(values, classes)), classes, topic);
  }
});

test('the values around the houses fit the figures of the districts', () => {
  const { width, height, steps } = report.around;
  const read = (name) => fs.readFileSync(`data/city/planner/around/${name}.tile`);
  const districts = read('districts');
  assert.equal(districts.length, width * height);
  for (const topic of ['slope', 'noise', 'benches', 'trees']) {
    const cells = read(topic);
    const means = report.districts.map((id) => {
      const inside = [...cells].filter((value, i) => districts[i] === id && value !== 255);
      return (inside.reduce((a, b) => a + b, 0) / inside.length) * steps[topic];
    });
    // Cells count the same everywhere, paths do not, so only the order has to agree.
    const [a, b] = [placesOf(means), placesOf(valuesOf(report, topic, true))];
    const distance = a.reduce((sum, place, i) => sum + (place - b[i]) ** 2, 0);
    assert(1 - (6 * distance) / (23 * (23 ** 2 - 1)) > 0.8, topic);
  }
});

test('every filter knows its map theme', () => {
  assert.equal(themeOf('slope'), 'slope');
  assert.equal(themeOf('surfaceQuality'), 'surface');
  assert.equal(themeOf('width'), null);
});
