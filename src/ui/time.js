// The chosen moment: date, time of day and the position of the sun.
import { LOW_SUN } from '../config.js';
import { sunPosition } from '../engine/sun.js';
import { $ } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { berlinTime, berlinToDate, formatClock } from '../lib/time.js';
import { state } from '../state.js';
import { formatNumber, t } from '../i18n/index.js';

const STUTTGART = [48.777, 9.18];
const DIRECTIONS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

export function setTime(date, minutes) {
  state.date = date;
  state.minutes = minutes;
  state.sun = sunPosition(berlinToDate(date, minutes), ...STUTTGART);
  $('date').value = date;
  $('time').value = minutes;
  show();
  emit('time');
}

export function setNow() {
  const { date, minutes } = berlinTime();
  if (date !== state.date || minutes !== state.minutes) setTime(date, minutes);
}

function show() {
  const { altitude, azimuth } = state.sun;
  const clock = formatClock(state.minutes);
  $('clock').textContent = clock;
  $('time').setAttribute('aria-valuetext', clock);
  $('time').style.setProperty('--share', state.minutes / 1439);
  const direction = t(`sun.directions.${DIRECTIONS[Math.round(azimuth / 45) % 8]}`);
  $('sun-text').textContent =
    altitude <= 0
      ? t('sun.night')
      : altitude <= LOW_SUN
        ? t('sun.low')
        : t('sun.position', { altitude: formatNumber(altitude), direction });
  $('sun-dial').classList.toggle('below-horizon', altitude <= 0);
  $('sun-dial').style.setProperty('--azimuth', `${azimuth}deg`);
}

// The dial turns with the map, so that the sun symbol points to where the sun really is.
export const turnSunDial = (bearing) => $('sun-dial').style.setProperty('--bearing', `${bearing}deg`);

export function setUpTime({ date, minutes }) {
  const now = berlinTime();
  setTime(date ?? now.date, minutes ?? now.minutes);
  $('time').oninput = () => setTime(state.date, Number($('time').value));
  $('date').onchange = () => {
    if ($('date').value && $('date').checkValidity()) setTime($('date').value, state.minutes);
    else $('date').value = state.date;
  };
  $('now').onclick = setNow;
  on('language', show);
}
