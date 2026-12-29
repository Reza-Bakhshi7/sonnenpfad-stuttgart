// Draws the shadow picture for the visible part of the map.
import { drawShadows } from '../engine/shade-raster.js';
import { sunPosition } from '../engine/sun.js';
import { unpack } from '../map/city3d/files.js';

let obstacles = { buildings: [], crowns: new Map() };
let canvas;

self.onmessage = async ({ data }) => {
  if (data.obstacles) {
    const { buildings, keys } = data.obstacles;
    const crowns = await Promise.all(keys.map((key) => unpack(`canopy/${key}.tile`).catch(() => null)));
    obstacles = { buildings, crowns: new Map(keys.map((key, i) => [key, crowns[i]])) };
  }
  const { width, height } = data.view;
  if (canvas?.width !== width || canvas?.height !== height) canvas = new OffscreenCanvas(width, height);
  const sun = sunPosition(new Date(data.time), data.centre[1], data.centre[0]);
  drawShadows(canvas.getContext('2d'), obstacles, sun, data.leaves, data.view);
  const picture = canvas.transferToImageBitmap();
  self.postMessage({ id: data.id, picture, corners: data.corners }, [picture]);
};
