import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, checkPassword, toBase32, totpCode, totpStep } from '../worker/crypto.js';
import { hasSession } from '../worker/auth.js';
import { addDays, berlinDay } from '../worker/time.js';
import { createWorker, ORIGIN, PASSWORD, TOTP_SECRET } from './helpers/worker.js';

const currentCode = () => totpCode(TOTP_SECRET, totpStep(Date.now()));

async function logIn(worker) {
  const response = await worker.send('POST /api/admin/login', {
    body: { password: PASSWORD, code: await currentCode() },
  });
  return { response, Cookie: response.headers.get('Set-Cookie')?.split(';')[0] };
}

test('passwords and one-time codes', async () => {
  const stored = await hashPassword('secret', 10);
  assert(await checkPassword('secret', stored));
  assert(!(await checkPassword('Secret', stored)));
  assert(!(await checkPassword('secret', 'plain text')));
  // Test values of RFC 6238, last six digits
  assert.equal(await totpCode(TOTP_SECRET, totpStep(59_000)), '287082');
  assert.equal(await totpCode(TOTP_SECRET, totpStep(1_111_111_109_000)), '081804');
  assert.equal(toBase32(new TextEncoder().encode('12345678901234567890')), TOTP_SECRET);
});

test('without a session the admin page stays closed', async () => {
  const worker = await createWorker();
  const page = await worker.send('GET /admin/');
  assert.equal(page.status, 303);
  assert.equal(page.headers.get('Location'), '/admin/login');
  assert.equal(await (await worker.send('GET /admin/login')).text(), 'file /admin/login');
  for (const path of ['summary', 'server'])
    assert.equal((await worker.send(`GET /api/admin/${path}`)).status, 401, path);
  const settings = await worker.send('POST /api/admin/settings', { body: { maintenance: true } });
  assert.equal(settings.status, 401);
  assert.equal((await (await createWorker({ DB: undefined })).send('GET /admin/')).status, 503);
});

test('login opens a session that ends', async () => {
  const worker = await createWorker();
  const { response, Cookie } = await logIn(worker);
  assert.equal(response.status, 200);
  for (const part of ['__Host-sp_admin=', 'HttpOnly', 'Secure', 'SameSite=Strict'])
    assert(response.headers.get('Set-Cookie').includes(part), part);
  assert.equal(await (await worker.send('GET /admin/', { headers: { Cookie } })).text(), 'file /admin/');

  const token = Cookie.split('=')[1];
  assert(!JSON.stringify(worker.env.DB.query('SELECT * FROM admin_sessions')).includes(token));
  const request = new Request(ORIGIN, { headers: { Cookie } });
  assert(await hasSession(request, worker.env));
  assert(!(await hasSession(request, worker.env, Date.now() + 31 * 60_000)), 'idle for 31 minutes');

  await worker.send('POST /api/admin/logout', { headers: { Cookie } });
  assert.equal((await worker.send('GET /admin/', { headers: { Cookie } })).status, 303);
});

test('a code works only once, even at the same moment', async () => {
  const worker = await createWorker();
  const attempts = await Promise.all([logIn(worker), logIn(worker), logIn(worker)]);
  assert.deepEqual(attempts.map(({ response }) => response.status).sort(), [200, 401, 401]);
});

test('five wrong passwords lock the connection, but nobody else', async () => {
  const worker = await createWorker();
  const attempt = async (address, password) => {
    const response = await worker.send('POST /api/admin/login', {
      body: { password, code: await currentCode() },
      headers: { 'CF-Connecting-IP': address },
    });
    return response.status;
  };
  const together = await Promise.all(Array.from({ length: 12 }, () => attempt('192.0.2.1', 'wrong')));
  assert.equal(together.filter((status) => status === 401).length, 5);
  assert.equal(await attempt('192.0.2.1', PASSWORD), 429);
  assert.equal(await attempt('192.0.2.2', PASSWORD), 200);
});

test('requests from other websites are refused', async () => {
  const worker = await createWorker();
  const { Cookie } = await logIn(worker);
  for (const Origin of ['https://example.com', 'null'])
    for (const path of ['login', 'logout', 'settings']) {
      const response = await worker.send(`POST /api/admin/${path}`, {
        body: {},
        headers: { Cookie, Origin },
      });
      assert.equal(response.status, 403, `${path} from ${Origin}`);
    }
});

test('settings switch maintenance and browser routing', async () => {
  const worker = await createWorker();
  const { Cookie } = await logIn(worker);
  const change = async (body) =>
    (await worker.send('POST /api/admin/settings', { body, headers: { Cookie } })).json();
  assert.deepEqual(await change({ browserRouting: true, maintenance: 'yes', retentionDays: 5, unknown: 1 }), {
    maintenance: false,
    browserRouting: true,
    retentionDays: 760,
  });
  assert.deepEqual(await (await worker.send('GET /city-config.json')).json(), { serverRouting: false });

  await change({ maintenance: true });
  const page = await worker.send('GET /');
  assert.equal(page.status, 503);
  assert.equal(await page.text(), 'Wartung');
  assert.equal((await worker.send('GET /admin/', { headers: { Cookie } })).status, 200);
});

test('the summary compares with the period before', async () => {
  const worker = await createWorker();
  const { DB } = worker.env;
  const { Cookie } = await logIn(worker);
  const today = berlinDay();
  const insert = (daysAgo, metric, dim, n) =>
    DB.prepare('INSERT INTO counts VALUES (?, ?, ?, ?)').bind(addDays(today, -daysAgo), metric, dim, n).run();
  await insert(2, 'route', 'standard|shade', 7);
  await insert(8, 'route', 'standard|shade', 3);
  const load = async () =>
    (await worker.send('GET /api/admin/summary?days=7', { headers: { Cookie } })).json();
  const routes = ({ totals }) => totals.find(({ metric }) => metric === 'route');

  assert.deepEqual(routes(await load()), { metric: 'route', dim: 'standard|shade', n: 7, before: null });
  await insert(13, 'route', 'standard|shade', 2);
  assert.equal(routes(await load()).before, 5);
  assert.deepEqual((await load()).daily, [{ day: addDays(today, -2), metric: 'route', n: 7 }]);
});

test('the routing server reports with its token', async () => {
  const worker = await createWorker();
  const { Cookie } = await logIn(worker);
  const metrics = { load: [0.1, 0.2, 0.3], mem: {}, disk: {}, net: {}, db: {}, api: {} };
  const report = (body, token) =>
    worker.send('POST /api/ops', { body, headers: { 'X-Ops-Token': token, Origin: '' } });
  assert.equal((await report(metrics, 'wrong')).status, 401);
  assert.equal((await report({ load: [] }, 'a'.repeat(32))).status, 400);
  assert.equal((await report(metrics, 'a'.repeat(32))).status, 204);
  const answer = await (await worker.send('GET /api/admin/server', { headers: { Cookie } })).json();
  assert.equal(answer.outdated, false);
  assert.deepEqual(answer.metrics, metrics);
});

test('unknown paths and methods', async () => {
  const worker = await createWorker();
  assert.equal((await worker.send('GET /api/toString')).status, 404);
  const response = await worker.send('GET /api/event');
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'POST');
});

test('the site works without its database', async () => {
  const broken = { prepare: () => ({ all: () => Promise.reject(new Error('D1 is down')) }) };
  const worker = await createWorker({ DB: broken });
  assert.equal(await (await worker.send('GET /')).text(), 'file /');
  assert.deepEqual(await (await worker.send('GET /city-config.json')).json(), { serverRouting: true });
});
