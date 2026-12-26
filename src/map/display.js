// Loads what the current view needs from the city data: paths with the chosen theme, places,
// tree crowns next to a route and the city in 3D.
import { state } from '../state.js';
import { cityFile, toLngLat, toLocal } from '../data/city.js';
import { NO_VALUE, THEMES } from '../explore/themes.js';
import { isPhone } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { feature, featureCollection } from '../lib/geo.js';
import { analysis, analysisActive, isAnalysisPlace } from '../explore/filters.js';
import { locate, measureLine } from '../route/line.js';
import { isSwitchingView, map } from './map.js';
import { neededLayers, tilesInView } from './tiles.js';

const BESIDE_ROUTE = 50; // metres

let shown = '';
let request = 0;
let city3d;
let houses = null; // colours of the city report

// Places and tree crowns also accompany a route on phones and during navigation.
export const aroundRoute = () =>
  state.mode === 'route' && Boolean(state.route) && (isPhone() || state.navigating);

export function setUpDisplay() {
  map.on('moveend', refresh);
  for (const event of ['mode', 'view', 'route', 'theme', 'places', 'navigation', 'analysis', 'report'])
    on(event, refresh);
  for (const event of ['time', 'forecast', 'report', 'mode']) on(event, updateLight);
  on('houses', (colors = null) => {
    houses = colors;
    city3d?.setHouseColors(houses);
  });
  on('route', updateRoute);
  refresh();
}

function refresh() {
  styleNetwork();
  loadView().catch((error) => {
    shown = '';
    reportError(error);
  });
}

const reportError = (error) => console.warn('Map data:', error);

const pathsShown = () =>
  state.mode === 'explore' && !analysisActive() && !state.report && state.theme !== 'none';

// The analysis draws its own network and the report colours the districts, so the ordinary one steps back while it is active.
function styleNetwork() {
  const visible = pathsShown();
  const slope = visible && state.theme === 'slope';
  const show = (id, on) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  show('network-line', visible);
  for (const id of ['stairs-casing', 'stairs-treads', 'uphill-arrows']) show(id, slope);
  // Bridges and tunnels have no reliable terrain height, hence no gradient colour.
  map.setPaintProperty('network-line', 'line-color', [
    'case',
    ['>', ['get', 'st'], 0],
    '#aeb8bd',
    THEMES[state.theme]?.colors ?? NO_VALUE,
  ]);
}

async function loadView() {
  if (isSwitchingView()) return;
  const zoom = map.getZoom();
  const phone = isPhone();
  const exploring = state.mode === 'explore' && !state.report;
  if (state.view3d || city3d) showCity3d(zoom, toLocal(map.getCenter().toArray())).catch(reportError);
  const needed = neededLayers({
    exploring,
    pathsShown: pathsShown(),
    view3d: state.view3d,
    zoom,
    anyPlaces: state.placeKinds.size > 0 || (analysisActive() && analysis.placeKinds.size > 0),
    phone,
    aroundRoute: aroundRoute(),
  });
  const overview = !phone && zoom < 13;
  const limit = exploring ? 600 : 9;
  const pathLimit = overview ? 600 : 18; // paths are large, places are not
  const bounds = map.getBounds();
  const centre = toLocal(map.getCenter().toArray());
  const keys = Object.values(needed).some(Boolean)
    ? tilesInView(
        state.city,
        toLocal(bounds.getSouthWest().toArray()),
        toLocal(bounds.getNorthEast().toArray()),
        centre,
        { limit, bearing: map.getBearing() },
      )
    : [];

  const signature = JSON.stringify([
    needed,
    state.theme,
    [...state.placeKinds].sort(),
    analysisActive() && [[...analysis.placeKinds].sort(), [...analysis.districts].sort()],
    exploring,
    aroundRoute() && state.route.coords,
    keys.toSorted(),
  ]);
  if (signature === shown) return;
  shown = signature;
  const id = ++request;

  const { theme } = state;
  const tiles = await Promise.all(
    keys.map(async (key, i) => {
      const withPaths = needed.paths && i < pathLimit;
      const { places, trees } = state.city.tiles[key];
      const [paths, values, placeList, treeList] = await Promise.all([
        withPaths && cityFile(`tiles/paths/${key}.json`),
        withPaths && cityFile(`tiles/themes/${theme}/${key}.json`),
        needed.places && places && cityFile(`tiles/places/${key}.json`),
        needed.crowns && trees && cityFile(`tiles/trees/${key}.json`),
      ]);
      return { key, paths, values, places: placeList || [], trees: treeList || [] };
    }),
  );
  if (id !== request) return;

  const setData = (source, features) => map.getSource(source).setData(featureCollection(features));
  const route = aroundRoute() && measureLine(state.route.coords);
  const besideRoute = (point) => route && locate(route, point).distance < BESIDE_ROUTE;
  const paths = tiles.filter((tile) => tile.paths).map((tile) => pathFeatures(tile, theme));
  setData(
    'network',
    paths.flatMap(({ lines }) => lines),
  );
  setData(
    'stairs',
    paths.flatMap(({ stairs }) => stairs),
  );
  setData(
    'uphill',
    paths.flatMap(({ uphill }) => uphill),
  );
  setData(
    'places',
    tiles.flatMap(({ key, places }) =>
      places
        .filter(({ k, p, d }) =>
          exploring ? state.placeKinds.has(k) || isAnalysisPlace(k, d) : besideRoute(p),
        )
        .map(({ p, ...properties }) => feature('Point', toLngLat(p), { ...properties, tile: key })),
    ),
  );
  setData(
    'crowns',
    tiles.flatMap(({ trees }) =>
      trees.filter(({ p }) => besideRoute(p)).map(({ p, r }) => feature('Point', toLngLat(p), { r: r || 4 })),
    ),
  );
}

