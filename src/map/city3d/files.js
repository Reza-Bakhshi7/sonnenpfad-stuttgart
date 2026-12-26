// Files in public/city3d; the numbers are packed with raw deflate.
export async function fetchFile(path) {
  const response = await fetch(`/city3d/${path}`);
  if (response.status === 404) return null; // nothing stands in this tile
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}

export async function unpack(path) {
  const file = await fetchFile(path);
  if (!file) return null;
  const stream = file.body.pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
