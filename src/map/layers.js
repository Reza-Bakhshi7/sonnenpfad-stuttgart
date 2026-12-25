// All sources and layers of the app, from bottom to top.
import { state } from '../state.js';
import { feature, featureCollection } from '../lib/geo.js';
import { PLACE_KINDS } from '../explore/places.js';
import { addBasemaps } from './basemap.js';
import { addSymbols } from './symbols.js';

const byZoom = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const ROUND = { 'line-cap': 'round', 'line-join': 'round' };
const ROUTE_WIDTH = byZoom(11, 5, 14.5, 11, 17, 14, 20, 19);

// Pixels per metre of crown radius for the drawn tree at zoom 15 and 20.
const CROWN_SIZE = [
  'interpolate',
  ['exponential', 2],
  ['zoom'],
  15,
  ['*', ['get', 'r'], 0.0106],
  20,
  ['*', ['get', 'r'], 0.338],
];

const PLACE_ICON = [
  'case',
  ['==', ['get', 'k'], 1],
  ['concat', 'crossing-', ['to-string', ['get', 'q']]],
  ['concat', 'place-', ['to-string', ['get', 'k']]],
];

const hidden = { visibility: 'none' };

export function addLayers(map) {
  const data = (id, initial = featureCollection()) => map.addSource(id, { type: 'geojson', data: initial });
  const layer = (definition) => map.addLayer(definition);

  data('network');
  layer({
    id: 'network-line',
    type: 'line',
    source: 'network',
    layout: { ...ROUND, ...hidden },
    paint: { 'line-color': '#9aa6ad', 'line-width': byZoom(10, 0.7, 12.5, 1.2, 14.5, 2, 17, 3.2, 19, 4.5) },
  });
  addBasemaps(map, 'network-line');

  const { bounds } = state.city;
  map.addSource('shade', {
    type: 'canvas',
    canvas: document.createElement('canvas'),
    animate: false,
    coordinates: [
      [bounds[0], bounds[3]],
      [bounds[2], bounds[3]],
      [bounds[2], bounds[1]],
      [bounds[0], bounds[1]],
    ],
  });
  layer({
    id: 'shade',
    type: 'raster',
    source: 'shade',
    layout: { ...hidden },
    paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 },
  });

  data('stairs');
  layer({
    id: 'stairs-casing',
    type: 'line',
    source: 'stairs',
    minzoom: 14.5,
    layout: { 'line-join': 'round', ...hidden },
    paint: { 'line-color': '#111', 'line-width': byZoom(14.5, 8, 17, 11, 19, 13) },
  });
  layer({
    id: 'stairs-treads',
    type: 'line',
    source: 'stairs',
    minzoom: 14.5,
    layout: { 'line-join': 'round', ...hidden },
    paint: {
      'line-color': '#fff',
      'line-width': byZoom(14.5, 5, 17, 7, 19, 8),
      'line-dasharray': [0.55, 0.38],
    },
  });
  data('uphill');
  layer({
    id: 'uphill-arrows',
    type: 'symbol',
    source: 'uphill',
    minzoom: 14.5,
    layout: {
      ...hidden,
      'symbol-placement': 'line-center',
      'symbol-sort-key': ['-', ['get', 'slope']],
      'icon-image': 'uphill-arrow',
      'icon-size': byZoom(14.5, 0.82, 17, 1.04, 19, 1.18),
      'icon-rotation-alignment': 'map',
      'icon-pitch-alignment': 'map',
      'icon-keep-upright': false,
      'icon-padding': 5,
    },
  });

  data('crowns');
  layer({
    id: 'crowns',
    type: 'symbol',
    source: 'crowns',
    minzoom: 15,
    layout: {
      'icon-image': 'tree-crown',
      'icon-size': CROWN_SIZE,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'icon-rotation-alignment': 'map',
      'icon-pitch-alignment': 'map',
    },
    paint: { 'icon-opacity': 0.85 },
  });

  data('route');
  data('access');
  layer({
    id: 'route-casing',
    type: 'line',
    source: 'route',
    layout: ROUND,
    paint: { 'line-color': '#fff', 'line-width': byZoom(11, 9, 14.5, 17, 17, 21, 20, 27) },
  });
  layer({
    id: 'route-line',
    type: 'line',
    source: 'route',
    layout: ROUND,
    paint: { 'line-color': '#1a73e8', 'line-width': ROUTE_WIDTH },
  });
  layer({
    id: 'route-warning',
    type: 'line',
    source: 'route',
    filter: ['has', 'warning'],
    layout: ROUND,
    paint: { 'line-color': '#f28c28', 'line-width': ROUTE_WIDTH },
  });

  addSurroundings(map);
  layer({
    id: 'access-line',
    type: 'line',
    source: 'access',
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': '#143959', 'line-width': 3, 'line-dasharray': [0.2, 1.8] },
  });

  data('selected');
  const isLine = ['!=', ['geometry-type'], 'Point'];
  for (const [id, color, width] of [
    ['selected-casing', '#fff', 10],
    ['selected-line', '#1a73e8', 5],
  ])
    layer({
      id,
      type: 'line',
      source: 'selected',
      filter: isLine,
      layout: ROUND,
      paint: { 'line-color': color, 'line-width': width },
    });
  layer({
    id: 'selected-point',
    type: 'circle',
    source: 'selected',
    filter: ['!', isLine],
    paint: {
      'circle-radius': 21,
      'circle-color': '#1a73e8',
      'circle-opacity': 0.18,
      'circle-stroke-width': 3,
      'circle-stroke-color': '#1a73e8',
      'circle-pitch-alignment': 'map',
    },
  });

  addSymbols(map, PLACE_KINDS);
  data('places');
  // Far out symbols may not cover each other, close up every place is shown.
  layer({
    id: 'places-overview',
    type: 'symbol',
    source: 'places',
    maxzoom: 14.5,
    layout: { 'icon-image': PLACE_ICON, 'icon-size': byZoom(10, 0.2, 14.5, 0.5), 'icon-padding': 1 },
  });
  layer({
    id: 'places',
    type: 'symbol',
    source: 'places',
    minzoom: 14.5,
    layout: {
      'icon-image': PLACE_ICON,
      'icon-size': byZoom(14.5, 0.62, 17, 0.8, 19, 0.92),
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  });
}

