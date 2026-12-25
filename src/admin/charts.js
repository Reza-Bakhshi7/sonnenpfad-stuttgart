// The few chart types of the dashboard as SVG in the width of their container.
import { h, svg } from '../lib/dom.js';

const MARGIN = { top: 12, right: 14, bottom: 26, left: 46 };
const MAX_COLUMN = 24;
const LABEL_WIDTH = 40;

const painters = new WeakMap();
const resized = new ResizeObserver((entries) => {
  for (const { target } of entries) painters.get(target)?.();
});

function draw(container, paint) {
  painters.set(container, () => container.replaceChildren(...paint(container.clientWidth)));
  painters.get(container)();
  resized.observe(container);
}

export const formatCount = (value) => Math.round(value).toLocaleString('de-DE');

// Round numbers from 0 to at least `max`
export function axisTicks(max) {
  const rough = Math.max(max, 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].find((factor) => factor * power >= rough) * power);
  return Array.from({ length: Math.ceil(Math.max(max, 1) / step) + 1 }, (_, i) => i * step);
}

function createFrame(width, height, max, labels, label) {
  const ticks = axisTicks(max);
  const inner = { width: width - MARGIN.left - MARGIN.right, height: height - MARGIN.top - MARGIN.bottom };
  const y = (value) => MARGIN.top + inner.height * (1 - value / ticks.at(-1));
  const root = svg('svg', { width, height, role: 'img', 'aria-label': label });
  for (const tick of ticks)
    root.append(
      svg('line', { class: 'grid', x1: MARGIN.left, x2: width - MARGIN.right, y1: y(tick), y2: y(tick) }),
      svg(
        'text',
        { class: 'axis', x: MARGIN.left - 8, y: y(tick) + 4, 'text-anchor': 'end' },
        formatCount(tick),
      ),
    );
  const band = inner.width / labels.length;
  const x = (i) => MARGIN.left + band * (i + 0.5);
  let free = 0; // where the next label has room
  labels.forEach((text, i) => {
    if (!text || x(i) < free) return;
    free = x(i) + LABEL_WIDTH;
    root.append(svg('text', { class: 'axis', x: x(i), y: height - 6, 'text-anchor': 'middle' }, text));
  });
  return { root, x, y, band, baseline: y(0) };
}

let tooltip = null;

function showTooltip(event, title, rows) {
  tooltip ??= document.body.appendChild(h('div', { class: 'tooltip', role: 'status' }));
  tooltip.replaceChildren(
    h('span', {}, title),
    ...rows.map(({ name, value, color }) =>
      h('p', {}, h('i', { vars: { '--color': color } }), h('strong', {}, value), ` ${name}`),
    ),
  );
  tooltip.hidden = false;
  const { width, height } = tooltip.getBoundingClientRect();
  const left = Math.min(event.clientX + 14, innerWidth - width - 8);
  tooltip.style.left = `${Math.max(8, left)}px`;
  tooltip.style.top = `${Math.max(8, event.clientY - height - 12)}px`;
}

const hideTooltip = () => tooltip && (tooltip.hidden = true);

// series: [{ name, color, values }]; titles name the points in the tooltip, labels the
// ticks below (empty ones are left out).
export function lineChart(container, { label, labels, titles = labels, series, height = 220, unit = '' }) {
  draw(container, (width) => {
    const max = Math.max(...series.flatMap(({ values }) => values));
    const { root, x, y, band, baseline } = createFrame(width, height, max, labels, label);
    const crosshair = svg('line', { class: 'crosshair', y1: MARGIN.top, y2: baseline, visibility: 'hidden' });
    root.append(crosshair);
    for (const { color, values } of series) {
      const points = values.map((value, i) => `${x(i).toFixed(1)},${y(value).toFixed(1)}`);
      if (points.length > 1) root.append(svg('polyline', { points: points.join(' '), stroke: color }));
      root.append(svg('circle', { cx: x(values.length - 1), cy: y(values.at(-1)), r: 4, fill: color }));
    }
    const markers = series.map(({ color }) => svg('circle', { r: 4, fill: color, visibility: 'hidden' }));
    root.append(...markers);

    const setVisible = (visible) => {
      for (const element of [crosshair, ...markers])
        element.setAttribute('visibility', visible ? 'visible' : 'hidden');
    };
    root.addEventListener('pointermove', (event) => {
      const position = event.clientX - root.getBoundingClientRect().left - MARGIN.left;
      const i = Math.max(0, Math.min(labels.length - 1, Math.floor(position / band)));
      crosshair.setAttribute('x1', x(i));
      crosshair.setAttribute('x2', x(i));
      markers.forEach((marker, k) => {
        marker.setAttribute('cx', x(i));
        marker.setAttribute('cy', y(series[k].values[i]));
      });
      setVisible(true);
      const rows = series.map(({ name, color, values }) => ({
        name,
        color,
        value: formatCount(values[i]) + unit,
      }));
      showTooltip(event, titles[i], rows);
    });
    root.addEventListener('pointerleave', () => {
      setVisible(false);
      hideTooltip();
    });
    return [series.length > 1 ? legend(series) : '', root];
  });
}

