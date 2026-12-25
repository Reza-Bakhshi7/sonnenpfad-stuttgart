// Decodes the binary network files in public/city/routing. Little-endian, one record per
// edge; pipeline/server/export_server_network.py writes them and documents the fields.
export function decodeNetwork(definition, nodeBuffer, edgeBuffer, snapIndex) {
  const nodeView = new DataView(nodeBuffer);
  const nodes = Array.from({ length: definition.nodeCount }, (_, i) => [
    nodeView.getFloat32(i * 8, true),
    nodeView.getFloat32(i * 8 + 4, true),
  ]);

  const view = new DataView(edgeBuffer);
  const size = definition.edgeStride;
  const edges = Array.from({ length: definition.edgeCount }, (_, i) => {
    const at = i * size;
    const a = view.getUint32(at, true);
    const b = view.getUint32(at + 4, true);
    const signedSlope = view.getFloat32(at + 16, true);
    const z0 = view.getFloat32(at + 20, true);
    const z1 = view.getFloat32(at + 24, true);
    const flags = view.getUint8(at + 29);
    const aids = view.getUint16(at + 32, true);
    return {
      a,
      b,
      c: [nodes[a], nodes[b]],
      l: view.getFloat32(at + 8, true),
      s: view.getFloat32(at + 12, true),
      sf: Number.isNaN(signedSlope) ? null : signedSlope,
      z0,
      z1,
      dz: z1 - z0,
      dir: view.getInt8(at + 28),
      steps: Boolean(flags & 1),
      covered: Boolean(flags & 2),
      tactile: Boolean(aids & 1),
      handrail: Boolean(aids & 2),
      escalator: Boolean(aids & 8),
      surface: view.getUint8(at + 34),
      way: view.getUint8(at + 35),
      bench: view.getUint16(at + 38, true),
      shelter: view.getUint16(at + 40, true),
      crossing: view.getUint8(at + 42),
      wheelchair: view.getUint8(at + 43),
    };
  });
  return { nodes, edges, snapIndex, snapGrid: definition.snapGrid };
}

const list = (files) => [].concat(files);

async function fetchFile(file, base, signal) {
  const response = await fetch(new URL(file, base), { signal });
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response;
}

async function fetchBinary(files, base) {
  const parts = await Promise.all(list(files).map(async (file) => (await fetchFile(file, base)).blob()));
  return new Blob(parts).arrayBuffer();
}

export async function loadNetwork(definition, base) {
  const [nodes, edges, ...snapIndex] = await Promise.all([
    fetchBinary(definition.nodes, base),
    fetchBinary(definition.edges, base),
    ...list(definition.snapIndex).map(async (file) => (await fetchFile(file, base)).json()),
  ]);
  return decodeNetwork(definition, nodes, edges, Object.assign({}, ...snapIndex));
}

// Keys of the 1 km tiles along the straight line from a to b, with a margin for detours.
export function tilesAlong({ grid, tiles }, a, b, margin = 2) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (grid * 0.65)));
  const keys = new Set();
  for (let step = 0; step <= steps; step++) {
    const x = Math.floor((a[0] + ((b[0] - a[0]) * step) / steps) / grid);
    const y = Math.floor((a[1] + ((b[1] - a[1]) * step) / steps) / grid);
    for (let i = x - margin; i <= x + margin; i++)
      for (let j = y - margin; j <= y + margin; j++) if (tiles[`${i}_${j}`]) keys.add(`${i}_${j}`);
  }
  return [...keys];
}
