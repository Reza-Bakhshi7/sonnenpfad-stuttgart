import { LOW_SUN } from '../config.js';
import { crownShade } from './shadows.js';

const SHADOW = '#24364f';
const CROWN_PIXEL = 2; // metres, as fine as the data of the crowns

// Paints the shadows of buildings and trees. view: { west, south, east, north } in local metres
export function drawShadows(context, { buildings, crowns }, sun, leaves, view) {
  const { width, height } = context.canvas;
  context.clearRect(0, 0, width, height);
  if (sun.altitude <= LOW_SUN) return;
  const azimuth = (sun.azimuth * Math.PI) / 180;
  const altitude = (sun.altitude * Math.PI) / 180;
  const east = -Math.sin(azimuth) / Math.tan(altitude);
  const north = -Math.cos(azimuth) / Math.tan(altitude);
  const scaleX = width / (view.east - view.west);
  const scaleY = height / (view.north - view.south);
  const project = (x, y) => [(x - view.west) * scaleX, (view.north - y) * scaleY];
  context.fillStyle = SHADOW;

  const polygon = (points) => {
    points.forEach((point, i) => (i ? context.lineTo(...point) : context.moveTo(...point)));
    context.closePath();
  };

  for (const { r: rings, h } of buildings) {
    const dx = east * h;
    const dy = north * h;
    context.beginPath();
    for (const ring of rings) polygon(ring.map(([x, y]) => project(x + dx, y + dy)));
    context.fill('evenodd');
    for (const ring of rings)
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        context.beginPath();
        polygon([project(ax, ay), project(bx, by), project(bx + dx, by + dy), project(ax + dx, ay + dy)]);
        context.fill();
      }
  }

  const step = Math.max(CROWN_PIXEL, 1 / scaleX);
  const crownPicture = drawCrowns(crownShade(crowns, sun, leaves), view, step);
  context.drawImage(
    crownPicture,
    0,
    0,
    crownPicture.width * step * scaleX,
    crownPicture.height * step * scaleY,
  );

  // The picture shows shade on the ground, not on the roofs.
  context.globalCompositeOperation = 'destination-out';
  for (const { r: rings } of buildings) {
    context.beginPath();
    for (const ring of rings) polygon(ring.map(([x, y]) => project(x, y)));
    context.fill('evenodd');
  }
  context.globalCompositeOperation = 'source-over';
}

// One test per pixel of a small picture, which drawShadows enlarges.
function drawCrowns(behindCrown, { west, south, east, north }, step) {
  const picture = new OffscreenCanvas(Math.ceil((east - west) / step), Math.ceil((north - south) / step));
  const context = picture.getContext('2d');
  context.fillStyle = SHADOW;
  context.fillRect(0, 0, 1, 1);
  const [colour] = new Uint32Array(context.getImageData(0, 0, 1, 1).data.buffer);
  const image = context.createImageData(picture.width, picture.height);
  const pixels = new Uint32Array(image.data.buffer);
  for (let row = 0, i = 0; row < picture.height; row++)
    for (let column = 0; column < picture.width; column++, i++)
      if (behindCrown([west + (column + 0.5) * step, north - (row + 0.5) * step])) pixels[i] = colour;
  context.putImageData(image, 0, 0);
  return picture;
}

// Clouds soften the shadows on the map: 0.22 under a closed cover, 0.38 in full sun.
export function shadowOpacity(altitude, directSun = 1) {
  if (!Number.isFinite(altitude) || altitude <= LOW_SUN) return 0;
  return 0.22 + 0.16 * Math.max(0, Math.min(1, directSun));
}
