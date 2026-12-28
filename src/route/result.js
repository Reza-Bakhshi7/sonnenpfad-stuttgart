import { LOW_SUN } from '../config.js';
import { cityFile } from '../data/city.js';
import { $, h, isPhone } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { projectOnSegment } from '../lib/geo.js';
import { state } from '../state.js';
import { formatDuration, formatKilometres, formatNumber, formatPercent, t } from '../i18n/index.js';
import { BARRIER, RAISED_KERB } from '../explore/places.js';

const NEAR_ROUTE = 12; // metres
const FAR_FROM_PATH = 30;

let nearby = new Set(); // kinds of obstacles next to the route

export function setUpResult() {
  on('route', () => {
    nearby = new Set();
    show();
    findObstacles().catch((error) => console.warn('Places along the route:', error));
  });
  on('language', show);
}

const hasShade = (route) => route?.shade != null && state.sun.altitude > LOW_SUN;

function show() {
  const { route, directRoute } = state;
  $('result').hidden = !route;
  $('calculate').hidden = Boolean(route);
  if (!route) return;

  $('result-time').textContent = formatDuration(route.minutes);
  $('result-distance').textContent = formatKilometres(route.length);

  $('result-shade').hidden = !hasShade(route);
  if (hasShade(route)) {
    $('shade-share').textContent = t('result.shade', { share: formatPercent(route.shade) });
    $('sun-share').textContent = t('result.sun', { share: formatPercent(1 - route.shade) });
    $('shade-bar').style.setProperty('--shade', route.shade);
  }
  $('comparison').textContent = comparison(route, directRoute);
  $('comparison').hidden = !$('comparison').textContent;
  showNotices(route);
}

function comparison(route, direct) {
  if (state.preference === 'balanced' || !hasShade(route) || !direct) return '';
  const longer = route.length - direct.length;
  if (Math.abs(longer) < 1) return t(state.preference === 'shade' ? 'result.noShadier' : 'result.noSunnier');
  if (direct.shade === null) return '';
  return t('result.comparison', {
    time: formatDuration(direct.minutes),
    distance: formatKilometres(direct.length),
    shade: formatPercent(direct.shade),
  });
}

const plural = (count, key) => `${count} ${t(`${key}.${count === 1 ? 'one' : 'many'}`)}`;

export function collectNotices(route, profile, phone) {
  const notes = [];
  if (route.relaxed.length) {
    const criteria = route.relaxed.map((name) => t(`notice.relaxed.${name}`)).join(', ');
    notes.push(t('notice.bestPossible', { criteria }));
  }
  if (route.detour)
    notes.push(
      t(phone ? 'notice.detourShort' : 'notice.detour', {
        own: formatKilometres(route.detour.own),
        usual: formatKilometres(route.detour.usual),
      }),
    );
  const gap = Math.max(...route.snapDistances.filter(Number.isFinite), 0);
  if (gap > FAR_FROM_PATH)
    notes.push(t(phone ? 'notice.farShort' : 'notice.far', { metres: formatNumber(gap) }));

  // Missing data never counts as suitable, so every gap is mentioned.
  if (profile !== 'standard') {
    const known = [
      ['surface', route.known.surface],
      ['slope', route.known.slope],
      ...(route.avoidWheelchairNo ? [['wheelchair', route.known.wheelchair]] : []),
    ];
    const missing = known
      .filter(([, share]) => !(share >= 0.995))
      .map(([name, share]) => `${t(`notice.missing.${name}`)} ${formatPercent(Math.max(0.01, 1 - share))}`);
    if (missing.length)
      notes.push(phone ? t('notice.unknownShort') : t('notice.unknown', { shares: missing.join(', ') }));
  }
  if (profile === 'vision') notes.push(t('notice.crossings'));

  const facts = [];
  if (route.steps) facts.push(plural(route.steps, 'notice.steps'));
  if (route.escalators) facts.push(plural(route.escalators, 'notice.escalators'));
  if (route.poorSurface > 0) facts.push(t('notice.poorSurface'));
  if (nearby.has(BARRIER)) facts.push(t('notice.barriers'));
  if (nearby.has(RAISED_KERB)) facts.push(t('notice.kerbs'));
  return { notes, facts };
}

function showNotices(route) {
  const { notes, facts } = collectNotices(route, state.profile, isPhone());
  const box = $('notices');
  box.hidden = !notes.length && !facts.length;
  box.classList.toggle('unsuitable', route.relaxed.length > 0);
  box.replaceChildren(
    h('h3', {}, t(route.relaxed.length ? 'notice.titleUnsuitable' : 'notice.title')),
    ...(facts.length
      ? [
          h(
            'ul',
            { class: 'facts' },
            facts.map((fact) => h('li', {}, fact)),
          ),
        ]
      : []),
    ...notes.map((note) => h('p', {}, note)),
  );
}

async function findObstacles() {
  const { route } = state;
  if (!route) return;
  const { grid, tiles } = state.city;
  const keys = new Set(route.coords.map((point) => point.map((value) => Math.floor(value / grid)).join('_')));
  const places = await Promise.all(
    [...keys].filter((key) => tiles[key]?.places).map((key) => cityFile(`tiles/places/${key}.json`)),
  );
  if (state.route !== route) return;
  for (const { k, p } of places.flat())
    if ((k === BARRIER || k === RAISED_KERB) && !nearby.has(k) && isNear(route.coords, p)) nearby.add(k);
  if (nearby.size) showNotices(route);
}

const isNear = (coords, point) =>
  coords.some((end, i) => i > 0 && projectOnSegment(point, coords[i - 1], end).distance <= NEAR_ROUTE);
