// The analysis as data: chosen districts and filters, combined with "and". The same rules
// drive the map, the figures, the list and the export.
//   number filter    { key, type: 'number', op: 'gt'|'lt'|'eq'|'between', value, value2, missing }
//   category filter  { key, type: 'category', mode: 'include'|'exclude', codes: Set, missing }
// `missing` keeps sections without a value; they are never treated as "no".
// placeKinds: places shown and downloaded together with the sections
export const analysis = { districts: new Set(), filters: [], placeKinds: new Set() };

export const analysisActive = () => analysis.districts.size > 0 || analysis.filters.length > 0;

// Without chosen districts the analysis covers the whole city.
export const isAnalysisPlace = (kind, district) =>
  analysisActive() &&
  analysis.placeKinds.has(kind) &&
  (!analysis.districts.size || analysis.districts.has(district));

// Slider ranges [from, to, step]. Values beyond the ends belong to the last bar.
export const RANGES = {
  slope: [0, 20, 0.5],
  shadeSummer: [0, 100, 1],
  shadeWinter: [0, 100, 1],
  utciSummer: [36, 39, 0.1],
  utciWinter: [-15, -4.5, 0.1],
  noise: [35, 85, 1],
  wind: [0, 1, 0.01],
  width: [0, 8, 0.1],
  length: [0, 300, 5],
};

const START_VALUES = {
  slope: 5,
  shadeSummer: 20,
  shadeWinter: 20,
  utciSummer: 38.5,
  utciWinter: -10,
  noise: 65,
  wind: 0.5,
  width: 1.5,
  length: 50,
};

// The noise map of the city starts at 55 dB: a section without a value is quiet, not unknown.
export const QUIET = { noise: 54 };

export const PRESETS = {
  steep: [
    { key: 'slope', type: 'number', op: 'gt', value: 6, missing: true },
    { key: 'stairs', type: 'category', mode: 'exclude', codes: ['yes'], missing: false },
  ],
  heat: [{ key: 'utciSummer', type: 'number', op: 'gt', value: 38.8, missing: false }],
  sunny: [{ key: 'shadeSummer', type: 'number', op: 'lt', value: 20, missing: false }],
  dark: [{ key: 'lit', type: 'category', mode: 'include', codes: ['no'], missing: false }],
  poorSurface: [
    { key: 'surfaceQuality', type: 'category', mode: 'include', codes: ['poor'], missing: false },
  ],
};

export const applyPreset = (name) => {
  analysis.filters = PRESETS[name].map((filter) =>
    filter.codes ? { ...filter, codes: new Set(filter.codes) } : { ...filter },
  );
};

export function createFilter({ key, type, categories }) {
  if (type === 'number')
    return { key, type, op: 'gt', value: START_VALUES[key] ?? 0, missing: key === 'slope' };
  return { key, type, mode: 'include', codes: new Set([categories[0].code]), missing: false };
}

const isMissing = (value) => value === null || value === undefined;
export const filterValue = (section, key) => section[key] ?? QUIET[key];

function meets(value, { op, value: a, value2: b }) {
  if (op === 'gt') return value > a;
  if (op === 'lt') return value < a;
  if (op === 'eq') return Math.abs(value - a) < 1e-9;
  return value >= Math.min(a, b) && value <= Math.max(a, b);
}

export function matchesFilter(section, filter) {
  const value = filterValue(section, filter.key);
  if (isMissing(value)) return filter.missing;
  if (filter.type === 'number') return meets(value, filter);
  return filter.codes.has(value) === (filter.mode === 'include');
}

export const matches = (section, { districts, filters }) =>
  (!districts.size || districts.has(section.district)) &&
  filters.every((filter) => matchesFilter(section, filter));

// The same test as a MapLibre filter expression.
export function mapFilter({ districts, filters }) {
  const conditions = filters.map((filter) => {
    const { key, type, op, value: a, value2: b, mode, codes, missing } = filter;
    const value = key in QUIET ? ['coalesce', ['get', key], QUIET[key]] : ['get', key];
    const test =
      type === 'category'
        ? ['==', ['in', value, ['literal', [...codes]]], mode === 'include']
        : {
            gt: ['>', value, a],
            lt: ['<', value, a],
            eq: ['==', value, a],
            between: ['all', ['>=', value, Math.min(a, b)], ['<=', value, Math.max(a, b)]],
          }[op];
    return key in QUIET ? test : ['case', ['has', key], test, missing];
  });
  if (districts.size) conditions.unshift(['in', ['get', 'district'], ['literal', [...districts]]]);
  return ['all', ...conditions];
}

