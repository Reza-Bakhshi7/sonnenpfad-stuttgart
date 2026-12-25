// The routing server reports its state every five minutes (ops/metrics). A Worker cannot ask
// the server itself, because it may not call bare IP addresses.
import { safeEqual } from './crypto.js';
import { empty, HttpError, json, readJson } from './http.js';

const MAX_REPORT = 65_536; // bytes
const OUTDATED = 15 * 60_000;
const PARTS = ['mem', 'disk', 'net', 'db', 'api'];

export async function saveServerReport(request, env) {
  if (!env.DB || !env.OPS_TOKEN) throw new HttpError(503, 'not-configured');
  if (!safeEqual(request.headers.get('X-Ops-Token') ?? '', env.OPS_TOKEN))
    throw new HttpError(401, 'bad-token');
  const metrics = await readJson(request, MAX_REPORT);
  const complete =
    Array.isArray(metrics?.load) && PARTS.every((part) => metrics[part] && typeof metrics[part] === 'object');
  if (!complete) throw new HttpError(400, 'incomplete');
  await env.DB.prepare(
    `INSERT INTO settings (key, value) VALUES ('opsReport', ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
  )
    .bind(JSON.stringify({ at: Date.now(), metrics }))
    .run();
  return empty();
}

export async function getServerReport(request, env) {
  if (!env.OPS_TOKEN) return json({ configured: false });
  const stored = await env.DB.prepare("SELECT value FROM settings WHERE key = 'opsReport'").first('value');
  if (!stored) return json({ configured: true, at: null });
  const { at, metrics } = JSON.parse(stored);
  return json({ configured: true, at, metrics, outdated: Date.now() - at > OUTDATED });
}
