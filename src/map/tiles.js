// Which 1 km tiles of the city data are needed for the current view.
export const PATHS_FROM_PHONE = 14.45;
export const OVERVIEW_ZOOM = 10;
export const ROUTE_EXTRAS_ZOOM = 15;

// On a phone the paths of the whole city (14 MB) are too much, so they wait for a closer zoom.
// `aroundRoute`: places and tree crowns next to the route, on phones and while navigating.
export function neededLayers({ exploring, pathsShown, view3d, zoom, anyPlaces, phone, aroundRoute }) {
  return {
    paths: pathsShown && zoom >= (phone ? PATHS_FROM_PHONE : OVERVIEW_ZOOM),
    places: (exploring && anyPlaces && zoom >= OVERVIEW_ZOOM) || (aroundRoute && zoom >= ROUTE_EXTRAS_ZOOM),
    crowns: aroundRoute && !view3d && zoom >= ROUTE_EXTRAS_ZOOM,
  };
}

// Tiles in view plus one row around, nearest first; tiles ahead of a rotated map count as nearer.
export function tilesInView({ grid, tiles }, southWest, northEast, centre, { limit, bearing = 0 }) {
  const cell = (value) => Math.floor(value / grid);
  const [cx, cy] = centre.map(cell);
  const angle = (bearing * Math.PI) / 180;
  const found = [];
  for (let x = cell(southWest[0]) - 1; x <= cell(northEast[0]) + 1; x++)
    for (let y = cell(southWest[1]) - 1; y <= cell(northEast[1]) + 1; y++) {
      if (!tiles[`${x}_${y}`]) continue;
      const ahead = (x - cx) * Math.sin(angle) + (y - cy) * Math.cos(angle);
      found.push({
        key: `${x}_${y}`,
        distance: Math.hypot(x - cx, y - cy) - Math.max(0, ahead) * 0.3,
      });
    }
  return found
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit)
    .map(({ key }) => key);
}
