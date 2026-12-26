import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readEvents, rollUp } from '../worker/stats.js';
import { addDays, berlinDay, DAY } from '../worker/time.js';
import { describeBrowser, networkOf } from '../worker/visitor.js';
import { createWorker } from './helpers/worker.js';

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/131.0';
const event = (body, headers) => ({ body, headers: { 'User-Agent': ANDROID, ...headers } });
const pageView = { e: [{ t: 'pv', v: 'route' }], d: 'm', l: 'de' };

const countsOf = ({ env }) =>
  Object.fromEntries(
    env.DB.query('SELECT metric, dim, n FROM counts').map((r) => [`${r.metric} ${r.dim}`, r.n]),
  );

test('only known events with harmless values are counted', () => {
  const events = [
    { t: 'pv', v: 'route' },
    { t: 'route', v: 'wheelchair|shade' },
    { t: 'position', v: '48.77,9.18' },
    { t: 'filter', v: '<script>' },
    { t: 'view', v: '3_-4' },
    { t: 'constructor', v: 'x' },
    { t: 'pv' },
    null,
  ];
  assert.deepEqual(readEvents({ e: events }), [
    ['pv', 'route'],
    ['route', 'wheelchair|shade'],
    ['view', '3_-4'],
  ]);
  assert.deepEqual(readEvents(null), []);
  assert.equal(readEvents({ e: Array(50).fill({ t: 'pv', v: 'route' }) }).length, 20);
});

test('counts per day and stores nothing personal', async () => {
  const worker = await createWorker();
  assert.equal((await worker.send('POST /api/event', event(pageView))).status, 204);
  await worker.send('POST /api/event', event({ e: [{ t: 'filter', v: 'slope' }], d: 'm', l: 'de' }));
  await worker.send(
    'POST /api/event',
    event(
      { e: [{ t: 'pv', v: 'explore' }], d: 'd', l: 'en' },
      { 'User-Agent': FIREFOX, 'CF-Connecting-IP': '198.51.100.2' },
    ),
  );

  const counts = countsOf(worker);
  for (const key of ['pv route', 'pv explore', 'filter slope', 'device mobile', 'os Windows', 'lang en'])
    assert.equal(counts[key], 1, key);
  const visitors = worker.env.DB.query('SELECT * FROM visitors');
  assert.equal(visitors.length, 2);
  const stored = JSON.stringify([counts, visitors]);
  for (const secret of ['203.0.113.7', '198.51.100.2', 'Pixel', 'Firefox/131'])
    assert(!stored.includes(secret), secret);
});

test('objections, robots and other websites are not counted', async () => {
  const worker = await createWorker();
  await worker.send('POST /api/event', event(pageView, { 'Sec-GPC': '1' }));
  await worker.send('POST /api/event', event(pageView, { DNT: '1' }));
  await worker.send('POST /api/event', event(pageView, { 'User-Agent': 'Googlebot/2.1' }));
  const foreign = await worker.send('POST /api/event', event(pageView, { Origin: 'https://example.com' }));
  assert.equal(foreign.status, 403);
  assert.deepEqual(countsOf(worker), {});
});

test('bodies and visitors have limits', async () => {
  const worker = await createWorker();
  const large = await worker.send('POST /api/event', event({ ...pageView, extra: 'x'.repeat(5000) }));
  assert.equal(large.status, 413);
  const many = { e: Array(20).fill({ t: 'layer', v: 'slope' }) };
  for (let i = 0; i < 25; i++) await worker.send('POST /api/event', event(many));
  assert.equal(countsOf(worker)['layer slope'], 400);
});

test('at night visitors become numbers and their hashes disappear', async () => {
  const worker = await createWorker();
  await worker.send('POST /api/event', event(pageView));
  const { DB } = worker.env;
  const old = addDays(berlinDay(), -800);
  await DB.prepare("INSERT INTO counts VALUES (?, 'pv', 'route', 5)").bind(old).run();

  await rollUp(worker.env, Date.now() + DAY);
  assert.equal(DB.query('SELECT * FROM visitors').length, 0);
  assert.equal(DB.query("SELECT * FROM settings WHERE key LIKE 'salt:%'").length, 0);
  const counts = countsOf(worker);
  assert.equal(counts['visitors '], 1);
  assert.equal(counts['pv route'], 1);
  await rollUp(worker.env, Date.now() + DAY); // a second run changes nothing
  assert.deepEqual(countsOf(worker), counts);
});

test('visitors are described coarsely', () => {
  assert.deepEqual(describeBrowser(ANDROID), { browser: 'Chrome', system: 'Android', isBot: false });
  assert.equal(
    describeBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604').system,
    'iOS',
  );
  const network = (address) =>
    networkOf(new Request('https://x.test', { headers: { 'CF-Connecting-IP': address } }));
  assert.equal(network('203.0.113.7'), '203.0.113.7');
  assert.equal(network('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:db8:1:2');
  assert.equal(network('2001:db8::1'), '2001:db8:0:0');
});

test('one connection cannot flood the database', async () => {
  const used = {};
  const WRITES = { limit: async ({ key }) => ({ success: (used[key] = (used[key] ?? 0) + 1) <= 2 }) };
  const worker = await createWorker({ WRITES });
  const send = (agent, address) =>
    worker.send(
      'POST /api/event',
      event(pageView, { 'User-Agent': `${FIREFOX} ${agent}`, 'CF-Connecting-IP': address }),
    );
  // A new browser name for every request does not help.
  const answers = [];
  for (const agent of ['a', 'b', 'c']) answers.push((await send(agent, '203.0.113.7')).status);
  assert.deepEqual(answers, [204, 204, 429]);
  assert.equal((await send('a', '203.0.113.8')).status, 204);
  assert.equal((await worker.send('GET /city-config.json')).status, 200);
});
