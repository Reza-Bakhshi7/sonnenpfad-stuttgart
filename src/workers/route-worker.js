// Finds routes away from the main thread. Asks the routing server first and calculates on
// the device if the server is switched off, unreachable or busy.
import { isLongDetour } from '../engine/detour.js';
import { loadNetwork, tilesAlong } from '../engine/network.js';
import { buildAdjacency, buildComponents, findBestRoute, findRoute } from '../engine/routing.js';
import { buildRequest, requestRoute, supportsRequest } from '../engine/server-route.js';
import { shadedShares, shadeModel } from '../engine/shadows.js';
import { sunPosition } from '../engine/sun.js';
import { createProjection } from '../lib/geo.js';
import { unpack } from '../map/city3d/files.js';

const SERVER_TIMEOUT = 15_000;
const SERVER_RETRY = 60_000;
const MAX_TILES = 60;

let city;
let base;
let server; // URL of the routing server or null
let projection;
let capabilities;
let retryServerAt = 0;
let network;
let running;
let shadeCache = {};
const obstacleTiles = new Map();

self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    ({ city, base, server } = data);
    projection = createProjection(city);
    if (server) serverCapabilities();
    return;
  }
  running?.abort();
  const { signal } = (running = new AbortController());
  try {
    const answer = (await askServer(data, signal)) ?? (await calculate(data));
    if (!signal.aborted) answer.route.detour = await findDetour(data, answer, signal);
    if (!signal.aborted) self.postMessage({ id: data.id, ...answer });
  } catch (error) {
    if (signal.aborted) return;
    console.error(error);
    self.postMessage({ id: data.id, route: { error: 'failed' } });
  }
};

// How long the usual walking route is, if the one for this profile is much longer.
async function findDetour(data, { route, direct }, signal) {
  if (!direct || data.options.mobilityProfile === 'standard') return null;
  const [a, b] = [data.start, data.end].map(projection.toLocal);
  // No route is shorter than the straight line, so most routes need no second search.
  if (!isLongDetour(direct.length, Math.hypot(b[0] - a[0], b[1] - a[1]))) return null;
  const usual = { ...data, options: { mobilityProfile: 'standard', preference: 'balanced' } };
  try {
    const answer = await (route.source === 'server' ? askServer(usual, signal) : calculate(usual));
    const length = answer?.route.length;
    return isLongDetour(direct.length, length) ? { own: direct.length, usual: length } : null;
  } catch (error) {
    if (!signal.aborted) console.warn('Usual walking route:', error); // the route stands without it
    return null;
  }
}

function serverCapabilities() {
  capabilities ??= fetch(new URL('capabilities', server), {
    credentials: 'omit',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
    .then((answer) => {
      if (!answer) pauseServer();
      return answer;
    });
  return capabilities;
}

function pauseServer() {
  capabilities = undefined;
  retryServerAt = Date.now() + SERVER_RETRY;
}

async function askServer({ start, end, options, time, leaves }, signal) {
  if (!server || Date.now() < retryServerAt) return null;
  const available = await serverCapabilities();
  const request = buildRequest(start, end, options, { time, leaves });
  if (!available || !supportsRequest(available, request)) return null;
  const limits = { signal: AbortSignal.any([signal, AbortSignal.timeout(SERVER_TIMEOUT)]) };
  let route;
  try {
    route = await requestRoute(server, request, projection.toLocal, limits);
  } catch (error) {
    if (signal.aborted) throw error;
    console.warn('Calculating on this device instead:', error.message);
    pauseServer();
    return null;
  }
  if (route.error || options.preference === 'balanced') return { route, direct: route };
  // Only for the comparison "the direct way takes … minutes"; the route stands without it.
  const shortest = buildRequest(start, end, { ...options, preference: 'balanced' }, { time, leaves });
  const direct = await requestRoute(server, shortest, projection.toLocal, limits).catch(() => null);
  return { route, direct: direct?.error ? null : direct };
}

async function calculate({ start, end, options, time, leaves }) {
  network ??= loadNetwork(city.network, base).then((loaded) => ({
    ...loaded,
    adjacency: buildAdjacency(loaded),
    componentCache: new Map(),
    noShade: new Float32Array(loaded.edges.length),
  }));
  const graph = await network.catch((error) => {
    network = undefined;
    throw error;
  });

  const [a, b] = [start, end].map(projection.toLocal);
  const balanced = options.preference === 'balanced';
  const shades = balanced ? graph.noShade : await shadesAlong(graph, a, b, time, leaves);
  const componentsFor = (resolved) => {
    const { avoidSteps, avoidEscalators, avoidPoorSurface, avoidWheelchairNo, maxSlope } = resolved;
    const key = [avoidSteps, avoidEscalators, avoidPoorSurface, avoidWheelchairNo, maxSlope]
      .map((value) => Number(value ?? 0))
      .join();
    if (!graph.componentCache.has(key)) graph.componentCache.set(key, buildComponents(graph, resolved));
    return graph.componentCache.get(key);
  };
  const { route, options: used } = findBestRoute(
    graph,
    graph.adjacency,
    shades,
    a,
    b,
    options,
    componentsFor,
  );
  if (route.error) return { route };
  // Direct routes do not load buildings and trees, so their shade is unknown, not zero.
  if (balanced) return { route: { ...route, shade: null }, direct: route };
  const direct = findRoute(graph, graph.adjacency, shades, a, b, { ...used, preference: 'balanced' });
  return { route, direct: direct.error ? null : direct };
}

async function shadesAlong({ edges }, a, b, time, leaves) {
  const { grid } = city;
  const keys = tilesAlong(city, a, b);
  const signature = `${keys}|${time}`;
  if (shadeCache.signature === signature) return shadeCache.shades;

  const loaded = await Promise.all(keys.map(obstacleTile));
  const centre = projection.toLngLat([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  const sun = sunPosition(new Date(time), centre[1], centre[0]);
  const obstacles = {
    buildings: loaded.flatMap((tile) => tile.buildings),
    crowns: new Map(keys.map((key, i) => [key, loaded[i].crowns])),
  };

  const corridor = new Set(keys);
  const shades = new Float32Array(edges.length);
  const indices = [];
  edges.forEach(({ c }, index) => {
    const x = Math.floor((c[0][0] + c[1][0]) / 2 / grid);
    const y = Math.floor((c[0][1] + c[1][1]) / 2 / grid);
    if (corridor.has(`${x}_${y}`)) indices.push(index);
  });
  shadedShares(
    indices.map((index) => edges[index]),
    shadeModel(obstacles, sun, leaves),
    sun.altitude <= 0,
  ).forEach((share, i) => (shades[indices[i]] = share));
  shadeCache = { signature, shades };
  return shades;
}

async function obstacleTile(key) {
  if (!obstacleTiles.has(key)) {
    const [response, crowns] = await Promise.all([
      fetch(new URL(`tiles/obstacles/${key}.json?v=${city.revision}`, base)),
      unpack(`canopy/${key}.tile`),
    ]);
    if (!response.ok) throw new Error(`Obstacles ${key}: ${response.status}`);
    obstacleTiles.set(key, { ...(await response.json()), crowns });
    if (obstacleTiles.size > MAX_TILES) obstacleTiles.delete(obstacleTiles.keys().next().value);
  }
  return obstacleTiles.get(key);
}
