import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forecastAt, fromMetNorway, fromOpenMeteo, isUsable } from '../src/weather/forecast.js';
import { getWeather, loadForecast } from '../worker/weather.js';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-10-14T10:00:00Z'); // noon in Stuttgart

const OPEN_METEO = {
  hourly: {
    time: ['2026-10-14T12:00', '2026-10-14T13:00'],
    temperature_2m: [18, 19],
    weather_code: [2, 61],
    cloud_cover: [40, 20],
    wind_speed_10m: [12, 14],
    direct_radiation: [200, 490],
  },
};
const MET_NORWAY = {
  properties: {
    timeseries: [
      {
        time: '2026-10-14T10:00:00Z',
        data: {
          instant: { details: { air_temperature: 17, cloud_area_fraction: 40, wind_speed: 3 } },
          next_1_hours: { summary: { symbol_code: 'partlycloudy_day' } },
        },
      },
    ],
  },
};

// Answers per host; a number is an error status, a function decides itself.
function mockServices(t, services) {
  const asked = [];
  t.mock.method(globalThis, 'fetch', async (input, { signal }) => {
    const url = new URL(input);
    asked.push(url.host + url.pathname);
    const service = url.host === 'api.met.no' ? services.metNorway : services.openMeteo;
    const answer = typeof service === 'function' ? await service(url, signal) : service;
    return typeof answer === 'number' ? new Response('', { status: answer }) : Response.json(answer);
  });
  return asked;
}

test('both services give the same format in local time', () => {
  const [first] = fromMetNorway(MET_NORWAY, NOW).rows;
  assert.equal(first.time, '2026-10-14T12:00');
  assert.equal(first.windSpeed, 10.8);
  assert.equal(first.directRadiation, null);
  assert.deepEqual(Object.keys(first), Object.keys(fromOpenMeteo(OPEN_METEO, NOW).rows[0]));
  assert.throws(() => fromOpenMeteo({ hourly: { time: ['x'], temperature_2m: [null] } }), /no temperatures/);
  assert.throws(() => fromMetNorway({}), /no time series/);
});

test('finds the weather of a moment', () => {
  const forecast = fromOpenMeteo(OPEN_METEO, NOW);
  assert.equal(forecastAt(forecast, '2026-10-14', 12 * 60 + 20).temperature, 18);
  const later = forecastAt(forecast, '2026-10-14', 12 * 60 + 50);
  assert.equal(later.condition, 'rain');
  assert.equal(later.directSun, 1);
  assert.equal(forecastAt(forecast, '2026-10-14', 15 * 60), null);
  assert.equal(forecastAt(null, '2026-10-14', 720), null);
  // Without radiation the clouds decide.
  assert.equal(forecastAt(fromMetNorway(MET_NORWAY, NOW), '2026-10-14', 720).directSun, 0.6 ** 1.5);
});

test('a forecast is usable for two days', () => {
  const forecast = fromOpenMeteo(OPEN_METEO, NOW);
  assert(isUsable(forecast, NOW + 47 * HOUR));
  assert(!isUsable(forecast, NOW + 49 * HOUR));
  assert(!isUsable({ ...forecast, version: 1 }, NOW));
  assert(!isUsable(null, NOW));
});

test('MET Norway steps in when Open-Meteo refuses or is slow', async (t) => {
  const asked = mockServices(t, { openMeteo: 429, metNorway: MET_NORWAY });
  assert.equal((await loadForecast()).source, 'MET Norway');
  assert.deepEqual(asked, [
    'api.open-meteo.com/v1/forecast',
    'api.met.no/weatherapi/locationforecast/2.0/compact',
  ]);

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const never = (url, signal) => new Promise((_, reject) => signal.addEventListener('abort', reject));
  mockServices(t, { openMeteo: never, metNorway: MET_NORWAY });
  const slow = loadForecast();
  t.mock.timers.tick(1800);
  assert.equal((await slow).source, 'MET Norway');
});

test('the German model steps in when the others fail', async (t) => {
  mockServices(t, {
    openMeteo: ({ pathname }) => (pathname.endsWith('dwd-icon') ? OPEN_METEO : 500),
    metNorway: 503,
  });
  assert.equal((await loadForecast()).source, 'Open-Meteo');
});

test('the Worker caches the forecast and keeps it when the services fail', async (t) => {
  const stored = new Map();
  globalThis.caches = {
    default: {
      match: async (key) => stored.get(String(key))?.clone(),
      put: async (key, response) => stored.set(String(key), response),
    },
  };
  t.after(() => delete globalThis.caches);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const pending = [];
  const ask = async () => {
    const context = { waitUntil: (promise) => pending.push(promise) };
    const response = await getWeather(new Request('https://x.test/api/weather'), {}, context);
    return { status: response.status, body: await response.json() };
  };

  mockServices(t, { openMeteo: 503, metNorway: 503 });
  assert.equal((await ask()).status, 503);

  const asked = mockServices(t, { openMeteo: OPEN_METEO, metNorway: 503 });
  const answers = await Promise.all([ask(), ask(), ask()]);
  assert(answers.every(({ body }) => body.source === 'Open-Meteo'));
  assert.equal(asked.length, 1, 'three visitors, one request');

  now += 11 * 60_000;
  mockServices(t, { openMeteo: 503, metNorway: 503 });
  const { body } = await ask();
  assert.equal(body.stale, true);
  assert.equal(body.retrievedAt, now - 11 * 60_000, 'old values keep their age');
  await Promise.all(pending);

  now += 48 * HOUR;
  assert.equal((await ask()).status, 503);
});
