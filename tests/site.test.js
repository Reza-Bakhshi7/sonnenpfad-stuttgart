import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { PLACE_SEARCH_API, ROUTING_API } from '../src/config.js';
import { de } from '../src/i18n/de.js';
import { en } from '../src/i18n/en.js';
import { valuesOf } from '../src/explore/report-data.js';
import { readText, root } from './helpers/city.js';

// Text pages: German, English, topic of the district report, columns with figures.
const articles = [
  ['schattige-wege', 'en/shady-walks', 'shadeSummer'],
  ['rollstuhl-routen', 'en/wheelchair-routes', 'slope'],
  ['wege-ohne-treppen', 'en/step-free-routes', 'stairs'],
];
const articlePages = articles.flatMap(([german, english]) => [german, english]);
const pages = [
  'index',
  '404',
  'impressum',
  'datenschutz',
  'maintenance',
  'admin/index',
  'admin/login',
  ...articlePages,
];
const sources = fs
  .readdirSync(path.join(root, 'src'), { recursive: true })
  .filter((file) => file.endsWith('.js'))
  .map((file) => readText(`src/${file}`));
const code = [...sources, ...pages.map((page) => readText(`${page}.html`))].join('\n');

const leaves = (node, prefix = '') =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'object' ? leaves(value, `${prefix}${key}.`) : [[prefix + key, value]],
  );

test('German and English have the same texts', () => {
  // tagValues: values of OpenStreetMap; English shows an unknown one as it is.
  const [a, b] = [de, en].map(
    (texts) => new Map(leaves(texts).filter(([key]) => !key.startsWith('tagValues.'))),
  );
  assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort());
  const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [key, text] of a) {
    assert.ok(text.trim() && b.get(key).trim(), key);
    assert.equal(placeholders(text), placeholders(b.get(key)), key);
  }
});

test('texts used in the pages exist', () => {
  const known = new Set(leaves(de).map(([key]) => key));
  const used = [...code.matchAll(/data-t(?:-label|-placeholder)?="([\w.]+)"|\bt\('([\w.]+)'/g)];
  assert.ok(used.length > 150);
  assert.deepEqual(
    [...new Set(used.map((match) => match[1] ?? match[2]))].filter((key) => !known.has(key)),
    [],
  );
});

test('icons exist, and none is left over', () => {
  const icons = [...readText('public/icons.svg').matchAll(/<symbol[^>]* id="([\w-]+)"/g)].map(([, id]) => id);
  assert.ok(icons.length > 40);
  const used = new Set(
    [...code.matchAll(/icons\.svg#([\w-]+)|\bicon\('([\w-]+)'/g)].map((m) => m[1] ?? m[2]),
  );
  assert.deepEqual(
    [...used].filter((name) => !icons.includes(name)),
    [],
  );
  assert.deepEqual(
    icons.filter((name) => !used.has(name) && !code.includes(`'${name}'`)),
    [],
  );
});

test('the security policy allows exactly the services in use', () => {
  const [policy, adminPolicy] = readText('public/_headers').match(/Content-Security-Policy: .*/g);
  const hosts = (directive) =>
    (policy.match(new RegExp(`${directive} ([^;]*)`))[1].match(/https:\S+/g) ?? []).sort();
  const services = [
    ROUTING_API,
    PLACE_SEARCH_API,
    'https://api.open-meteo.com',
    'https://tiles.openfreemap.org',
  ];
  const rasters = [
    'https://tile.openstreetmap.org',
    'https://tile.opentopomap.org',
    'https://owsproxy.lgl-bw.de',
  ];
  assert.deepEqual(hosts('img-src'), [...rasters].sort());
  assert.deepEqual(hosts('connect-src'), [...services.map((url) => new URL(url).origin), ...rasters].sort());
  for (const text of [policy, adminPolicy]) assert.ok(!/unsafe|\*/.test(text));
  assert.ok(!adminPolicy.includes('https:'));
});

test('no inline scripts, styles or handlers', () => {
  for (const page of pages) {
    const html = readText(`${page}.html`);
    assert.ok(!/\son\w+="|\sstyle="|<style/.test(html), page);
    for (const [, attributes] of html.matchAll(/<script([^>]*)>/g))
      assert.match(attributes, /src="\/|application\/ld\+json/, page);
  }
  assert.ok(!/\.innerHTML|insertAdjacentHTML|\beval\(/.test(code));
});

test('search engines find the public pages only', () => {
  const canonical = { index: '/', impressum: '/impressum', datenschutz: '/datenschutz' };
  for (const page of articlePages) canonical[page] = `/${page}`;
  const sitemap = readText('public/sitemap.xml');
  for (const [page, address] of Object.entries(canonical)) {
    const html = readText(`${page}.html`);
    assert.ok(html.includes(`rel="canonical" href="https://sonnenpfad-stuttgart.de${address}"`), page);
    assert.match(html, /<meta\s+name="description"/, page);
    assert.ok(sitemap.includes(`<loc>https://sonnenpfad-stuttgart.de${address}</loc>`), page);
  }
  for (const page of ['404', 'maintenance', 'admin/index', 'admin/login'])
    assert.match(readText(`${page}.html`), /name="robots" content="noindex/, page);
});

test('every page links the legal notices', () => {
  for (const page of ['index', 'datenschutz', '404', 'maintenance', ...articlePages])
    assert.match(readText(`${page}.html`), /href="\/impressum"/, page);
});

test('the text pages show the figures of the district report', () => {
  const report = JSON.parse(readText('data/city/planner/report.json'));
  const districts = JSON.parse(readText('data/city/planner/districts.json')).districts;
  for (const [german, english, topic] of articles) {
    const values = valuesOf(report, topic, true);
    const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
    const expected = [...order.slice(0, 5), ...order.slice(-5).reverse()];
    for (const [page, locale] of [
      [german, 'de'],
      [english, 'en'],
    ]) {
      const number = (value) =>
        value.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const html = readText(`${page}.html`);
      const rows = [...html.split('class="pair"')[1].matchAll(/<th scope="row">([^<]+)<\/th>(.*?)<\/tr>/gs)];
      assert.deepEqual(
        rows.map(([, name, cells]) => [name, cells.match(/([\d.,]+)(?: %)?<\/td>\s*$/)[1]]),
        expected.map((i) => [districts.find((d) => d.id === report.districts[i]).name, number(values[i])]),
        page,
      );
      for (const other of [german, english])
        assert.ok(
          html.includes(
            `hreflang="${other === german ? 'de' : 'en'}" href="https://sonnenpfad-stuttgart.de/${other}"`,
          ),
          page,
        );
    }
  }
});

test('the citation file names the current version', () => {
  assert.match(
    readText('CITATION.cff'),
    new RegExp(`version: .?${JSON.parse(readText('package.json')).version}`),
  );
});
