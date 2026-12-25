// Login for the admin page: password and a one-time code from an authenticator app. The
// secrets ADMIN_PASSWORD_HASH, ADMIN_TOTP_SECRET (base32) and ADMIN_SESSION_KEY are set with
// scripts/admin-setup.js. Without them the admin page stays closed.
import { checkPassword, findTotpStep, hmacHex, randomBytes, sha256, toHex } from './crypto.js';
import { HttpError, json, readJson, requireSameOrigin } from './http.js';
import { berlinDay } from './time.js';
import { networkOf } from './visitor.js';

const COOKIE = '__Host-sp_admin';
const IDLE = 30 * 60_000;
const MAX_AGE = 8 * 60 * 60_000;
const LOCK = 15 * 60_000;
const MAX_FAILURES = 5; // per connection
// The limit for everybody together stops large attacks, but strangers must not be able to
// lock out the owner with a few wrong passwords.
const MAX_FAILURES_TOTAL = 100;

export const isConfigured = (env) =>
  Boolean(env.DB && env.ADMIN_PASSWORD_HASH && env.ADMIN_TOTP_SECRET && env.ADMIN_SESSION_KEY);

const cookie = (value, seconds) =>
  `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;

const readToken = (request) =>
  request.headers.get('Cookie')?.match(new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]{64})(?:;|$)`))?.[1];

export async function login(request, env) {
  if (!isConfigured(env)) throw new HttpError(503, 'not-configured');
  requireSameOrigin(request);
  const { password, code } = (await readJson(request, 1024)) ?? {};
  if (typeof password !== 'string' || typeof code !== 'string') throw new HttpError(400, 'bad-request');

  const now = Date.now();
  const attempt = await startAttempt(request, env, now);
  const passwordFits = await checkPassword(password, env.ADMIN_PASSWORD_HASH);
  const step = await findTotpStep(env.ADMIN_TOTP_SECRET, code, now);
  if (!passwordFits || step === null || !(await useUp(env, step))) throw new HttpError(401, 'invalid');

  const token = toHex(randomBytes(32));
  await env.DB.batch([
    env.DB.prepare("UPDATE security SET kind = 'login-ok' WHERE rowid = ?").bind(attempt),
    env.DB.prepare('DELETE FROM admin_sessions WHERE last < ? OR created < ?').bind(
      now - IDLE,
      now - MAX_AGE,
    ),
    env.DB.prepare('INSERT INTO admin_sessions (id, created, last) VALUES (?1, ?2, ?2)').bind(
      await sha256(token),
      now,
    ),
  ]);
  return json({ ok: true }, { headers: { 'Set-Cookie': cookie(token, MAX_AGE / 1000) } });
}

// Every attempt is written down as failed before it is checked, so that many attempts at the
// same moment count as well.
async function startAttempt(request, env, now) {
  // Lets repeated attempts of a day be recognised without storing the address.
  const connection = await hmacHex(env.ADMIN_SESSION_KEY, `${berlinDay(now)}|${networkOf(request)}`);
  const who = connection.slice(0, 16);
  const { meta } = await env.DB.prepare(
    "INSERT INTO security (ts, kind, detail) VALUES (?, 'login-failed', ?)",
  )
    .bind(now, who)
    .run();
  const failures = await env.DB.prepare(
    `SELECT COUNT(*) AS total, SUM(detail = ?) AS own FROM security WHERE kind = 'login-failed' AND ts > ?`,
  )
    .bind(who, now - LOCK)
    .first();
  if (failures.own > MAX_FAILURES || failures.total > MAX_FAILURES_TOTAL) {
    await env.DB.prepare('DELETE FROM security WHERE rowid = ?').bind(meta.last_row_id).run();
    throw new HttpError(429, 'locked');
  }
  return meta.last_row_id;
}

// A code is valid once: only the first request with a newer step changes the row.
async function useUp(env, step) {
  const { meta } = await env.DB.prepare(
    `INSERT INTO settings (key, value) VALUES ('totpLastStep', ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value
     WHERE CAST(excluded.value AS INTEGER) > CAST(settings.value AS INTEGER)`,
  )
    .bind(String(step))
    .run();
  return meta.changes === 1;
}

// The database only knows the hash of the token, so a copy of it opens no session.
export async function hasSession(request, env, now = Date.now()) {
  const token = readToken(request);
  if (!token || !isConfigured(env)) return false;
  const { meta } = await env.DB.prepare(
    'UPDATE admin_sessions SET last = ? WHERE id = ? AND last > ? AND created > ?',
  )
    .bind(now, await sha256(token), now - IDLE, now - MAX_AGE)
    .run();
  return meta.changes === 1;
}

export async function logout(request, env) {
  requireSameOrigin(request);
  const token = readToken(request);
  if (token && env.DB)
    await env.DB.prepare('DELETE FROM admin_sessions WHERE id = ?')
      .bind(await sha256(token))
      .run();
  return json({ ok: true }, { headers: { 'Set-Cookie': cookie('', 0) } });
}

// Wraps an API function that only the logged-in owner may call.
export const forAdmin = (handler) => async (request, env, context) => {
  if (request.method !== 'GET') requireSameOrigin(request);
  if (!(await hasSession(request, env))) throw new HttpError(401, 'login-required');
  return handler(request, env, context);
};
