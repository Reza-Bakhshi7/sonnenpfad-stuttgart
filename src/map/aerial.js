// Aerial images of the state survey office (LGL). Some zoom levels answer with an all-white
// picture instead of an error. Those are replaced by the matching quarter of the next lower
// zoom level, so the map shows a coarser photo instead of a white hole.
const TILE = 256;
const MAX_STEPS_DOWN = 6;
const BLANK_SIZE = 4096; // bytes; an all-white JPEG is tiny
const MAX_CACHED = 128;
const cache = new Map();

export function parentTile(url) {
  const parent = new URL(url);
  const get = (name) => parent.searchParams.get(name);
  const level = Number(get('TILEMATRIX')?.split(':')[1]);
  if (!level) return null;
  const column = Number(get('TILECOL'));
  const row = Number(get('TILEROW'));
  parent.searchParams.set('TILEMATRIX', `GoogleMapsCompatible:${level - 1}`);
  parent.searchParams.set('TILECOL', Math.floor(column / 2));
  parent.searchParams.set('TILEROW', Math.floor(row / 2));
  return { url: parent.href, right: column % 2, bottom: row % 2 };
}

async function isBlank(blob) {
  if (blob.size > BLANK_SIZE) return false;
  const image = await createImageBitmap(blob);
  const context = new OffscreenCanvas(16, 16).getContext('2d');
  context.drawImage(image, 0, 0, 16, 16);
  return context.getImageData(0, 0, 16, 16).data.every((channel) => channel >= 250);
}

async function quarter(blob, { right, bottom }) {
  const image = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(TILE, TILE);
  const half = TILE / 2;
  canvas.getContext('2d').drawImage(image, right * half, bottom * half, half, half, 0, 0, TILE, TILE);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}

function aerialTile(url, stepsDown = 0) {
  if (!cache.has(url)) {
    const tile = loadTile(url, stepsDown);
    tile.catch(() => cache.delete(url));
    cache.set(url, tile);
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value);
  }
  return cache.get(url);
}

async function loadTile(url, stepsDown) {
  const response = await fetch(url);
  if (response.ok && response.headers.get('content-type')?.startsWith('image/')) {
    const blob = await response.blob();
    if (blob.size && !(await isBlank(blob))) return blob;
  }
  const parent = stepsDown < MAX_STEPS_DOWN && parentTile(url);
  if (!parent) throw new Error(`Aerial image: ${response.status}`);
  return quarter(await aerialTile(parent.url, stepsDown + 1), parent);
}

// For maplibregl.addProtocol: aerial://… is https://… with the repair above.
export const aerialProtocol =
  () =>
  async ({ url }) => ({ data: await (await aerialTile(url.replace(/^aerial:/, 'https:'))).arrayBuffer() });
