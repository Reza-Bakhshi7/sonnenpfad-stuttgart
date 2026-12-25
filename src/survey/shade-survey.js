// ?validierung=1: records on site whether a spot is sunny or shaded, to check the model
// (pipeline/shade_validation.js). The modelled value is not shown, so that it does not
// influence the observation. Everything stays on the device until it is exported.
import { h, icon, saveFile, storage } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { t } from '../i18n/index.js';
import './shade-survey.css';

const KEY = 'sonnenpfad.shadeObservations';
const MAX_ERROR = 25; // metres
const OBSERVATIONS = { sun: 'sun', half: 'cloud-sun', shade: 'shade' };

function read() {
  try {
    return JSON.parse(storage.get(KEY)) ?? [];
  } catch {
    return [];
  }
}

const write = (list) => storage.set(KEY, JSON.stringify(list));

export function setUpSurvey() {
  const box = h('section', { class: 'survey' });
  document.body.append(box);
  let message = '';

  const say = (text) => {
    message = text;
    render();
  };

  const record = (observation) => {
    say(t('survey.locating'));
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude, accuracy } }) => {
        const error = Math.round(accuracy);
        if (error > MAX_ERROR) {
          say(t('survey.inaccurate', { metres: error }));
          return;
        }
        write([
          ...read(),
          {
            time: new Date().toISOString(),
            lat: Number(latitude.toFixed(6)),
            lon: Number(longitude.toFixed(6)),
            accuracy_m: error,
            observation,
          },
        ]);
        say(t('survey.saved', { metres: error }));
      },
      () => say(t('waypoint.noLocation')),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  };

  const undo = () => {
    write(read().slice(0, -1));
    say('');
  };

  const exportCsv = () => {
    const rows = read().map(({ time, lat, lon, accuracy_m, observation }) =>
      [time, lat, lon, accuracy_m, observation, ''].join(','),
    );
    if (!rows.length) return;
    const text = ['time,lat,lon,accuracy_m,observation,note', ...rows].join('\n');
    saveFile(
      new Blob([text], { type: 'text/csv' }),
      `schatten-beobachtungen-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  const render = () =>
    box.replaceChildren(
      h('h2', {}, `${t('survey.title')} · ${t('survey.count', { count: read().length })}`),
      h(
        'div',
        {},
        Object.entries(OBSERVATIONS).map(([name, symbol]) =>
          h('button', { type: 'button', onclick: () => record(name) }, icon(symbol), t(`survey.${name}`)),
        ),
      ),
      h('p', { role: 'status' }, message),
      h('button', { type: 'button', class: 'text-button', onclick: undo }, t('survey.undo')),
      h('button', { type: 'button', class: 'text-button', onclick: exportCsv }, t('survey.export')),
    );
  on('language', render);
  render();
}
