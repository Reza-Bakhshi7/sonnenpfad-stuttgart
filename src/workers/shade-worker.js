// Draws the shadow picture for the visible part of the map.
import { drawShadows } from '../engine/shade-raster.js';
import { sunPosition } from '../engine/sun.js';
import { decodeTrees } from '../map/city3d/decode.js';
import { unpack } from '../map/city3d/files.js';

let obstacles = { buildings: [], trees: [] };
let canvas;

// The trees of the 3D view in the format of the route model
async function measuredTrees(key) {
  const [west, south] = key.split('_').map((part) => Number(part) * 1000);
  const trees = decodeTrees(await unpack(`trees/${key}.tile`));
  return Array.from({ length: trees.count }, (_, i) => {
    const { x, y, height, radius, conifer } = trees.at(i);
    return { p: [west + x, south + y], r: radius, h: height, evergreen: conifer };
  });
}

self.onmessage = async ({ data }) => {
  if (data.obstacles) {
    const { buildings, trees, measuredTrees: keys } = data.obstacles;
    const measured = await Promise.all(keys.map((key) => measuredTrees(key).catch(() => [])));
    obstacles = { buildings, trees: trees.concat(...measured) };
  }
  const { width, height, west, south, east, north } = data.view;
  if (canvas?.width !== width || canvas?.height !== height) canvas = new OffscreenCanvas(width, height);
  const sun = sunPosition(new Date(data.time), data.centre[1], data.centre[0]);
  drawShadows(canvas.getContext('2d'), obstacles, sun, data.leaves, (x, y) => [
    ((x - west) / (east - west)) * width,
    ((north - y) / (north - south)) * height,
  ]);
  const picture = canvas.transferToImageBitmap();
  self.postMessage({ id: data.id, picture, corners: data.corners }, [picture]);
};
