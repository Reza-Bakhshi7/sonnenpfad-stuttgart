// Scene of the 3D city: metres from the origin of the city data, x east, y north, z up.
import { Matrix4, Vector3 } from 'three';

const EARTH = 40075016.68557849; // circumference in metres
const TILE = 1000;

function mercator([lon, lat]) {
  const sin = Math.sin((lat * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)];
}

const earthAt = (lat) => EARTH * Math.cos((lat * Math.PI) / 180); // around the pole, in metres
const unitAt = (lat) => 1 / earthAt(lat); // one metre in map units

export function createFrame(origin, toLngLat) {
  const [x0, y0] = mercator(origin);
  const unit = unitAt(origin[1]);

  // Local metres are plain degrees times a factor. The map stretches them towards the north,
  // which adds up to 9 m at the city limits.
  const toScene = (local) => {
    const [x, y] = mercator(toLngLat(local));
    return [(x - x0) / unit, (y0 - y) / unit];
  };

  return {
    toScene,
    earthAt,
    tileMatrix(x, y) {
      const [west, south] = toScene([x, y]);
      const [east, north] = toScene([x + TILE, y + TILE]);
      return new Matrix4()
        .makeTranslation(west, south, 0)
        .scale(new Vector3((east - west) / TILE, (north - south) / TILE, 1));
    },
    // The map scales all heights for the latitude of its centre.
    toMercator: (latitude) =>
      new Matrix4().makeTranslation(x0, y0, 0).scale(new Vector3(unit, -unit, unitAt(latitude))),
  };
}
