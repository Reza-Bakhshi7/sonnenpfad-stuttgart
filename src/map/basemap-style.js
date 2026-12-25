// The vector map drawn from OpenFreeMap tiles: a light, quiet style so that routes,
// themes and shadows stand out.
export const SOURCE = 'openmaptiles';
const NAME = ['coalesce', ['get', 'name'], ''];
const FONT = ['Noto Sans Regular'];

const byZoom = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const classIn = (...classes) => ['in', ['get', 'class'], ['literal', classes]];

const area = (id, layer, color, opacity = 1) => ({
  id,
  type: 'fill',
  source: SOURCE,
  'source-layer': layer,
  paint: { 'fill-color': color, 'fill-opacity': opacity },
});

const road = (id, classes, color, width, extra = {}) => ({
  id,
  type: 'line',
  source: SOURCE,
  'source-layer': 'transportation',
  filter: classIn(...classes),
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': width, ...extra },
});

const label = (id, layer, size, color, extra) => ({
  id,
  type: 'symbol',
  source: SOURCE,
  'source-layer': layer,
  ...extra,
  layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': size, ...extra.layout },
  paint: { 'text-color': color, 'text-halo-color': '#fff', 'text-halo-width': 1.4 },
});

const LOCAL_ROADS = ['primary', 'secondary', 'tertiary', 'minor', 'service'];
const MOTORWAYS = ['motorway', 'trunk'];

export const vectorLayers = [
  area(
    'landcover',
    'landcover',
    ['match', ['get', 'class'], 'wood', '#dce7cf', 'grass', '#e5eddc', 'farmland', '#ecebd7', '#eeeae1'],
    0.8,
  ),
  area(
    'landuse',
    'landuse',
    ['match', ['get', 'class'], 'cemetery', '#e0e8d9', 'industrial', '#eae7df', '#f1eee7'],
    0.7,
  ),
  area('parks', 'park', '#dce9d1', 0.75),
  area('water', 'water', '#b8dbe2'),
  {
    id: 'waterway',
    type: 'line',
    source: SOURCE,
    'source-layer': 'waterway',
    paint: { 'line-color': '#b8dbe2', 'line-width': byZoom(12, 0.7, 17, 3) },
  },
  { ...area('building-footprint', 'building', '#e7d6b6'), minzoom: 13 },
  road('roads-casing', [...MOTORWAYS, ...LOCAL_ROADS], '#e2ddd1', byZoom(12, 1.8, 15, 6, 18, 20)),
  road('roads', LOCAL_ROADS, '#fff', byZoom(12, 0.8, 15, 4.5, 18, 17)),
  road('major-roads', MOTORWAYS, '#f0dba3', byZoom(12, 1.6, 15, 5, 18, 18)),
  { ...road('paths', ['path', 'track'], '#d7c9a7', byZoom(13, 0.5, 16, 1.2, 18, 2.5)), minzoom: 13 },
  road('rail', ['rail'], '#c7cbd0', byZoom(12, 0.6, 18, 2), { 'line-dasharray': [3, 3] }),
  label('road-labels', 'transportation_name', byZoom(14, 10, 18, 12), '#68706c', {
    minzoom: 14,
    layout: { 'symbol-placement': 'line', 'text-max-angle': 35, 'text-padding': 4 },
  }),
  label('place-labels', 'place', byZoom(11, 13, 15, 16), '#56655e', {
    filter: classIn('city', 'town', 'village', 'suburb', 'neighbourhood'),
    layout: { 'text-max-width': 9 },
  }),
];

// The style of the map before any background is added, see basemap.js.
export const baseStyle = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f5f3ed' } }],
};
