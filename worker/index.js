// The Worker in front of the static files: weather, usage statistics and the admin page.
// Which paths reach it is set in wrangler.jsonc (run_worker_first).
import { forAdmin, hasSession, isConfigured, login, logout } from './auth.js';
import { HttpError, json, readJson } from './http.js';
import { getServerReport, saveServerReport } from './server-report.js';
import { readSettings, saveSettings } from './settings.js';
import { countEvents, getSummary, rollUp } from './stats.js';
import { networkOf } from './visitor.js';
import { getWeather } from './weather.js';

const API = {
  '/api/weather': { GET: getWeather },
  '/api/event': { POST: countEvents },
  '/api/ops': { POST: saveServerReport },
  '/api/admin/login': { POST: login },
  '/api/admin/logout': { POST: logout },
  '/api/admin/summary': { GET: forAdmin(getSummary) },
  '/api/admin/server': { GET: forAdmin(getServerReport) },
  '/api/admin/settings': { POST: forAdmin(changeSettings) },
};

export default {
  async fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    try {
      if (pathname.startsWith('/api/')) return await callApi(pathname, request, env, context);
      if (pathname === '/admin' || pathname.startsWith('/admin/'))
        return await showAdmin(pathname, request, env);
      return await showSite(pathname, request, env);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.code }, error);
      console.error(pathname, error);
      return json({ error: 'unavailable' }, { status: 503 });
    }
  },

  async scheduled(event, env, context) {
    context.waitUntil(rollUp(env));
  },
};

async function callApi(pathname, request, env, context) {
  const methods = Object.hasOwn(API, pathname) ? API[pathname] : null;
  if (!methods) throw new HttpError(404, 'not-found');
  const handler = methods[request.method];
  if (!handler) throw new HttpError(405, 'method', { Allow: Object.keys(methods).join(', ') });
  // Everything that writes: one connection must not use up the daily limit of the database.
  if (request.method === 'POST' && env.WRITES) {
    const { success } = await env.WRITES.limit({ key: networkOf(request) });
    if (!success) throw new HttpError(429, 'too-many', { 'Retry-After': '60' });
  }
  return handler(request, env, context);
}

async function showAdmin(pathname, request, env) {
  if (!isConfigured(env)) throw new HttpError(503, 'not-configured');
  if (pathname !== '/admin/login' && !(await hasSession(request, env)))
    return new Response(null, { status: 303, headers: { Location: '/admin/login' } });
  return env.ASSETS.fetch(request);
}

async function showSite(pathname, request, env) {
  const settings = await readSettings(env);
  const file = (path) => env.ASSETS.fetch(new URL(path, request.url));
  if (pathname === '/city-config.json') {
    const config = await (await file(pathname)).json();
    return json(settings.browserRouting ? { ...config, serverRouting: false } : config);
  }
  if (settings.maintenance) {
    const page = await file('/maintenance');
    const headers = new Headers(page.headers);
    headers.set('Cache-Control', 'no-store');
    headers.set('Retry-After', '600');
    return new Response(page.body, { status: 503, headers });
  }
  return env.ASSETS.fetch(request);
}

async function changeSettings(request, env) {
  const changed = await saveSettings(env, await readJson(request, 1024));
  await env.DB.prepare("INSERT INTO security (ts, kind, detail) VALUES (?, 'settings-changed', ?)")
    .bind(Date.now(), JSON.stringify(changed))
    .run();
  return json(await readSettings(env));
}
