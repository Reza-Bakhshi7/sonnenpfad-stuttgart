// The "explore" side of the panel: themes, places and the legend on the map.
import { $, h, icon, isPhone, onLayoutChange } from '../lib/dom.js';
import { emit, on } from '../lib/events.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';
import { showToast } from '../ui/toast.js';
import { badgeVars } from './place-symbols.js';
import { CROSSING, CROSSING_QUALITY, PLACE_KINDS } from './places.js';
import { reportLegend } from './report.js';
import { THEMES } from './themes.js';

const TABS = ['themes', 'places', 'analysis', 'report'];

export function setMode(mode) {
  if (mode === state.mode) return;
  state.mode = mode;
  showMode();
  emit('mode');
}

function showMode() {
  document.body.dataset.mode = state.mode;
  $('route-panel').hidden = state.mode !== 'route';
  $('explore-panel').hidden = state.mode !== 'explore';
  for (const radio of document.querySelectorAll('input[name="mode"]'))
    radio.checked = radio.value === state.mode;
  renderLegend();
}

export function setTheme(name) {
  if (name === state.theme) return;
  state.theme = name;
  emit('theme');
}

export function openTab(name) {
  // The analysis starts with an empty map; it has its own choice of places.
  if (name === 'analysis' && $('pane-analysis').hidden) showPlaces([]);
  for (const tab of TABS) {
    const selected = tab === name;
    $(`tab-${tab}`).setAttribute('aria-selected', String(selected));
    $(`tab-${tab}`).tabIndex = selected ? 0 : -1;
    $(`pane-${tab}`).hidden = !selected;
  }
  if (state.report === (name === 'report')) return;
  state.report = name === 'report';
  renderLegend();
  emit('report');
}

function showPlaces(kinds) {
  state.placeKinds = new Set(kinds);
  renderPlaces();
  emit('places');
}

export function setUpExplore() {
  $('places-all').onclick = () => showPlaces(PLACE_KINDS.map(({ kind }) => kind));
  $('places-none').onclick = () => showPlaces([]);
  for (const radio of document.querySelectorAll('input[name="mode"]'))
    radio.onchange = () => setMode(radio.value);
  TABS.forEach((name, i) => {
    $(`tab-${name}`).onclick = () => openTab(name);
    $(`tab-${name}`).onkeydown = ({ key }) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[key];
      if (!step) return;
      const next = TABS[(i + step + TABS.length) % TABS.length];
      openTab(next);
      $(`tab-${next}`).focus();
    };
  });
  $('analysis-chip-text').onclick = () => openTab('analysis');
  onLayoutChange(leaveOnPhone);
  leaveOnPhone();

  on('language', () => {
    renderThemes();
    renderPlaces();
    renderLegend();
  });
  on('theme', () => {
    $('theme-list').querySelector(`[value="${state.theme}"]`).checked = true;
    renderLegend();
  });
  on('legend', renderLegend);
  showMode();
}

// Exploring needs a large screen; phones only plan routes.
function leaveOnPhone() {
  if (!isPhone() || state.mode !== 'explore') return;
  setMode('route');
  showToast(t('explore.desktopOnly'));
}

const legendLabel = (label) => (label.startsWith('@') ? t(label.slice(1)) : label);

const swatches = ({ legend }) =>
  h(
    'span',
    { class: 'swatches', 'aria-hidden': 'true' },
    legend.map(([color]) => h('i', { vars: { '--color': color } })),
  );

const NO_THEME = { icon: 'x', legend: [] };

function renderThemes() {
  $('theme-list').replaceChildren(
    ...Object.entries({ none: NO_THEME, ...THEMES }).map(([name, theme]) =>
      h(
        'label',
        { class: 'option' },
        h('input', {
          type: 'radio',
          name: 'theme',
          value: name,
          checked: name === state.theme,
          onchange: () => setTheme(name),
        }),
        icon(theme.icon),
        h('span', {}, t(`theme.${name}.name`)),
        swatches(theme),
      ),
    ),
  );
}

function renderPlaces() {
  $('place-list').replaceChildren(
    ...PLACE_KINDS.map(({ kind, name, symbol, color, glyph }) =>
      h(
        'label',
        { class: 'option' },
        h('input', {
          type: 'checkbox',
          value: kind,
          checked: state.placeKinds.has(kind),
          onchange: ({ target }) => {
            if (target.checked) state.placeKinds.add(kind);
            else state.placeKinds.delete(kind);
            $('crossing-legend').hidden = !state.placeKinds.has(CROSSING);
            emit('places');
          },
        }),
        h('span', {
          class: 'place-symbol',
          vars: badgeVars({ color, glyph, symbol }),
        }),
        h('span', {}, t(`place.${name}`)),
      ),
    ),
  );
  $('crossing-legend').hidden = !state.placeKinds.has(CROSSING);
  $('crossing-legend').replaceChildren(
    h('h3', {}, t('crossing.title')),
    h(
      'ul',
      {},
      CROSSING_QUALITY.toReversed().map(({ name, color }) =>
        h(
          'li',
          { vars: { '--color': color } },
          h('strong', {}, t(`crossing.${name}.name`)),
          h('small', {}, t(`crossing.${name}.rule`)),
        ),
      ),
    ),
  );
}

function renderLegend() {
  const report = reportLegend();
  const theme = THEMES[state.theme];
  $('legend').hidden = state.mode !== 'explore' || !(report || theme);
  if ($('legend').hidden) return;
  const { title, entries, help } = report ?? {
    title: t(`theme.${state.theme}.name`),
    entries: theme.legend,
    help: t(`theme.${state.theme}.help`),
  };
  $('legend').classList.toggle('areas', Boolean(report));
  $('legend').replaceChildren(
    h('h2', {}, title),
    h(
      'ul',
      {},
      entries.map(([color, label]) => h('li', { vars: { '--color': color } }, legendLabel(label))),
    ),
    ...(help ? [h('p', {}, help)] : []),
  );
}
