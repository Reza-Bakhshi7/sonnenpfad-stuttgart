import { $, h, icon, svg } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { track } from '../lib/usage.js';
import { state } from '../state.js';
import { formatKilometres, formatNumber, formatPercent, t } from '../i18n/index.js';
import { copyLink } from '../route/share.js';
import { showToast } from '../ui/toast.js';
import {
  districtIndex,
  exportPlaces,
  exportSections,
  focusWay,
  followFirstFilter,
  loadPlaces,
  result,
  updateAnalysis,
} from './analysis.js';
import {
  analysis,
  analysisActive,
  applyPreset,
  createFilter,
  filterValue,
  histogram,
  matches,
  matchesFilter,
  PRESETS,
  QUIET,
  RANGES,
  strikingWays,
} from './filters.js';
import { PLACE_KINDS } from './places.js';

const DRAG_PAUSE = 140;

// Order in the "add filter" list.
const GROUPS = {
  terrain: ['slope', 'width', 'length'],
  climate: ['shadeSummer', 'shadeWinter', 'utciSummer', 'utciWinter', 'noise', 'wind'],
  surface: ['surfaceQuality', 'surface', 'smoothness'],
  access: ['wheelchair', 'stairs', 'ramp', 'handrail', 'tactile', 'lit'],
  way: ['way', 'access', 'bridge', 'tunnel'],
};

let dragging = false;
const exportKinds = new Set(); // places to download with the sections

const localName = (item) => item[state.lang];
const attributeOf = (key) => districtIndex.attributes.find((attribute) => attribute.key === key);
const withUnit = (value, { unit }, digits = 2) =>
  [formatNumber(value, digits), unit].filter(Boolean).join(' ');
const titleOf = (attribute) => localName(attribute) + (attribute.unit ? ` (${attribute.unit})` : '');

export function setUpAnalysisPanel() {
  $('district-all').onclick = () => {
    for (const { id } of districtIndex.districts) analysis.districts.add(id);
    updateAnalysis({ fit: true });
  };
  $('district-none').onclick = () => {
    analysis.districts.clear();
    updateAnalysis();
  };
  $('filter-add').onchange = ({ target }) => {
    const attribute = attributeOf(target.value);
    analysis.filters.push(createFilter(attribute));
    if (analysis.filters.length === 1) followFirstFilter();
    track('filter', attribute.key);
    updateAnalysis();
  };
  for (const button of [$('analysis-reset'), $('analysis-chip-reset')])
    button.onclick = () => {
      analysis.districts.clear();
      analysis.filters = [];
      updateAnalysis();
    };
  $('analysis-link').onclick = () => copyLink(location.href);
  for (const format of ['csv', 'geojson'])
    $(`export-${format}`).onclick = () => {
      exportSections(
        format,
        result.features.filter(({ properties }) => matches(properties, analysis)),
        describeFilter,
        $('export-filtered').checked && analysis.filters.length > 0,
      );
      if (exportKinds.size && placesOffered())
        exportPlaces(format, exportKinds).then(
          (found) => found || showToast(t('analysis.exportPlacesNone')),
          (error) => {
            console.warn(error);
            showToast(t('analysis.exportPlacesFailed'));
          },
        );
    };
  for (const event of ['analysis', 'report']) on(event, render);
  on('language', () => {
    dragging = false;
    renderExportKinds();
    render();
  });
}

// Only for chosen districts, never for the whole city at once
const placesOffered = () =>
  analysis.districts.size > 0 && analysis.districts.size < districtIndex.districts.length;

function renderExportKinds() {
  $('export-place-list').replaceChildren(
    ...PLACE_KINDS.map(({ kind, name }) =>
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          value: kind,
          checked: exportKinds.has(kind),
          onchange: ({ target }) => {
            if (target.checked) exportKinds.add(kind);
            else exportKinds.delete(kind);
            loadPlaces().catch(() => {}); // so that the download starts at once
            countExportKinds();
          },
        }),
        t(`place.${name}`),
      ),
    ),
  );
  countExportKinds();
}

function countExportKinds() {
  $('export-places-summary').textContent = exportKinds.size
    ? t('analysis.exportPlacesCount', { count: exportKinds.size })
    : '';
}

function render() {
  if (!districtIndex) {
    showResult();
    return;
  }
  const active = analysisActive();
  $('district-summary').textContent = areaName();
  renderDistricts();
  renderPresets();
  renderAddList();
  if (!dragging) $('filter-list').replaceChildren(...analysis.filters.map(filterCard));
  $('analysis-actions').hidden = !active;
  $('analysis-export').hidden = !result.summary?.count;
  $('export-filtered-row').hidden = !analysis.filters.length;
  $('export-places').hidden = !placesOffered();
  $('export-places-hint').hidden = placesOffered();
  $('export-places-area').textContent = t('analysis.exportPlacesArea', { area: areaName() });
  $('analysis-chip').hidden = !active || state.mode !== 'explore' || state.report;
  $('analysis-chip-text').textContent = [areaName(), ...analysis.filters.map(describeFilter)].join(' · ');
  showResult();
}

