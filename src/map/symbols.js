// Pictures for symbol layers: places, the tree crown and the uphill arrow.
import { placeSymbol } from '../explore/place-symbols.js';
import { CROSSING_QUALITY } from '../explore/places.js';
import crownUrl from '../assets/tree-crown.svg?url';

const SIZE = 64;
const RETINA = { pixelRatio: 2 };

function canvasContext(width, height = width) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  return canvas.getContext('2d', { willReadFrequently: true });
}

async function loadImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// The atlas symbol, coloured, on a round background.
function badge(symbol, background, glyphColor) {
  const glyph = canvasContext(SIZE);
  const ratio = symbol.naturalWidth / symbol.naturalHeight || 1;
  const width = 38 * Math.min(1, ratio);
  const height = 38 / Math.max(1, ratio);
  glyph.drawImage(symbol, (SIZE - width) / 2, (SIZE - height) / 2, width, height);
  glyph.globalCompositeOperation = 'source-in';
  glyph.fillStyle = glyphColor;
  glyph.fillRect(0, 0, SIZE, SIZE);

  const context = canvasContext(SIZE);
  context.beginPath();
  context.arc(SIZE / 2, SIZE / 2, 28, 0, 2 * Math.PI);
  context.fillStyle = background;
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = '#111';
  context.stroke();
  context.drawImage(glyph.canvas, 0, 0);
  return context.getImageData(0, 0, SIZE, SIZE);
}

function uphillArrow() {
  const context = canvasContext(64, 24);
  context.lineJoin = context.lineCap = 'round';
  const arrow = new Path2D('M4 12H52M42 4l10 8-10 8');
  for (const [color, width] of [
    ['#111', 6],
    ['#fff', 3],
  ]) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke(arrow);
  }
  return context.getImageData(0, 0, 64, 24);
}

export async function addSymbols(map, kinds) {
  map.addImage('uphill-arrow', uphillArrow(), RETINA);
  const crown = canvasContext(128);
  crown.drawImage(await loadImage(crownUrl), 0, 0, 128, 128);
  map.addImage('tree-crown', crown.getImageData(0, 0, 128, 128), RETINA);
  await Promise.all(
    kinds.map(async ({ kind, name, symbol, color, glyph }) => {
      const image = await loadImage(placeSymbol(symbol));
      map.addImage(`place-${kind}`, badge(image, color, glyph), RETINA);
      if (name === 'crossing')
        CROSSING_QUALITY.forEach((quality, i) =>
          map.addImage(`crossing-${i}`, badge(image, quality.color, glyph), RETINA),
        );
    }),
  );
}
