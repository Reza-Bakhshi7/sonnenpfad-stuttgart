// Usage statistics without cookies: the app reports what is used, the database only keeps
// how often per day. Visitors of the same day are told apart by a hash of address and
// browser; its random salt is deleted every night, together with the hashes.
import { sha256 } from './crypto.js';
import { empty, json, readJson, requireSameOrigin } from './http.js';
import { readSettings } from './settings.js';
import { addDays, berlinDay, berlinHour, DAY, weekday } from './time.js';
import { describeBrowser, networkOf } from './visitor.js';

const NEW_SESSION_AFTER = 30 * 60_000;
const ACTIVE = 5 * 60_000;
const MAX_BODY = 4096; // bytes
const MAX_EVENTS = 20; // per request
const MAX_EVENTS_PER_DAY = 400; // per visitor
const SECURITY_LOG_DAYS = 180;

// Event -> allowed values. Everything else is dropped, so nothing personal can slip in.
const EVENTS = {
  pv: /^(route|explore)$/, // opened the app
  mode: /^(route|explore)$/,
  route: /^[a-z]{3,20}\|(balanced|shade|sun)$/i, // profile|preference
  route_fail: /^[a-z]{3,30}$/i,
  route_area: /^\d{1,2}$/, // district of start or destination
  nav: /^(start|reroute|arrive)$/,
  layer: /^[a-z0-9]{1,20}$/i, // theme or kind of place
  view: /^-?\d{1,3}_-?\d{1,3}$/, // square kilometre on the map
  view3d: /^on$/,
  shade: /^on$/,
  district: /^\d{1,2}$/,
  filter: /^[a-z]{2,20}$/i,
  export: /^(csv|geojson)$/,
};
const DEVICES = { m: 'mobile', d: 'desktop' };
const LANGUAGES = ['de', 'en'];

// { e: [{ t: event, v: value }], d: 'm' | 'd', l: 'de' | 'en' }
export function readEvents(body) {
  if (!Array.isArray(body?.e)) return [];
  return body.e
    .slice(0, MAX_EVENTS)
    .filter((event) => typeof event?.v === 'string' && Object.hasOwn(EVENTS, event.t))
    .filter(({ t, v }) => EVENTS[t].test(v))
    .map(({ t, v }) => [t, v]);
}

export async function countEvents(request, env) {
  requireSameOrigin(request);
  const { headers } = request;
  const objection = headers.get('Sec-GPC') === '1' || headers.get('DNT') === '1';
  const userAgent = headers.get('User-Agent') ?? '';
  const { browser, system, isBot } = describeBrowser(userAgent);
  if (!env.DB || objection || isBot) return empty();
  const network = networkOf(request);

  const body = await readJson(request, MAX_BODY);
  const events = readEvents(body);
  if (!events.length) return empty();

  const now = Date.now();
  const day = berlinDay(now);
  const hash = (await sha256([await saltOf(env, day), network, userAgent].join('|'))).slice(0, 24);
  if ((await noteVisitor(env, day, hash, now, events.length)) > MAX_EVENTS_PER_DAY) return empty();

  if (events.some(([type]) => type === 'pv')) {
    events.push(['browser', browser], ['os', system]);
    events.push(['hour', String(berlinHour(now))], ['weekday', String(weekday(day))]);
    if (Object.hasOwn(DEVICES, body.d)) events.push(['device', DEVICES[body.d]]);
    if (LANGUAGES.includes(body.l)) events.push(['lang', body.l]);
  }
  await env.DB.batch(
    events.map(([metric, dim]) =>
      env.DB.prepare(
        `INSERT INTO counts (day, metric, dim, n) VALUES (?, ?, ?, 1)
         ON CONFLICT (day, metric, dim) DO UPDATE SET n = n + 1`,
      ).bind(day, metric, dim),
    ),
  );
  return empty();
}

const salts = new Map(); // day -> salt, saves two queries per request

