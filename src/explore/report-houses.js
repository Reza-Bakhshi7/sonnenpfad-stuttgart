// Colours of single houses in the city report: the topic within 250 m of the house, in the same
// classes as the districts. One byte per cell of 50 m, see pipeline/export_district_report.py.
import { cityBase, toLngLat } from '../data/city.js';
import { feature } from '../lib/geo.js';
import { state } from '../state.js';

const NO_VALUE = 255;
const files = new Map();

function loadCells(name) {
  if (!files.has(name)) {
    const cells = fetch(new URL(`planner/around/${name}.tile?v=${state.city.revision}`, cityBase)).then(
      async (response) => {
        if (!response.ok) throw new Error(`${name}: ${response.status}`);
        return new Uint8Array(await response.arrayBuffer());
      },
    );
    cells.catch(() => files.delete(name));
    files.set(name, cells);
  }
  return files.get(name);
}

// Class of any value, from the districts and their classes: the limit lies halfway between two classes.
export function classifier(values, classes) {
  const groups = [...new Set(classes)]
    .sort((a, b) => a - b)
    .map((number) => {
      const members = values.filter((_, i) => classes[i] === number);
      return { number, low: Math.min(...members), high: Math.max(...members) };
    });
  return (value) =>
    groups.findLast(({ low }, i) => i === 0 || value >= (groups[i - 1].high + low) / 2).number;
}

const rgb = (color) => [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));

// rows: { id, color } of the districts. classOf and colors are missing if the topic has no value
// for single places; then a house gets the colour of its district.
export async function houseColors({ grid, topic, rows, classOf, colors }) {
  const [districts, cells] = await Promise.all([loadCells('districts'), classOf && loadCells(topic)]);
  const ofDistrict = new Map(rows.map(({ id, color }) => [id, color]));
  const step = grid.steps[topic];
  const table = classOf && Array.from({ length: NO_VALUE }, (_, byte) => colors[classOf(byte * step)]);
  const colorOf = (i) => {
    if (!districts[i]) return null;
    return table ? table[cells[i]] : ofDistrict.get(districts[i]);
  };
  const known = new Map();
  const pixels = new Uint8Array(4 * grid.width * grid.height);
  for (let i = 0; i < grid.width * grid.height; i++) {
    const color = colorOf(i);
    if (!color) continue;
    if (!known.has(color)) known.set(color, [...rgb(color), 255]);
    pixels.set(known.get(color), 4 * i);
  }

  const cellAt = ([x, y]) => {
    const [column, row] = [(x - grid.origin[0]) / grid.cell, (y - grid.origin[1]) / grid.cell];
    if (column < 0 || row < 0 || column >= grid.width || row >= grid.height) return -1;
    return Math.floor(row) * grid.width + Math.floor(column);
  };
  return {
    ...grid,
    pixels,
    colorAt: (point) => colorOf(cellAt(point)) ?? null,
    valueAt: (point) => {
      const i = cellAt(point);
      return classOf && i >= 0 && districts[i] && cells[i] !== NO_VALUE ? cells[i] * step : null;
    },
  };
}

// Outlines of a tile for the flat map
export const houseFeatures = ({ buildings }, { colorAt }) =>
  buildings.map(({ r: rings }) => {
    const [outer] = rings;
    const middle = [0, 1].map((axis) => outer.reduce((sum, point) => sum + point[axis], 0) / outer.length);
    return feature(
      'Polygon',
      rings.map((ring) => ring.map(toLngLat)),
      { color: colorAt(middle) ?? '#c9d1d6' },
    );
  });
