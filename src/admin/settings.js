import { $ } from '../lib/dom.js';
import { post } from './api.js';
import { fillTable } from './charts.js';
import { nameOf } from './labels.js';

const SWITCHES = {
  maintenance: {
    title: 'Wartungsmodus einschalten?',
    text: 'Ab sofort sieht niemand mehr die App, bis du ihn wieder ausschaltest.',
    banner: 'Der Wartungsmodus ist an. Besucher sehen die App nicht.',
  },
  browserRouting: {
    title: 'Routen im Browser berechnen?',
    text: 'Die App fragt den Routing-Server nicht mehr. Die Berechnung dauert auf langsamen Geräten länger.',
    banner: 'Alle Routen werden im Browser berechnet, der Routing-Server wird nicht gefragt.',
  },
};
const NAMES = {
  maintenance: 'Wartungsmodus',
  browserRouting: 'Routen im Browser',
  retentionDays: 'Aufbewahrung',
};
const EVENTS_SHOWN = 12;

const buttons = () => document.querySelectorAll('[data-setting]');
const dateTime = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export function setUpSettings({ onChange, onError }) {
  const save = async (change) => {
    try {
      showSettings(await post('settings', change));
      onChange();
    } catch (error) {
      onError(error);
    }
  };
  for (const button of buttons())
    button.onclick = async () => {
      const name = button.dataset.setting;
      const switchOn = button.getAttribute('aria-checked') !== 'true';
      if (switchOn && !(await confirm(SWITCHES[name]))) return;
      await save({ [name]: switchOn });
    };
  $('retention').onsubmit = (event) => {
    event.preventDefault();
    save({ retentionDays: $('retention-days').valueAsNumber });
  };
}

function confirm({ title, text }) {
  $('confirm-title').textContent = title;
  $('confirm-text').textContent = text;
  $('confirm-yes').textContent = 'Einschalten';
  const dialog = $('confirm');
  dialog.returnValue = 'no';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}

export function showSettings(settings) {
  for (const button of buttons())
    button.setAttribute('aria-checked', String(settings[button.dataset.setting]));
  $('retention-days').value = settings.retentionDays;
  const active = Object.keys(SWITCHES).filter((name) => settings[name]);
  $('switches').textContent = active.map((name) => SWITCHES[name].banner).join(' ');
  $('switches').hidden = !active.length;
}

export const showSecurity = (events) =>
  fillTable(
    $('security-table'),
    ['Zeit', 'Ereignis', 'Einzelheiten'],
    events
      .slice(0, EVENTS_SHOWN)
      .map(({ ts, kind, detail }) => [dateTime.format(ts), nameOf('security', kind), describe(kind, detail)]),
  );

// Logins carry a hash of the address: the same one means the same connection on that day.
function describe(kind, detail) {
  if (kind.startsWith('login')) return `Verbindung ${(detail ?? '').slice(0, 6)}`;
  if (kind !== 'settings-changed') return detail ?? '';
  try {
    return Object.entries(JSON.parse(detail))
      .map(([name, value]) => `${NAMES[name] ?? name}: ${{ true: 'an', false: 'aus' }[value] ?? value}`)
      .join(', ');
  } catch {
    return detail;
  }
}
