// The weather forecast for Stuttgart in one format, whichever service it comes from.
// Used by the browser and by the Worker behind /api/weather.
export const LOCATION = { latitude: 48.778, longitude: 9.18 };
const VERSION = 2;
const HOUR = 3_600_000;
const MAX_AGE = 48 * HOUR;

const HOURLY = [
  'temperature_2m',
  'apparent_temperature',
  'weather_code',
  'cloud_cover',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
  'direct_radiation',
  'shortwave_radiation',
  'terrestrial_radiation',
];

// "forecast" is the mix of the best models, "dwd-icon" the German weather service alone.
export function openMeteoUrl(model = 'forecast') {
  const url = new URL(`https://api.open-meteo.com/v1/${model}`);
  url.search = new URLSearchParams({
    ...LOCATION,
    timezone: 'Europe/Berlin',
    past_days: 1,
    forecast_days: model === 'forecast' ? 7 : 5,
    hourly: HOURLY.join(),
  });
  return url;
}

const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

function createForecast(source, rows, details) {
  const usable = rows.filter(({ temperature }) => temperature !== null);
  if (!usable.length) throw new Error(`${source}: no temperatures`);
  return {
    version: VERSION,
    source,
    licence: 'CC BY 4.0',
    timezone: 'Europe/Berlin',
    ...LOCATION,
    ...details,
    rows: usable,
  };
}

export function fromOpenMeteo(payload, retrievedAt = Date.now()) {
  const hourly = payload?.hourly;
  if (!hourly?.time?.length) throw new Error('Open-Meteo: no hourly values');
  const at = (name, i) => numberOrNull(hourly[name]?.[i]);
  return createForecast(
    'Open-Meteo',
    hourly.time.map((time, i) => ({
      time,
      temperature: at('temperature_2m', i),
      apparentTemperature: at('apparent_temperature', i),
      weatherCode: at('weather_code', i),
      cloudCover: at('cloud_cover', i),
      windSpeed: at('wind_speed_10m', i),
      windDirection: at('wind_direction_10m', i),
      windGust: at('wind_gusts_10m', i),
      directRadiation: at('direct_radiation', i),
      shortwaveRadiation: at('shortwave_radiation', i),
      terrestrialRadiation: at('terrestrial_radiation', i),
    })),
    { retrievedAt, radiationBasis: 'model', resolutionMinutes: 60 },
  );
}

// Symbols of MET Norway ("lightrainshowers_day") to WMO weather codes.
const SYMBOL_CODES = [
  ['thunder', 95],
  ['snow', 73],
  ['sleet', 73],
  ['rain', 63],
  ['fog', 45],
  ['partlycloudy', 2],
  ['fair', 1],
  ['clearsky', 0],
];

export function fromMetNorway(payload, retrievedAt = Date.now()) {
  const series = payload?.properties?.timeseries;
  if (!series?.length) throw new Error('MET Norway: no time series');
  const localTime = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  return createForecast(
    'MET Norway',
    series.map(({ time, data }) => {
      const details = data?.instant?.details ?? {};
      const symbol =
        (data?.next_1_hours ?? data?.next_6_hours ?? data?.next_12_hours)?.summary?.symbol_code ?? '';
      const metresPerSecond = numberOrNull(details.wind_speed);
      return {
        time: localTime.format(new Date(time)).replace(' ', 'T'),
        temperature: numberOrNull(details.air_temperature),
        apparentTemperature: null,
        weatherCode: SYMBOL_CODES.find(([name]) => symbol.includes(name))?.[1] ?? 3,
        cloudCover: numberOrNull(details.cloud_area_fraction),
        windSpeed: metresPerSecond === null ? null : metresPerSecond * 3.6,
        windDirection: numberOrNull(details.wind_from_direction),
        windGust: null,
        directRadiation: null,
        shortwaveRadiation: null,
        terrestrialRadiation: null,
      };
    }),
    { retrievedAt, radiationBasis: 'cloud-estimate', resolutionMinutes: 180 },
  );
}

export const isUsable = (forecast, now = Date.now()) =>
  forecast?.version === VERSION &&
  Array.isArray(forecast.rows) &&
  forecast.rows.some(({ temperature }) => Number.isFinite(temperature)) &&
  now - forecast.retrievedAt > -5 * 60_000 &&
  now - forecast.retrievedAt < MAX_AGE;

const clamp = (value) => Math.max(0, Math.min(1, value));

// How much of the sunshine comes through the clouds, 0 to 1. Without a radiation
// forecast it is estimated from the cloud cover.
function directSun({ directRadiation, cloudCover }) {
  if (directRadiation !== null) return clamp((directRadiation - 40) / 450);
  return cloudCover === null ? 1 : (1 - clamp(cloudCover / 100)) ** 1.5;
}

// The row closest to a local date and time, or null outside the forecast.
export function forecastAt(forecast, date, minutes) {
  const target = Date.parse(`${date}T00:00:00Z`) + minutes * 60_000;
  let best = null;
  let distance = ((forecast?.resolutionMinutes ?? 60) / 2 + 1) * 60_000;
  for (const row of forecast?.rows ?? []) {
    const difference = Math.abs(Date.parse(`${row.time.slice(0, 16)}:00Z`) - target);
    if (difference >= distance) continue;
    best = row;
    distance = difference;
  }
  return best && { ...best, directSun: directSun(best), condition: weatherCondition(best.weatherCode) };
}

const CONDITIONS = {
  clear: [0],
  partlyCloudy: [1, 2],
  overcast: [3],
  fog: [45, 48],
  drizzle: [51, 53, 55, 56, 57],
  rain: [61, 63, 65, 66, 67, 80, 81, 82],
  snow: [71, 73, 75, 77, 85, 86],
  thunderstorm: [95, 96, 99],
};

export const weatherCondition = (code) =>
  Object.keys(CONDITIONS).find((name) => CONDITIONS[name].includes(code)) ?? 'unknown';
