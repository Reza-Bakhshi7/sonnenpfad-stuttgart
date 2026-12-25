import { $, h } from '../lib/dom.js';
import { formatCount, lineChart, percent } from './charts.js';

const SERVICES = {
  'sonnenpfad-profile-v2': 'Routenberechnung',
  nginx: 'Webserver',
  postgresql: 'Datenbank',
  'sonnenpfad-backup.timer': 'Zeitplan der Sicherung',
};
const BACKUP_TOO_OLD = 30; // hours

const dateTime = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const hour = new Intl.DateTimeFormat('de-DE', { weekday: 'long', hour: '2-digit' });
const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

const state = (level, text) => h('span', { class: `state ${level}` }, text);

export function showServer({ configured, at, metrics, outdated }) {
  const parts = ['server-figures', 'server-meters', 'server-services', 'server-history'];
  for (const id of parts) $(id).closest('article, dl').hidden = !metrics;
  if (!metrics) {
    const text = configured ? 'Noch keine Meldung vom Server' : 'Nicht verbunden: OPS_TOKEN fehlt';
    $('server-state').replaceChildren(state('warning', text));
    return;
  }
  const reported = `Stand ${dateTime.format(at)}`;
  const stopped = Object.entries(metrics.services ?? {}).filter(([, value]) => value !== 'active');
  $('server-state').replaceChildren(
    outdated
      ? state('bad', 'Meldet sich nicht mehr')
      : stopped.length
        ? state('bad', `${stopped.length === 1 ? 'Ein Dienst läuft' : 'Dienste laufen'} nicht`)
        : state('good', 'Läuft'),
    h('small', {}, reported),
  );
  showFigures(metrics);
  showMeters(metrics);
  showServices(metrics);
  showHistory(metrics.history ?? []);
}

function showFigures({ api, db, uptime_s: uptime, net }) {
  const milliseconds = (value) => (value === null ? 'keine' : `${formatCount(value)} ms`);
  const figures = [
    ['Anfragen', formatCount(api.requests_1h), `davon ${formatCount(api.routes_1h)} Routen, letzte Stunde`],
    ['Antwortzeit', milliseconds(api.p50_ms), `95 % unter ${milliseconds(api.p95_ms)}`],
    [
      'Fehler',
      formatCount(api.errors_1h),
      `überlastet ${formatCount(api.busy_1h)}, Serverfehler ${formatCount(api.status_5xx_1h)}`,
    ],
    ['Läuft seit', `${formatCount(uptime / 86_400)} Tagen`, 'ohne Neustart'],
    ['Datenbank', `${formatCount(db.size_mb)} MB`, `${formatCount(db.connections)} Verbindungen`],
    ['Netzwerk', `${formatCount(net.tx_kbs)} kB/s`, `gesendet, ${formatCount(net.rx_kbs)} kB/s empfangen`],
  ];
  $('server-figures').replaceChildren(
    ...figures.map(([label, value, note]) =>
      h('div', {}, h('dt', {}, label), h('dd', {}, h('strong', {}, value), h('small', {}, note))),
    ),
  );
}

function showMeters({ cpu_pct: cpu, load, mem, disk }) {
  const gigabytes = (value) => value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
  const meter = (label, value, note) => {
    const level = value > 90 ? 'bad' : value > 75 ? 'warning' : 'good';
    return h(
      'div',
      { class: 'meter' },
      h('span', {}, label),
      h('b', {}, percent(value / 100)),
      h('i', { class: level, vars: { '--share': Math.min(1, value / 100) } }),
      h('small', {}, note),
    );
  };
  $('server-meters').replaceChildren(
    meter('CPU', cpu, `Last ${load.map(gigabytes).join(' / ')} (1, 5 und 15 Minuten)`),
    meter(
      'Arbeitsspeicher',
      mem.pct,
      `${gigabytes(mem.used_mb / 1024)} von ${gigabytes(mem.total_mb / 1024)} GB`,
    ),
    meter('Festplatte', disk.pct, `${gigabytes(disk.used_gb)} von ${gigabytes(disk.total_gb)} GB`),
  );
}

function showServices({ services = {}, backup }) {
  const hours = backup?.last_time ? (Date.now() - Date.parse(backup.last_time)) / 3_600_000 : Infinity;
  const backupState =
    hours === Infinity
      ? state('warning', 'keine Angabe')
      : backup.last_result !== 'success'
        ? state('bad', 'fehlgeschlagen')
        : state(hours > BACKUP_TOO_OLD ? 'warning' : 'good', `vor ${formatCount(hours)} Stunden`);
  $('server-services').replaceChildren(
    ...Object.entries(services).map(([name, value]) =>
      h(
        'li',
        {},
        SERVICES[name] ?? name,
        value === 'active' ? state('good', 'läuft') : state('bad', `läuft nicht (${value})`),
      ),
    ),
    h('li', {}, 'Letzte Sicherung', backupState),
  );
}

// One value per hour of the last seven days
function showHistory(history) {
  $('server-history').hidden = history.length < 3;
  if (history.length < 3) return;
  const days = history.map(({ t }) => weekday.format(Date.parse(t)));
  const labels = days.map((day, i) => (i && day !== days[i - 1] ? day : ''));
  const titles = history.map(({ t }) => hour.format(Date.parse(t)));
  const chart = (id, name, key, unit) =>
    lineChart($(id), {
      label: `${name} in den letzten sieben Tagen`,
      labels,
      titles,
      series: [{ name, color: 'var(--series-1)', values: history.map((entry) => entry[key] ?? 0) }],
      height: 170,
      unit,
    });
  chart('cpu-chart', 'CPU', 'cpu', ' %');
  chart('memory-chart', 'Arbeitsspeicher', 'mem', ' %');
  chart('requests-chart', 'Anfragen', 'req');
}
