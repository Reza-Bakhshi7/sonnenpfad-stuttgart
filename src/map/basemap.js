import * as maplibregl from 'maplibre-gl';
import { aerialProtocol } from './aerial.js';
import { SOURCE, vectorLayers } from './basemap-style.js';

const VECTOR_MAP = {
  type: 'vector',
  url: 'https://tiles.openfreemap.org/planet/latest',
  attribution:
    '<a href="https://openfreemap.org/">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a>',
};
const LGL_AERIAL =
  'aerial://owsproxy.lgl-bw.de/owsproxy/ows/WMTS_LGL-BW_ATKIS_DOP_20_C' +
  '?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=DOP_20_C&STYLE=default&FORMAT=image/jpeg' +
  '&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX=GoogleMapsCompatible:{z}&TILEROW={y}&TILECOL={x}';

// "vector" is the style in basemap-style.js.
const RASTER_MAPS = {
  osm: { tiles: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxzoom: 19, attribution: '' },
  topo: {
    tiles: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    maxzoom: 17,
    attribution:
      '<a href="https://opentopomap.org">OpenTopoMap</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC-BY-SA</a>), SRTM',
  },
  aerial: {
    tiles: LGL_AERIAL,
    maxzoom: 20,
    bounds: [7.49, 47.46, 10.67, 49.81],
    attribution: '<a href="https://www.lgl-bw.de">LGL-BW</a> (2026), dl-de/by-2-0',
  },
};

export function addBasemaps(map, before) {
  maplibregl.addProtocol('aerial', aerialProtocol());
  for (const [name, { tiles, ...source }] of Object.entries(RASTER_MAPS)) {
    map.addSource(`basemap-${name}`, { type: 'raster', tiles: [tiles], tileSize: 256, ...source });
    map.addLayer(
      {
        id: `basemap-${name}`,
        type: 'raster',
        source: `basemap-${name}`,
        layout: { visibility: 'none' },
        paint: { 'raster-fade-duration': 200 },
      },
      before,
    );
  }
}

// Only the chosen map stays visible: MapLibre neither loads nor credits hidden ones.
// `exploring`: paths or districts are coloured. Then the printed maps turn pale, so that the coloured paths stand out.
export function showBasemap(map, selected, { view3d, exploring }) {
  const show = (id, visible) => map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
  for (const name of Object.keys(RASTER_MAPS)) {
    const pale = exploring && name !== 'aerial';
    map.setPaintProperty(`basemap-${name}`, 'raster-saturation', pale ? -0.8 : 0);
    map.setPaintProperty(`basemap-${name}`, 'raster-opacity', pale ? 0.55 : 1);
    show(`basemap-${name}`, name === selected);
  }
  // Added when it is needed, because MapLibre loads the description of a source at once.
  if (selected === 'vector' && !map.getSource(SOURCE)) {
    map.addSource(SOURCE, VECTOR_MAP);
    for (const layer of vectorLayers) map.addLayer(layer, 'basemap-osm');
  }
  if (map.getSource(SOURCE))
    for (const { id } of vectorLayers)
      show(id, selected === 'vector' && !(view3d && id === 'building-footprint'));
}