function areaName() {
  const chosen = districtIndex.districts.filter(({ id }) => analysis.districts.has(id));
  if (!chosen.length) return t('analysis.wholeCity');
  return chosen.length <= 3
    ? chosen.map(({ name }) => name).join(', ')
    : t('analysis.severalDistricts', { count: chosen.length });
}

function renderDistricts() {
  const list = $('district-list');
  if (!list.childElementCount)
    list.append(
      ...districtIndex.districts.map(({ id, name }) =>
        h(
          'label',
          { class: 'check' },
          h('input', {
            type: 'checkbox',
            value: id,
            onchange: ({ target }) => {
              if (target.checked) {
                analysis.districts.add(id);
                track('district', id);
              } else analysis.districts.delete(id);
              updateAnalysis({ fit: true });
            },
          }),
          name,
        ),
      ),
    );
  for (const input of list.querySelectorAll('input'))
    input.checked = analysis.districts.has(Number(input.value));
}

function renderPresets() {
  $('filter-presets').replaceChildren(
    ...Object.entries(PRESETS).map(([name, filters]) =>
      h(
        'button',
        {
          type: 'button',
          onclick: () => {
            applyPreset(name);
            followFirstFilter();
            for (const { key } of filters) track('filter', key);
            updateAnalysis();
          },
        },
        t(`analysis.presets.${name}`),
      ),
    ),
  );
}

function renderAddList() {
  $('filter-add').replaceChildren(
    new Option(t('analysis.addFilter'), ''),
    ...Object.entries(GROUPS).map(([group, keys]) =>
      h(
        'optgroup',
        { label: t(`analysis.groups.${group}`) },
        keys.map((key) => new Option(titleOf(attributeOf(key)), key)),
      ),
    ),
  );
}

function describeFilter(filter) {
  const attribute = attributeOf(filter.key);
  const name = localName(attribute);
  if (filter.type === 'number') {
    const value = withUnit(filter.value, attribute);
    if (filter.op === 'between')
      return `${name} ${formatNumber(filter.value, 2)}–${withUnit(filter.value2, attribute)}`;
    return `${name} ${{ gt: '>', lt: '<', eq: '=' }[filter.op]} ${value}`;
  }
  const { categories } = attribute;
  const chosen = categories.filter(({ code }) => filter.codes.has(code));
  // "Stairs: no" reads better than "Stairs: not yes".
  const answers = filter.mode === 'exclude' ? categories.filter((item) => !chosen.includes(item)) : chosen;
  if (categories.length === 2 && answers.length === 1) return `${name}: ${localName(answers[0])}`;
  const list = chosen.map(localName).join(', ') || '–';
  return `${name}: ${filter.mode === 'exclude' ? t('analysis.not', { list }) : list}`;
}

const sectionsInArea = () => result.features.map(({ properties }) => properties);

function select(label, options, value, onchange) {
  const element = h(
    'select',
    { 'aria-label': label, onchange: () => onchange(element.value) },
    options.map(([code, text]) => new Option(text, code, false, code === value)),
  );
  return element;
}

function filterCard(filter, index) {
  const attribute = attributeOf(filter.key);
  const title = titleOf(attribute);
  return h(
    'section',
    { class: 'filter', 'aria-label': title },
    h(
      'header',
      {},
      h('h4', {}, title),
      h(
        'button',
        {
          type: 'button',
          class: 'icon-button',
          'aria-label': t('analysis.removeFilter', { name: title }),
          onclick: () => {
            analysis.filters.splice(index, 1);
            updateAnalysis();
          },
        },
        icon('x'),
      ),
    ),
    ...(filter.type === 'number' ? numberControls(filter, attribute) : categoryControls(filter, attribute)),
    ...missingControls(filter, attribute),
  );
}

