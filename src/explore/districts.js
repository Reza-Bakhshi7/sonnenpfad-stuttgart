// The network of the analysis: one file per district, ways cut at the district borders.
import { cityBase } from '../data/city.js';
import { feature, pointInMultiPolygon, pointInPolygon } from '../lib/geo.js';
import { THEMES } from './themes.js';

let index = null;
const districtFiles = new Map();

async function getJson(path, options) {
  const response = await fetch(new URL(`planner/${path}`, cityBase), options);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
}

// { attributes, districts, boundaries, source }
export function loadDistricts() {
  index ??= getJson('districts.json', { cache: 'no-cache' }).catch((error) => {
    index = null;
    throw error;
  });
  return index;
}

export const loadReport = () => getJson('report.json', { cache: 'no-cache' });

export function loadSections(district, attributes) {
  if (!districtFiles.has(district.id)) {
    const sections = getJson(`${district.file}?v=${district.rev}`).then((data) =>
      readSections(data, district, attributes),
    );
    sections.catch(() => districtFiles.delete(district.id));
    districtFiles.set(district.id, sections);
  }
  return districtFiles.get(district.id);
}

export const isLoaded = (district) => districtFiles.has(district.id);

const SURFACE_CLASSES = { good: 1, medium: 2, poor: 3 };
// Attribute with the values of each line theme, so that both networks share the colours.
const THEME_ATTRIBUTES = Object.entries(THEMES).filter(([name]) => name !== 'surface');

// The files store one array per attribute, categories as numbers.
export function readSections({ lines, n: numbers, c: categories, nm: names, a: ways }, district, attributes) {
  const piecesOfWay = new Map();
  return lines.map((line, i) => {
    const way = ways[i] ?? '';
    const piece = (piecesOfWay.get(way) ?? 0) + 1;
    piecesOfWay.set(way, piece);
    const section = {
      id: `${district.id}-${way}-${piece}`,
      wayId: way,
      name: names[i] ?? '',
      district: district.id,
      districtName: district.name,
    };
    for (const { key, type, categories: known } of attributes) {
      const value = type === 'number' ? numbers[key]?.[i] : known[categories[key]?.[i]]?.code;
      if (value !== null && value !== undefined) section[key] = value;
    }
    for (const [name, { key }] of THEME_ATTRIBUTES) if (name in section) section[key] = section[name];
    if (section.surfaceQuality) section.su = SURFACE_CLASSES[section.surfaceQuality];
    return feature('LineString', line, section);
  });
}

export function districtAt(point, { features }) {
  const inside = ({ geometry: { type, coordinates } }) =>
    type === 'Polygon' ? pointInPolygon(point, coordinates) : pointInMultiPolygon(point, coordinates);
  return features.find(inside)?.properties.id ?? null;
}
