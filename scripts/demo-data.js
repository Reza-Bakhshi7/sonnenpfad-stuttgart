// Fills the local database with invented numbers, to work on the admin page without
// touching the real one:  npm run demo-data
// Creates .dev.vars with a password for localhost if there is none, and prints the code for
// the login. Nothing here reaches Cloudflare.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { hashPassword, randomBytes, toBase32, toHex, totpCode, totpStep } from '../worker/crypto.js';
import { addDays, berlinDay } from '../worker/time.js';

const PASSWORD = 'nur-auf-localhost';
const VARS = new URL('../.dev.vars', import.meta.url);
const DAYS = 400;

if (!fs.existsSync(VARS)) {
  const vars = {
    ADMIN_PASSWORD_HASH: await hashPassword(PASSWORD),
    ADMIN_TOTP_SECRET: toBase32(randomBytes(20)),
    ADMIN_SESSION_KEY: toHex(randomBytes(32)),
    OPS_TOKEN: toHex(randomBytes(16)),
  };
  const lines = Object.entries(vars).map(([name, value]) => `${name}='${value}'\n`);
  fs.writeFileSync(VARS, lines.join(''));
}

// The same numbers in every run
let seed = 1;
const random = () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647);

const SHARES = {
  route: {
    'standard|balanced': 22,
    'standard|shade': 31,
    'standard|sun': 9,
    'wheelchair|balanced': 8,
    'wheelchair|shade': 5,
    'walkingAid|balanced': 6,
    'walkingAid|shade': 7,
    'stroller|balanced': 5,
    'stroller|shade': 6,
    'vision|balanced': 1,
  },
  route_fail: { outside: 4, profileBlocked: 6, disconnected: 1 },
  route_area: { 1: 40, 4: 28, 3: 22, 5: 17, 2: 12, 6: 15, 13: 7, 9: 5, 20: 4, 21: 3 },
  mode: { explore: 18, route: 9 },
  layer: {
    slope: 12,
    shadeSummer: 21,
    noise: 9,
    surface: 5,
    utciSummer: 11,
    poi1: 6,
    poi5: 9,
    poi9: 12,
    poi2: 4,
  },
  filter: { slope: 8, shadeSummer: 7, stairs: 5, noise: 3, lit: 2 },
  district: { 1: 9, 4: 6, 6: 5, 2: 3 },
  view: {
    '0_0': 30,
    '-1_0': 22,
    '0_-1': 18,
    '1_1': 12,
    '-2_-1': 9,
    '3_3': 8,
    '4_2': 6,
    '-1_2': 5,
    '2_-3': 4,
    '-4_-4': 2,
    '6_5': 2,
  },
  view3d: { on: 14 },
  shade: { on: 19 },
  export: { csv: 2, geojson: 1 },
  nav: { start: 10, arrive: 4, reroute: 3 },
  pv: { route: 80, explore: 12 },
  device: { mobile: 58, desktop: 34 },
  browser: { Chrome: 44, Safari: 27, Firefox: 12, Edge: 9 },
  os: { Android: 33, iOS: 25, Windows: 24, macOS: 7, Linux: 3 },
  lang: { de: 78, en: 14 },
  weekday: { 0: 11, 1: 12, 2: 13, 3: 12, 4: 14, 5: 17, 6: 13 },
  hour: {
    7: 3,
    8: 6,
    9: 7,
    10: 8,
    11: 9,
    12: 11,
    13: 10,
    14: 10,
    15: 9,
    16: 8,
    17: 7,
    18: 6,
    19: 4,
    20: 3,
    21: 2,
  },
};

const today = berlinDay();
const now = Date.now();
const rows = [];
for (let ago = 0; ago < DAYS; ago++) {
  const day = addDays(today, -ago);
  const summer = 1 - Math.cos((2 * Math.PI * (Number(day.slice(5, 7)) - 1)) / 12);
  const size = (0.4 + 0.5 * summer) * (1.4 - ago / DAYS) * (0.7 + 0.6 * random());
  const count = (value) => Math.round(value * size * (0.7 + 0.6 * random()));
  for (const [metric, values] of Object.entries(SHARES))
    for (const [dim, share] of Object.entries(values)) rows.push([day, metric, dim, count(share * 0.4)]);
  if (ago)
    rows.push(
      [day, 'visitors', '', count(24)],
      [day, 'sessions', '', count(30)],
      [day, 'duration_s', '', count(6200)],
    );
}

