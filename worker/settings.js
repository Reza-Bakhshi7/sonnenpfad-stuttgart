// Settings from the admin page. Every Worker instance keeps them for 30 seconds.
const DEFAULTS = {
  maintenance: false, // visitors see the maintenance page
  browserRouting: false, // routes are calculated without the routing server
  retentionDays: 760, // how long the daily counts are kept
};
const CACHE_TIME = 30_000;

const VALID = {
  maintenance: (value) => typeof value === 'boolean',
  browserRouting: (value) => typeof value === 'boolean',
  retentionDays: (value) => Number.isInteger(value) && value >= 30 && value <= 760,
};

let cached = null;

export const forgetSettings = () => (cached = null);

export async function readSettings(env) {
  if (!env.DB) return DEFAULTS;
  if (cached && Date.now() - cached.at < CACHE_TIME) return cached.settings;
  let settings = DEFAULTS;
  try {
    const { results } = await env.DB.prepare(
      "SELECT key, value FROM settings WHERE key IN ('maintenance', 'browserRouting', 'retentionDays')",
    ).all();
    const stored = results.map(({ key, value }) => [key, JSON.parse(value)]);
    settings = { ...DEFAULTS, ...Object.fromEntries(stored) };
  } catch (error) {
    console.error('Settings:', error); // The site has to work without the database.
  }
  cached = { at: Date.now(), settings };
  return settings;
}

// Unknown and invalid values are ignored. Returns what was stored.
export async function saveSettings(env, wanted) {
  const changes = Object.entries(wanted ?? {}).filter(([key, value]) => VALID[key]?.(value));
  if (changes.length)
    await env.DB.batch(
      changes.map(([key, value]) =>
        env.DB.prepare(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
        ).bind(key, JSON.stringify(value)),
      ),
    );
  forgetSettings();
  return Object.fromEntries(changes);
}