export function histogram(values, [low, high], bars = 24) {
  const counts = new Array(bars).fill(0);
  for (const value of values) {
    if (isMissing(value)) continue;
    const bar = Math.floor(((value - low) / (high - low)) * bars);
    counts[Math.max(0, Math.min(bars - 1, bar))]++;
  }
  return counts;
}

export function summarize(sections, chosen) {
  const result = { count: 0, metres: 0, areaMetres: 0, withGaps: 0, perDistrict: new Map() };
  const mayBeMissing = chosen.filters.filter(({ missing }) => missing);
  for (const section of sections) {
    if (chosen.districts.size && !chosen.districts.has(section.district)) continue;
    result.areaMetres += section.length;
    if (!matches(section, chosen)) continue;
    result.count++;
    result.metres += section.length;
    result.perDistrict.set(section.district, (result.perDistrict.get(section.district) ?? 0) + 1);
    if (mayBeMissing.some(({ key }) => isMissing(filterValue(section, key)))) result.withGaps++;
  }
  return result;
}

const MIN_HIT = 10; // metres

// The most striking ways: matching sections grouped by way, worst value of the first number
// filter first, otherwise the longest. Grouped by id, as many ways are just called "Fußweg".
export function strikingWays(features, chosen, limit = 10) {
  const filter = chosen.filters.find(({ type }) => type === 'number');
  const smallestFirst = filter?.op === 'lt';
  const ways = new Map();
  for (const feature of features) {
    const section = feature.properties;
    if (!matches(section, chosen)) continue;
    const key = `${section.wayId}|${section.district}`;
    let way = ways.get(key);
    if (!way) {
      way = { name: section.name, district: section.districtName, metres: 0, value: null, features: [] };
      ways.set(key, way);
    }
    way.metres += section.length;
    way.features.push(feature);
    const value = filter && section[filter.key];
    if (isMissing(value)) continue;
    if (way.value === null || (smallestFirst ? value < way.value : value > way.value)) way.value = value;
  }
  const byValue = (a, b) => {
    if (a.value === null || b.value === null) return 0;
    return smallestFirst ? a.value - b.value : b.value - a.value;
  };
  return [...ways.values()]
    .filter(({ metres }) => metres >= MIN_HIT)
    .sort((a, b) => byValue(a, b) || b.metres - a.metres)
    .slice(0, limit);
}

// "slope~gt~6~~1_lit~include~no~0": part of shared links, keep the format.
export const encodeFilters = (filters) =>
  filters
    .map(({ key, type, op, value, value2, mode, codes, missing }) =>
      type === 'number'
        ? [key, op, value, op === 'between' ? value2 : '', Number(missing)]
        : [key, mode, [...codes].join('.'), Number(missing)],
    )
    .map((parts) => parts.join('~'))
    .join('_');

export function decodeFilters(text, attributes) {
  const filters = [];
  for (const part of (text ?? '').split('_').filter(Boolean)) {
    const [key, first, second, third, fourth] = part.split('~');
    const attribute = attributes.find((item) => item.key === key);
    if (attribute?.type === 'number' && ['gt', 'lt', 'eq', 'between'].includes(first)) {
      const [value, value2] = [Number(second), Number(third)];
      if (!Number.isFinite(value) || (first === 'between' && !Number.isFinite(value2))) continue;
      const filter = { key, type: 'number', op: first, value, missing: fourth === '1' };
      filters.push(first === 'between' ? { ...filter, value2 } : filter);
    } else if (attribute?.type === 'category' && ['include', 'exclude'].includes(first)) {
      const known = attribute.categories.map(({ code }) => code);
      const codes = new Set(second.split('.').filter((code) => known.includes(code)));
      filters.push({ key, type: 'category', mode: first, codes, missing: third === '1' });
    }
  }
  return filters;
}
