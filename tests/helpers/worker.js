import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from '../../worker/crypto.js';
import worker from '../../worker/index.js';
import { forgetSettings } from '../../worker/settings.js';

export const ORIGIN = 'https://sonnenpfad-stuttgart.de';
export const PASSWORD = 'correct horse battery';
export const TOTP_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // from RFC 6238

// SQLite in memory with the part of the D1 interface the Worker uses.
export function createDatabase() {
  const db = new DatabaseSync(':memory:');
  const folder = new URL('../../migrations/', import.meta.url);
  for (const file of fs.readdirSync(folder).sort()) db.exec(fs.readFileSync(new URL(file, folder), 'utf8'));

  const statement = (sql, values = []) => ({
    bind: (...bound) => statement(sql, bound),
    all: async () => ({ results: db.prepare(sql).all(...values) }),
    first: async (column) => {
      const row = db.prepare(sql).get(...values);
      if (!row) return null;
      return column ? row[column] : row;
    },
    run: async () => {
      const { changes, lastInsertRowid } = db.prepare(sql).run(...values);
      return { meta: { changes, last_row_id: lastInsertRowid } };
    },
  });
  return {
    prepare: (sql) => statement(sql),
    batch: (statements) => Promise.all(statements.map((item) => item.all())),
    query: (sql, ...values) => db.prepare(sql).all(...values),
  };
}

const FILES = { '/city-config.json': '{"serverRouting":true}', '/maintenance': 'Wartung' };

export async function createWorker(env = {}) {
  forgetSettings();
  const pending = [];
  const context = { waitUntil: (promise) => pending.push(promise) };
  const ASSETS = {
    fetch: async (input) => {
      const { pathname } = new URL(input.url ?? input);
      return new Response(FILES[pathname] ?? `file ${pathname}`);
    },
  };
  const bindings = {
    ASSETS,
    DB: createDatabase(),
    ADMIN_PASSWORD_HASH: await hashPassword(PASSWORD, 10),
    ADMIN_TOTP_SECRET: TOTP_SECRET,
    ADMIN_SESSION_KEY: 'session-key',
    OPS_TOKEN: 'a'.repeat(32),
    ...env,
  };

  // send('POST /api/event', { body, headers })
  const send = (line, { body, headers } = {}) => {
    const [method, path] = line.split(' ');
    const request = new Request(ORIGIN + path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        'CF-Connecting-IP': '203.0.113.7',
        ...(method === 'POST' && { Origin: ORIGIN }),
        ...headers,
      },
    });
    return worker.fetch(request, bindings, context);
  };
  return { send, env: bindings, settled: () => Promise.all(pending), scheduled: worker.scheduled };
}
