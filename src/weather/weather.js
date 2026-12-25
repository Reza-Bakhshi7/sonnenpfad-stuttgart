// Loads the forecast and shows the weather at the chosen time in the time bar.
import { $, setIcon, storage } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { state } from '../state.js';
import { formatDateTime, formatNumber, t } from '../i18n/index.js';
import { forecastAt, fromOpenMeteo, isUsable, openMeteoUrl } from './forecast.js';

const CACHE = 'sonnenpfad.weather.stuttgart.v2';
const REFRESH = 10 * 60_000;
const RETRY = 60_000;

const ICONS = {
  clear: 'sun',
  partlyCloudy: 'cloud-sun',
  overcast: 'cloud',
  fog: 'cloud-fog',
  drizzle: 'cloud-rain',
  rain: 'cloud-rain',
  snow: 'cloud-snow',
  thunderstorm: 'cloud-storm',
  unknown: 'cloud',
};

let forecast = null;
let loading = true;
let loadingNow = null;
let timer = 0;

const isFresh = () => forecast && !forecast.stale && Date.now() - forecast.retrievedAt < REFRESH;

export function setUpWeather() {
  try {
    const cached = JSON.parse(storage.get(CACHE));
    if (isUsable(cached)) forecast = cached;
  } catch {
    // An unreadable copy is replaced by the next forecast.
  }
  on('time', update);
  on('language', show);
  update();
  if (!isFresh()) load();
  const refresh = () => {
    if (!document.hidden && !isFresh()) load();
  };
  document.addEventListener('visibilitychange', refresh);
  addEventListener('online', refresh);
}

function load() {
  loadingNow ??= request()
    .then((loaded) => {
      forecast = loaded;
      storage.set(CACHE, JSON.stringify(loaded));
    })
    .catch((error) => console.warn('Weather:', error.message))
    .finally(() => {
      loadingNow = null;
      loading = false;
      update();
      clearTimeout(timer);
      timer = setTimeout(() => document.hidden || load(), isFresh() ? REFRESH : RETRY);
    });
}

// Our own Worker caches the forecast for everybody; without it (local file server) the
// browser asks Open-Meteo itself.
async function request() {
  const ask = async (url, timeout) => {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.json();
  };
  try {
    const answer = await ask('/api/weather', 11_000);
    if (isUsable(answer)) return answer;
  } catch (error) {
    console.warn('Weather:', error.message);
  }
  return fromOpenMeteo(await ask(openMeteoUrl(), 6500));
}

function update() {
  state.forecast = forecastAt(forecast, state.date, state.minutes);
  show();
  emit('forecast');
}

function show() {
  const now = state.forecast;
  $('weather-values').hidden = !now;
  $('weather-source').hidden = !now;
  setIcon($('weather-icon'), ICONS[now?.condition ?? 'unknown']);
  $('weather-condition').textContent = now
    ? t(`weather.${now.condition}`)
    : t(forecast ? 'weather.outside' : loading ? 'weather.loading' : 'weather.unavailable');
  $('weather-temperature').textContent = now ? `${formatNumber(now.temperature)} °C` : '';
  if (!now) return;

  const value = (id, amount, unit) => {
    $(id).textContent = Number.isFinite(amount) ? `${formatNumber(amount)} ${unit}` : '–';
  };
  value('weather-clouds', now.cloudCover, '%');
  value('weather-radiation', now.directRadiation, 'W/m²');
  value('weather-wind', now.windSpeed, 'km/h');
  // The forecast names where the wind comes from, the arrow shows where it goes.
  $('wind-arrow').style.rotate = `${(now.windDirection ?? 0) + 180}deg`;
  $('weather-source').textContent = forecast.source;
  $('weather-source').title = t('weather.retrieved', { time: formatDateTime(forecast.retrievedAt) });
}
