import { $, h, icon } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { bearingBetween } from '../lib/geo.js';
import { state } from '../state.js';
import { formatMetres, t } from '../i18n/index.js';
import { measureLine, pointAt } from './line.js';

const LOOK = 15; // metres before and after a corner that define its angle
const SAME_CORNER = 12;

const ICONS = {
  start: 'flag',
  straight: 'arrow-up',
  left: 'corner-up-left',
  right: 'corner-up-right',
  slightLeft: 'arrow-up-left',
  slightRight: 'arrow-up-right',
  sharpLeft: 'arrow-back-up',
  sharpRight: 'arrow-forward-up',
  uTurn: 'u-turn-left',
  arrive: 'map-pin',
};

export const turnIcon = (turn) => ICONS[turn];

function classifyTurn(angle) {
  const size = Math.abs(angle);
  const side = angle > 0 ? 'Right' : 'Left';
  if (size < 35) return null;
  if (size < 60) return `slight${side}`;
  if (size < 135) return side.toLowerCase();
  return size < 165 ? `sharp${side}` : 'uTurn';
}

// One entry per real change of direction; the bends of a winding path do not count.
export function findTurns(coords) {
  const line = measureLine(coords);
  if (line.length < 1) return [];
  const turns = [];
  for (let i = 1; i < coords.length - 1; i++) {
    const at = line.distances[i];
    if (at < LOOK / 2 || line.length - at < LOOK / 2) continue;
    const before = bearingBetween(pointAt(line, at - LOOK), coords[i]);
    const after = bearingBetween(coords[i], pointAt(line, at + LOOK));
    const angle = ((after - before + 540) % 360) - 180;
    const turn = classifyTurn(angle);
    if (!turn) continue;
    const last = turns.at(-1);
    if (last && at - last.at < SAME_CORNER) {
      if (Math.abs(angle) > Math.abs(last.angle)) Object.assign(last, { at, angle, turn });
    } else turns.push({ at, angle, turn });
  }
  turns.push({ at: line.length, angle: 0, turn: 'arrive' });
  return turns;
}

export function setUpDirections() {
  const render = () => {
    const { route } = state;
    $('directions').hidden = !route;
    if (!route) return;
    const turns = findTurns(route.coords);
    $('directions-title').textContent = t('directions.title', { count: turns.length });
    const row = (turn, detail) =>
      h('li', {}, icon(ICONS[turn]), h('span', {}, t(`directions.${turn}`)), h('small', {}, detail));
    $('directions-list').replaceChildren(
      row('start', ''),
      ...turns.map(({ turn, at }, i) =>
        row(turn, t('directions.after', { distance: formatMetres(at - (turns[i - 1]?.at ?? 0)) })),
      ),
    );
  };
  on('route', render);
  on('language', render);
}