function numberControls(filter, attribute) {
  const range = RANGES[filter.key];
  const [low, high, step] = range;
  const digits = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  const counts = histogram(
    sectionsInArea().map((section) => filterValue(section, filter.key)),
    range,
  );
  const highest = Math.max(1, ...counts);
  const barWidth = (high - low) / counts.length;
  const bars = counts.map((count, i) => {
    const height = count ? Math.max(1.5, (40 * count) / highest) : 0;
    return svg('rect', { x: i + 0.1, width: 0.8, y: 40 - height, height });
  });
  const colorBars = () =>
    bars.forEach((bar, i) =>
      bar.classList.toggle('hit', matchesFilter({ [filter.key]: low + (i + 0.5) * barWidth }, filter)),
    );
  colorBars();

  let timer = 0;
  const slider = (name, label) => {
    const output = h('output', {}, withUnit(filter[name], attribute, digits));
    const input = h('input', { type: 'range', min: low, max: high, step, 'aria-label': label });
    input.value = filter[name];
    input.oninput = () => {
      dragging = true; // the cards are not rebuilt under the finger
      filter[name] = Number(input.value);
      output.textContent = withUnit(filter[name], attribute, digits);
      colorBars();
      clearTimeout(timer);
      timer = setTimeout(updateAnalysis, DRAG_PAUSE);
    };
    input.onchange = () => {
      dragging = false;
      clearTimeout(timer);
      updateAnalysis();
    };
    return h('div', { class: 'filter-slider' }, input, output);
  };

  return [
    select(
      t('analysis.comparison'),
      ['gt', 'lt', 'between', ...(filter.op === 'eq' ? ['eq'] : [])].map((op) => [
        op,
        t(`analysis.operators.${op}`),
      ]),
      filter.op,
      (op) => {
        filter.op = op;
        if (op === 'between') filter.value2 ??= Math.min(high, filter.value + (high - low) / 4);
        updateAnalysis();
      },
    ),
    svg(
      'svg',
      {
        class: 'histogram',
        viewBox: `0 0 ${counts.length} 40`,
        preserveAspectRatio: 'none',
        role: 'img',
        'aria-label': t('analysis.distribution'),
      },
      ...bars,
    ),
    slider('value', t('analysis.value')),
    ...(filter.op === 'between' ? [slider('value2', t('analysis.secondValue'))] : []),
  ];
}

function categoryControls(filter, { categories }) {
  return [
    select(
      t('analysis.selection'),
      ['include', 'exclude'].map((mode) => [mode, t(`analysis.modes.${mode}`)]),
      filter.mode,
      (mode) => {
        filter.mode = mode;
        updateAnalysis();
      },
    ),
    h(
      'div',
      { class: 'chips' },
      categories.map((category) => {
        const { code } = category;
        const change = ({ target }) => {
          if (target.checked) filter.codes.add(code);
          else filter.codes.delete(code);
          updateAnalysis();
        };
        return h(
          'label',
          { class: 'chip' },
          h('input', { type: 'checkbox', checked: filter.codes.has(code), onchange: change }),
          localName(category),
        );
      }),
    ),
  ];
}

// How complete the data is, and whether gaps should stay in the selection.
function missingControls(filter, { complete }) {
  const sections = sectionsInArea();
  if (complete || !sections.length) return [];
  const known = sections.filter((section) => section[filter.key] !== undefined).length / sections.length;
  if (filter.key in QUIET)
    return [h('p', { class: 'hint' }, t('analysis.quietShare', { share: formatPercent(1 - known) }))];
  const change = ({ target }) => {
    filter.missing = target.checked;
    updateAnalysis();
  };
  return [
    h('p', { class: 'hint' }, t('analysis.knownShare', { share: formatPercent(known) })),
    h(
      'label',
      { class: 'check' },
      h('input', { type: 'checkbox', checked: filter.missing, onchange: change }),
      t('analysis.keepUnknown'),
    ),
  ];
}

function showResult() {
  const { status, summary } = result;
  $('analysis-result').classList.toggle('error', status === 'failed' || summary?.count === 0);
  $('analysis-result').textContent =
    status === 'ready' ? resultText(summary) : status === 'idle' ? '' : t(`analysis.${status}`);

  const ways = summary?.count ? strikingWays(result.features, analysis) : [];
  $('analysis-ways').hidden = !ways.length;
  const filter = analysis.filters.find(({ type }) => type === 'number');
  $('analysis-way-list').replaceChildren(
    ...ways.map(({ name, district, metres, value, features }) =>
      h(
        'li',
        {},
        h(
          'button',
          { type: 'button', onclick: () => focusWay(features) },
          h('span', {}, name || t('analysis.unnamed')),
          h(
            'small',
            {},
            [
              district,
              `${formatNumber(metres)} m`,
              value !== null && withUnit(value, attributeOf(filter.key), 1),
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        ),
      ),
    ),
  );
}

function resultText({ count, metres, areaMetres, withGaps, perDistrict }) {
  if (!count) return t('analysis.nothing');
  const names = districtIndex.districts.filter(({ id }) => analysis.districts.has(id));
  const parts = [
    t('analysis.sections', { count: formatNumber(count), length: formatKilometres(metres) }),
    t('analysis.share', { share: `${formatNumber((100 * metres) / areaMetres, 1)} %` }),
  ];
  if (names.length > 1 && names.length <= 4)
    parts.push(names.map(({ id, name }) => `${name} ${formatNumber(perDistrict.get(id) ?? 0)}`).join(', '));
  if (withGaps) parts.push(t('analysis.withGaps', { count: formatNumber(withGaps) }));
  return parts.join(' · ');
}