const quote = (value) => (typeof value === 'number' ? value : `'${String(value).replaceAll("'", "''")}'`);
const insert = (table, values) => {
  const statements = [];
  for (let i = 0; i < values.length; i += 200) {
    const lines = values.slice(i, i + 200).map((row) => `(${row.map(quote).join()})`);
    statements.push(`INSERT INTO ${table} VALUES ${lines.join()};`);
  }
  return statements.join('\n');
};

const history = Array.from({ length: 168 }, (_, i) => {
  const time = now - (167 - i) * 3_600_000;
  const daytime = Math.max(0, Math.sin(((new Date(time).getHours() - 6) / 16) * Math.PI));
  const noise = random();
  return {
    t: new Date(time).toISOString(),
    cpu: Math.round(3 + 14 * daytime + 6 * noise),
    mem: Math.round(41 + 3 * daytime + noise),
    req: Math.round(60 * daytime * (0.6 + noise)),
  };
});
const metrics = {
  host: 'demo',
  uptime_s: 41 * 86_400,
  load: [0.12, 0.09, 0.05],
  cpu_pct: 9,
  mem: { total_mb: 23_976, used_mb: 10_120, pct: 42.2 },
  disk: { total_gb: 47.4, used_gb: 18.3, pct: 38.6 },
  net: { rx_kbs: 4.1, tx_kbs: 11.8 },
  services: {
    'sonnenpfad-profile-v2': 'active',
    nginx: 'active',
    postgresql: 'active',
    'sonnenpfad-backup.timer': 'active',
  },
  db: { size_mb: 812, connections: 3 },
  api: {
    requests_1h: 64,
    routes_1h: 41,
    p50_ms: 210,
    p95_ms: 640,
    errors_1h: 2,
    busy_1h: 1,
    status_5xx_1h: 0,
  },
  backup: { last_result: 'success', last_time: new Date(now - 9 * 3_600_000).toISOString() },
  history,
};

const visitors = Array.from({ length: 14 }, (_, i) => {
  const last = now - i * 1_500_000;
  return [today, `demo${i}`, last - 200_000, last, 1, 200_000, 12];
});
const sql = `
DELETE FROM counts; DELETE FROM visitors; DELETE FROM settings; DELETE FROM security;
${insert(
  'counts',
  rows.filter(([, , , n]) => n > 0),
)}
${insert('visitors', visitors)}
${insert('settings', [['opsReport', JSON.stringify({ at: now, metrics })]])}
${insert('security', [
  [now - 90_000_000, 'login-ok', '5d1c02aa77e0b913'],
  [now - 180_000_000, 'settings-changed', '{"browserRouting":false}'],
  [now - 180_600_000, 'settings-changed', '{"browserRouting":true}'],
  [now - 181_000_000, 'login-ok', '91be44c07a2f6d08'],
  [now - 181_030_000, 'login-failed', '91be44c07a2f6d08'],
])}`;

const file = new URL('../.wrangler/demo-data.sql', import.meta.url);
fs.mkdirSync(new URL('.', file), { recursive: true });
fs.writeFileSync(file, sql);
const wrangler = (command) => {
  const { status, stderr } = spawnSync(`npx wrangler d1 ${command} --local`, {
    input: 'y\n',
    encoding: 'utf8',
    shell: true,
  });
  if (status !== 0) throw new Error(stderr);
};
wrangler('migrations apply sonnenpfad-platform');
wrangler('execute sonnenpfad-platform --file .wrangler/demo-data.sql');

const secret = fs.readFileSync(VARS, 'utf8').match(/ADMIN_TOTP_SECRET='(\w+)'/)?.[1];
console.log(`Passwort: ${PASSWORD}`);
if (secret) console.log(`Code:     ${await totpCode(secret, totpStep(Date.now()))}`);
