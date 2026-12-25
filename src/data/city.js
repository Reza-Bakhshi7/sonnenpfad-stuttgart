import { state } from '../state.js';
import { createProjection, pointInMultiPolygon } from '../lib/geo.js';

const base = new URL('/city/', location.origin);

let projection;
export let routingServerEnabled = true;

async function getJson(path) {
  const response = await fetch(new URL(path, base));
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

// The configuration is optional: { "serverRouting": false } switches the routing server
// off for everybody without a new release (docs/operations-runbook.md).
async function loadConfig() {
  const response = await fetch('/city-config.json').catch(() => null);
  return response?.ok ? response.json().catch(() => ({})) : {};
}

export async function loadCity() {
  const [city, cityBoundary, stateBoundary, config] = await Promise.all([
    getJson('manifest.json'),
    getJson('stuttgart-boundary.json'),
    getJson('bw-boundary.json').catch(() => null),
    loadConfig(),
  ]);
  projection = createProjection(city);
  routingServerEnabled = config.serverRouting !== false;
  Object.assign(state, { city, cityBoundary, stateBoundary });
}

export const toLocal = (lngLat) => projection.toLocal(lngLat);
export const toLngLat = (local) => projection.toLngLat(local);
export const inCity = (lngLat) => pointInMultiPolygon(lngLat, state.cityBoundary.geometry.coordinates);

const MAX_CACHED = 700;
const files = new Map();

// Tile files change only together with the revision in the manifest.
export function cityFile(path) {
  if (!files.has(path)) {
    const request = getJson(`${path}?v=${state.city.revision}`);
    request.catch(() => files.delete(path));
    files.set(path, request);
    if (files.size > MAX_CACHED) files.delete(files.keys().next().value);
  }
  return files.get(path);
}

export const cityBase = base.href;