// Stuttgart in full colour, the rest of Baden-Württemberg pale, everything beyond almost white.
function addSurroundings(map) {
  const world = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];
  const holes = (geometry) => geometry.coordinates.map(([outer]) => outer.toReversed());
  const city = state.cityBoundary;
  const land = state.stateBoundary;
  const masks = [];
  if (land) {
    const parts = land.geometry.coordinates;
    const mainland = parts.reduce((a, b) => (b[0].length > a[0].length ? b : a));
    masks.push(feature('Polygon', [world, ...holes(land.geometry)], { opacity: 0.92 }));
    for (const part of parts)
      masks.push(
        feature('Polygon', part === mainland ? [...part, ...holes(city.geometry)] : part, { opacity: 0.7 }),
      );
  } else masks.push(feature('Polygon', [world, ...holes(city.geometry)], { opacity: 0.7 }));

  map.addSource('surroundings', { type: 'geojson', data: featureCollection(masks) });
  map.addLayer({
    id: 'surroundings',
    type: 'fill',
    source: 'surroundings',
    paint: { 'fill-color': '#f1f4f5', 'fill-opacity': ['get', 'opacity'], 'fill-antialias': false },
  });
  if (land) {
    map.addSource('state', { type: 'geojson', data: land });
    map.addLayer({
      id: 'state-line',
      type: 'line',
      source: 'state',
      paint: { 'line-color': '#46545d', 'line-width': byZoom(6, 1.2, 12, 2.2), 'line-dasharray': [4, 2] },
    });
  }
  map.addSource('city', { type: 'geojson', data: city });
  map.addLayer({
    id: 'city-line',
    type: 'line',
    source: 'city',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': '#f4c542', 'line-width': byZoom(11.5, 2, 16, 4) },
  });
}