function pathFeatures({ key: tile, paths, values }, theme) {
  const { key } = THEMES[theme];
  const result = { lines: [], stairs: [], uphill: [] };
  paths.lines.forEach((line, i) => {
    const [structure, steps, direction] = paths.flags[i];
    const coordinates = line.map(toLngLat);
    const value = values[i];
    const properties = { st: structure, edge: paths.edgeIds[i], tile };
    if (value !== null) properties[key] = value;
    result.lines.push(feature('LineString', coordinates, properties));
    if (steps) result.stairs.push(feature('LineString', coordinates));
    if (theme !== 'slope' || structure || !direction || !(value >= 0.1)) return;
    const arrow = arrowLine(direction < 0 ? line.toReversed() : line);
    if (arrow) result.uphill.push(feature('LineString', arrow.map(toLngLat), { slope: value }));
  });
  return result;
}

// Short straight piece in the middle of the longest segment, long enough for one arrow.
export function arrowLine(line) {
  let [start, end, length] = [null, null, 0];
  for (let i = 1; i < line.length; i++) {
    const distance = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (distance > length) [start, end, length] = [line[i - 1], line[i], distance];
  }
  if (length < 24) return null;
  const half = Math.min(24, length * 0.36) / length;
  const at = (t) => [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
  return [at(0.5 - half), at(0.5 + half)];
}

async function showCity3d(zoom, centre) {
  if (!city3d) {
    const { CityLayer } = await import('./city3d/layer.js');
    if (!city3d) {
      const { origin, tiles } = state.city;
      city3d = new CityLayer({ origin, toLngLat, tiles: Object.keys(tiles) });
      map.addLayer(city3d, 'surroundings');
      updateLight();
      updateRoute();
      city3d.setHouseColors(houses);
    }
  }
  city3d.setVisible(state.view3d);
  if (state.view3d) city3d.setView(centre, zoom, map.queryTerrainElevation(map.getCenter()) ?? 300);
}

// The colours of the city report need daylight at any hour.
const REPORT_SUN = { altitude: 50, azimuth: 215 };

function updateLight() {
  if (state.report && state.mode === 'explore') {
    city3d?.setTime(REPORT_SUN, 1, 6);
    return;
  }
  city3d?.setTime(state.sun, state.forecast?.directSun, Number(state.date.slice(5, 7)));
}

function updateRoute() {
  city3d?.setRoute(state.route?.coords ?? []);
}
