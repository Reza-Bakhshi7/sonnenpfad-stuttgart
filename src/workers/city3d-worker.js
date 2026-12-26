// Unpacks the files of the 3D city.
import { decodeBuildings, decodeOverview, decodeTrees } from '../map/city3d/decode.js';
import { fetchFile, unpack } from '../map/city3d/files.js';

// Each task returns null if there is no such file.
const tasks = {
  buildings: async (key) => read(await unpack(`buildings/${key}.tile`), decodeBuildings),
  overview: async () => decodeOverview(await unpack('overview.tile')),
  trees: async (key) => read(await unpack(`trees/${key}.tile`), (file) => treeAttributes(decodeTrees(file))),
  roofs: async (name) =>
    read(await fetchFile(`roofs/${name}.avif`), async (file) =>
      createImageBitmap(await file.blob(), {
        imageOrientation: 'flipY',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      }),
    ),
};

const read = (file, decode) => (file ? decode(file) : null);

// In random order, so that the first half of a tile is a thinner wood and not half a wood.
function treeAttributes(trees) {
  const order = Uint32Array.from({ length: trees.count }, (_, i) => i);
  let seed = trees.count + 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const place = new Float32Array(trees.count * 4);
  const look = new Uint8Array(trees.count * 4);
  const colour = new Uint8Array(trees.count * 3);
  let [low, high] = [Infinity, -Infinity];
  order.forEach((from, i) => {
    const tree = trees.at(from);
    place.set([tree.x, tree.y, tree.ground - 0.2, tree.height], i * 4);
    look.set([tree.radius * 10, tree.conifer ? 255 : 0, random() * 255, 0], i * 4);
    colour.set(tree.colour, i * 3);
    low = Math.min(low, tree.ground);
    high = Math.max(high, tree.ground + tree.height);
  });
  return { count: trees.count, place, look, colour, low, high };
}

self.onmessage = async ({ data: { id, task, argument } }) => {
  try {
    const result = await tasks[task](argument);
    const transfer =
      result instanceof ImageBitmap
        ? [result]
        : Object.values(result ?? {})
            .filter(ArrayBuffer.isView)
            .map((array) => array.buffer);
    self.postMessage({ id, result }, transfer);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
