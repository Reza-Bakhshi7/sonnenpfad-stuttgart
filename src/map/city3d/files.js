// Files in public/city3d; the numbers are packed with raw deflate.
export async function fetchFile(path) {
  const response = await fetch(`/city3d/${path}`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response;
}

export async function unpack(path) {
  const stream = (await fetchFile(path)).body.pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
