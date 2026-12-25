// GET /api/weather: one forecast for all visitors, cached for ten minutes. If the services
// fail, the last forecast is good for another two days.
import { fromMetNorway, fromOpenMeteo, isUsable, LOCATION, openMeteoUrl } from '../src/weather/forecast.js';
import { json } from './http.js';

const FRESH = 10 * 60_000;
const SLOW = 1800; // after this time the second service is asked as well
const TIMEOUT = 9500;
const MET_NORWAY = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${LOCATION.latitude}&lon=${LOCATION.longitude}`;
// MET Norway asks for an address in the User-Agent.
const USER_AGENT = 'Sonnenpfad-Stuttgart (https://sonnenpfad-stuttgart.de)';
const REFUSED = [403, 429];

let loading = null;

export async function getWeather(request, env, context) {
  const cache = caches.default;
  const key = new URL('/api/weather/cache-v2', request.url);
  const cached = await readCache(cache, key);
  if (cached && Date.now() < Math.max(cached.retrievedAt + FRESH, cached.freshUntil ?? 0))
    return json(cached);

  const refresh = () => {
    loading ??= loadForecast()
      .then(async (forecast) => {
        const headers = { 'Cache-Control': 'public, max-age=172800' };
        await cache.put(key, Response.json(forecast, { headers })).catch(() => {});
        return forecast;
      })
      .finally(() => (loading = null));
    return loading;
  };
  if (cached) {
    context.waitUntil(refresh().catch((error) => console.warn('Weather:', error)));
    return json({ ...cached, stale: true });
  }
  try {
    return json(await refresh());
  } catch (error) {
    console.warn('Weather:', error);
    return json({ error: 'weather-unavailable' }, { status: 503, headers: { 'Retry-After': '60' } });
  }
}

async function readCache(cache, key) {
  const forecast = await cache
    .match(key)
    .then((hit) => hit?.json())
    .catch(() => null);
  return isUsable(forecast) ? forecast : null;
}

// Open-Meteo first. If it fails or takes long, MET Norway is asked too and the first
// answer wins. Open-Meteo refuses requests now and then, because all Workers share a few
// addresses; asking again would not help then.
export async function loadForecast() {
  const stop = new AbortController();
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(TIMEOUT)]);
  const load = async (url, headers) => {
    const response = await fetch(url, { signal, headers: { Accept: 'application/json', ...headers } });
    if (!response.ok)
      throw Object.assign(new Error(`${url}: ${response.status}`), { status: response.status });
    return response;
  };
  const openMeteo = async (model) => fromOpenMeteo(await (await load(openMeteoUrl(model))).json());
  const metNorway = async () => {
    const response = await load(MET_NORWAY, { 'User-Agent': USER_AGENT });
    const expires = Date.parse(response.headers.get('Expires') ?? '');
    return { ...fromMetNorway(await response.json()), freshUntil: Number.isNaN(expires) ? 0 : expires };
  };

  let timer;
  const first = openMeteo('forecast');
  const failedOrSlow = new Promise((resolve) => {
    timer = setTimeout(resolve, SLOW);
    first.catch(resolve);
  });
  try {
    return await Promise.any([
      first.catch((error) => {
        if (REFUSED.includes(error.status)) throw error;
        return openMeteo('dwd-icon');
      }),
      failedOrSlow.then(metNorway),
    ]);
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}