async function saltOf(env, day) {
  if (!salts.has(day)) {
    const key = `salt:${day}`;
    await env.DB.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)')
      .bind(key, JSON.stringify(crypto.randomUUID()))
      .run();
    const salt = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first('value');
    salts.clear();
    salts.set(day, salt);
  }
  return salts.get(day);
}

// Returns how many events this visitor has sent today.
const noteVisitor = (env, day, hash, now, events) =>
  env.DB.prepare(
    `INSERT INTO visitors (day, hash, first, last, events) VALUES (?1, ?2, ?3, ?3, ?4)
     ON CONFLICT (day, hash) DO UPDATE SET
       sessions = sessions + (?3 - last > ?5),
       duration = duration + CASE WHEN ?3 - last > ?5 THEN 0 ELSE ?3 - last END,
       events = events + ?4,
       last = ?3
     RETURNING events`,
  )
    .bind(day, hash, now, events, NEW_SESSION_AFTER)
    .first('events');

// Every night: the visitors of past days become plain numbers, hashes and salts are deleted.
export async function rollUp(env, now = Date.now()) {
  if (!env.DB) return;
  const today = berlinDay(now);
  const { retentionDays } = await readSettings(env);
  const sum = (metric, value) =>
    env.DB.prepare(
      `INSERT INTO counts (day, metric, dim, n)
       SELECT day, '${metric}', '', ${value} FROM visitors WHERE day < ? GROUP BY day
       ON CONFLICT (day, metric, dim) DO UPDATE SET n = excluded.n`,
    ).bind(today);
  await env.DB.batch([
    sum('visitors', 'COUNT(*)'),
    sum('sessions', 'SUM(sessions)'),
    sum('duration_s', 'SUM(duration) / 1000'),
    env.DB.prepare('DELETE FROM visitors WHERE day < ?').bind(today),
    env.DB.prepare("DELETE FROM settings WHERE key LIKE 'salt:%' AND key < ?").bind(`salt:${today}`),
    env.DB.prepare('DELETE FROM counts WHERE day < ?').bind(addDays(today, -retentionDays)),
    env.DB.prepare('DELETE FROM security WHERE ts < ?').bind(now - SECURITY_LOG_DAYS * DAY),
  ]);
}

// GET /api/admin/summary?days=30: numbers for the dashboard. `before` is the period of the
// same length right before, null if counting had not started then.
export async function getSummary(request, env) {
  const wanted = Number(new URL(request.url).searchParams.get('days')) || 30;
  const days = Math.max(1, Math.min(365, Math.round(wanted)));
  const now = Date.now();
  const today = berlinDay(now);
  const from = addDays(today, 1 - days);
  const before = addDays(from, -days);

  const [daily, totals, start, visitors, security] = await env.DB.batch([
    env.DB.prepare(
      `SELECT day, metric, SUM(n) AS n FROM counts
       WHERE day >= ? AND metric IN ('visitors', 'pv', 'route') GROUP BY day, metric`,
    ).bind(from),
    env.DB.prepare(
      `SELECT metric, dim, SUM((day >= ?1) * n) AS n, SUM((day < ?1) * n) AS before FROM counts
       WHERE day >= ?2 GROUP BY metric, dim ORDER BY n DESC`,
    ).bind(from, before),
    env.DB.prepare('SELECT MIN(day) AS day FROM counts'),
    env.DB.prepare(
      `SELECT COUNT(*) AS visitors, COALESCE(SUM(sessions), 0) AS sessions,
              COALESCE(SUM(duration), 0) / 1000 AS duration, COALESCE(SUM(last > ?), 0) AS active
       FROM visitors WHERE day = ?`,
    ).bind(now - ACTIVE, today),
    env.DB.prepare('SELECT ts, kind, detail FROM security ORDER BY ts DESC LIMIT 20'),
  ]).then((answers) => answers.map(({ results }) => results));

  const comparable = start[0].day !== null && start[0].day <= before;
  return json({
    from,
    today,
    daily,
    totals: totals.map((row) => ({ ...row, before: comparable ? row.before : null })),
    live: visitors[0], // today's visitors, not yet part of the counts
    security,
    settings: await readSettings(env),
  });
}
