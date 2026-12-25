export class HttpError extends Error {
  constructor(status, code = '', headers = {}) {
    super(code || `HTTP ${status}`);
    Object.assign(this, { status, code, headers });
  }
}

export const json = (body, { status = 200, headers } = {}) =>
  Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });

export const empty = (status = 204) => new Response(null, { status });

// Reads a JSON body, but never more than `limit` bytes of it.
export async function readJson(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) throw new HttpError(413, 'too-large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(await new Blob(chunks).text());
  } catch {
    throw new HttpError(400, 'bad-json');
  }
}

// Browsers name the calling page in every POST. Together with SameSite=Strict on the
// session cookie this keeps other websites from acting in the name of a visitor.
export function requireSameOrigin(request) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) throw new HttpError(403, 'other-origin');
}
