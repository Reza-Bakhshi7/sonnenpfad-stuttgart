// The admin page: numbers from /api/admin/summary, state of the routing server and settings.
import './admin.css';
import { $ } from '../lib/dom.js';
import { get, logOut } from './api.js';
import { showServer } from './server.js';
import { setUpSettings, showSecurity, showSettings } from './settings.js';
import { loadCityNames, showUsage } from './usage.js';

const REFRESH = 60_000;
const IDLE = 30 * 60_000; // The Worker ends the session after the same time.

const NO_CITY = { districts: new Map(), attributes: new Map(), outlines: [] };
const city = loadCityNames().catch((error) => {
  console.warn(error);
  return NO_CITY;
});

const shown = new Map();

// Leaves a part of the page alone if its data is the same as last time.
function update(name, data, show) {
  const text = JSON.stringify(data);
  if (shown.get(name) === text) return;
  shown.set(name, text);
  show(data);
}

function report(error) {
  console.error(error);
  $('problem').textContent =
    'Es konnten nicht alle Daten geladen werden. In einer Minute folgt der nächste Versuch.';
  $('problem').hidden = false;
}

async function load() {
  $('usage').setAttribute('aria-busy', 'true');
  const days = document.querySelector('[name=days]:checked').value;
  const results = await Promise.allSettled([
    Promise.all([get(`summary?days=${days}`), city]).then(([{ settings, security, ...usage }, names]) => {
      update('usage', usage, () => showUsage(usage, names));
      update('settings', settings, showSettings);
      update('security', security, showSecurity);
    }),
    get('server').then((server) => update('server', server, showServer)),
  ]);
  $('usage').removeAttribute('aria-busy');
  const failure = results.find(({ status }) => status === 'rejected');
  if (failure) report(failure.reason);
  else $('problem').hidden = true;
}

let idleTimer = 0;
function stayLoggedIn() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(logOut, IDLE);
}

$('logout').onclick = logOut;
$('period').onchange = load;
setUpSettings({ onChange: load, onError: report });
for (const type of ['pointerdown', 'keydown', 'scroll'])
  addEventListener(type, stayLoggedIn, { passive: true });
stayLoggedIn();
load();
setInterval(() => document.hidden || load(), REFRESH);