const legend = (series) =>
  h(
    'ul',
    { class: 'chart-legend' },
    series.map(({ name, color }) => h('li', {}, h('i', { vars: { '--color': color } }), name)),
  );

export function columnChart(container, { label, labels, titles = labels, values, name, height = 200 }) {
  draw(container, (width) => {
    const { root, x, y, band, baseline } = createFrame(width, height, Math.max(...values), labels, label);
    const thickness = Math.min(MAX_COLUMN, band - 2);
    values.forEach((value, i) => {
      const left = x(i) - thickness / 2;
      const top = y(value);
      const radius = Math.min(4, thickness / 2, baseline - top);
      const column = svg('path', {
        class: 'column',
        d: `M${left} ${baseline}V${top + radius}q0 ${-radius} ${radius} ${-radius}h${thickness - 2 * radius}q${radius} 0 ${radius} ${radius}V${baseline}z`,
      });
      const target = svg('rect', {
        x: MARGIN.left + band * i,
        y: MARGIN.top,
        width: band,
        height: baseline - MARGIN.top,
        fill: 'transparent',
      });
      target.addEventListener('pointermove', (event) => {
        column.classList.add('active');
        showTooltip(event, titles[i], [{ name, value: formatCount(value), color: 'var(--series-1)' }]);
      });
      target.addEventListener('pointerleave', () => {
        column.classList.remove('active');
        hideTooltip();
      });
      root.append(column, target);
    });
    return [root];
  });
}

const VISIBLE_BARS = 8;

// entries: [[label, count]], largest first. Shows shares of the sum if `shares` is set.
export function barList(container, entries, { shares = false } = {}) {
  if (!entries.length) {
    container.replaceChildren(h('p', { class: 'hint' }, 'In diesem Zeitraum nichts gezählt.'));
    return;
  }
  const max = Math.max(...entries.map(([, count]) => count));
  const sum = entries.reduce((total, [, count]) => total + count, 0);
  const rows = entries.map(([label, count]) =>
    h(
      'li',
      {},
      h('span', {}, label),
      h('i', { vars: { '--share': count / max } }),
      h(
        'b',
        { title: shares ? formatCount(count) : null },
        shares ? percent(count / sum) : formatCount(count),
      ),
    ),
  );
  const list = h('ul', { class: 'bars' }, rows.slice(0, VISIBLE_BARS));
  const rest = rows.slice(VISIBLE_BARS);
  container.replaceChildren(
    list,
    rest.length
      ? h('details', {}, h('summary', {}, `${rest.length} weitere`), h('ul', { class: 'bars' }, rest))
      : '',
  );
}

export const percent = (share) => {
  const digits = share > 0 && share < 0.1 ? 1 : 0;
  return share.toLocaleString('de-DE', { style: 'percent', maximumFractionDigits: digits });
};

// How often each square kilometre was looked at, on top of the district borders.
// cells: [{ x, y, count }], outlines: rings, both in metres from the centre of the city.
export function cellMap(container, { cells, outlines, label }) {
  const CELL = 1000;
  const corners = outlines.flat();
  const west = Math.min(...corners.map(([x]) => x));
  const east = Math.max(...corners.map(([x]) => x));
  const south = Math.min(...corners.map(([, y]) => y));
  const north = Math.max(...corners.map(([, y]) => y));
  const max = Math.max(...cells.map(({ count }) => count));
  const root = svg('svg', {
    viewBox: `${west - CELL} ${-north - CELL} ${east - west + 2 * CELL} ${north - south + 2 * CELL}`,
    role: 'img',
    'aria-label': label,
  });
  for (const { x, y, count } of cells) {
    const cell = svg('rect', {
      class: `cell level-${Math.ceil(5 * Math.sqrt(count / max))}`,
      x: x * CELL + 20,
      y: -(y + 1) * CELL + 20,
      width: CELL - 40,
      height: CELL - 40,
    });
    cell.addEventListener('pointermove', (event) =>
      showTooltip(event, 'Ein Quadratkilometer', [
        { name: count === 1 ? 'Ansicht' : 'Ansichten', value: formatCount(count), color: 'var(--series-1)' },
      ]),
    );
    cell.addEventListener('pointerleave', hideTooltip);
    root.append(cell);
  }
  const path = outlines.map(
    (ring) => `M${ring.map(([x, y]) => `${Math.round(x)} ${Math.round(-y)}`).join('L')}Z`,
  );
  root.append(svg('path', { class: 'borders', d: path.join('') }));
  container.replaceChildren(
    root,
    h(
      'p',
      { class: 'scale' },
      'selten',
      ...[1, 2, 3, 4, 5].map((level) => h('i', { class: `level-${level}` })),
      `häufig (bis ${formatCount(max)})`,
    ),
  );
}

export function fillTable(table, head, rows) {
  table.replaceChildren(
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        head.map((text) => h('th', { scope: 'col' }, text)),
      ),
    ),
    h(
      'tbody',
      {},
      rows.map((row) =>
        h(
          'tr',
          {},
          row.map((cell, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, cell)),
        ),
      ),
    ),
  );
}
