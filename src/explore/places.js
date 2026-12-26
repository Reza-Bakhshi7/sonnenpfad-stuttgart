// Kinds of places with the numbers used in the data and in shared links.
// Symbols and colours are those of the pedestrian atlas.
export const PLACE_KINDS = [
  { kind: 1, name: 'crossing', symbol: 'signalized-crossings', color: '#2e7d32', glyph: '#111' },
  { kind: 2, name: 'elevator', symbol: 'elevators', color: '#1a9641', glyph: '#fff' },
  { kind: 3, name: 'ramp', symbol: 'ramps', color: '#1a9641', glyph: '#fff' },
  { kind: 4, name: 'escalator', symbol: 'escalators', color: '#1a9641', glyph: '#fff' },
  { kind: 5, name: 'stairs', symbol: 'stairs', color: '#5f5f5f', glyph: '#fff' },
  { kind: 6, name: 'barrier', symbol: 'barriers-and-gates', color: '#d7191c', glyph: '#111' },
  { kind: 7, name: 'loweredKerb', symbol: 'lowered-curbs', color: '#1a9641', glyph: '#fff' },
  { kind: 8, name: 'raisedKerb', symbol: 'raised-curbs', color: '#c43c39', glyph: '#fff' },
  { kind: 9, name: 'bench', symbol: 'benches', color: '#1a9641', glyph: '#111' },
  { kind: 10, name: 'shelter', symbol: 'shelters', color: '#1a9641', glyph: '#111' },
];

export const CROSSING = 1;
export const BARRIER = 6;
export const RAISED_KERB = 8;

// How well a signal crossing is equipped for blind people: how many of sound, vibration
// and tactile paving the atlas documents. Index = value `q` in the data.
export const CROSSING_QUALITY = [
  { name: 'unknown', color: '#9e9e9e' },
  { name: 'none', color: '#c62828' },
  { name: 'partial', color: '#f9a825' },
  { name: 'good', color: '#2e7d32' },
];

// Signal crossings are stored as numbers.
const CROSSING_ANSWERS = ['unknown', 'yes', 'no', 'other'];
const WHEELCHAIR_ANSWERS = ['unknown', 'yes', 'limited', 'no'];
const KERBS = ['unknown', 'lowered', 'flush', 'raised', 'none'];

// [label, property, unit, words for numbers] per kind of place, for the popup and the export;
// the short names come from the atlas export.
export const PLACE_ROWS = {
  crossing: [
    ['crossing', 'ty'],
    ['sound', 'a', '', CROSSING_ANSWERS],
    ['vibration', 'v', '', CROSSING_ANSWERS],
    ['tactilePaving', 't', '', CROSSING_ANSWERS],
    ['wheelchair', 'w', '', WHEELCHAIR_ANSWERS],
    ['kerb', 'c', '', KERBS],
    ['button', 'b', '', CROSSING_ANSWERS],
    ['island', 'is'],
    ['lit', 'li'],
    ['surface', 'sf'],
  ],
  elevator: [
    ['doorWidth', 'dw', 'cm'],
    ['cabinWidth', 'cw', 'cm'],
    ['cabinLength', 'cl', 'cm'],
    ['wheelchair', 'wc'],
    ['connects', 'cf'],
    ['levels', 'lv'],
    ['speech', 'sp'],
    ['tactileWriting', 'tw'],
    ['access', 'ac'],
    ['operator', 'op'],
    ['recorded', 'dt'],
  ],
  ramp: [
    ['length', 'le', 'cm'],
    ['width', 'wi', 'cm'],
    ['slope', 'sl', '%'],
    ['crossSlope', 'cs', '%'],
    ['connects', 'cn'],
    ['recorded', 'dt'],
  ],
  escalator: [
    ['direction', 'di'],
    ['reversible', 'rv'],
    ['duration', 'du', 's'],
    ['connects', 'cn'],
    ['recorded', 'dt'],
  ],
  stairs: [
    ['steps', 'sc'],
    ['stepHeight', 'sh', 'cm'],
    ['handrailLeft', 'hl'],
    ['handrailRight', 'hr'],
    ['handrailCentre', 'hc'],
    ['bicycleRamp', 'bg'],
    ['connects', 'cn'],
    ['recorded', 'dt'],
  ],
  barrier: [
    ['type', 'bt'],
    ['type', 'gt'],
    ['passageWidth', 'wi', 'm'],
    ['wheelchair', 'wc'],
    ['access', 'ac'],
    ['onFoot', 'ft'],
    ['bicycle', 'bi'],
    ['locked', 'lk'],
    ['openingHours', 'oh'],
  ],
  loweredKerb: [
    ['kerb', 'kb'],
    ['kerbHeight', 'kh', 'cm'],
    ['tactilePaving', 'tp'],
    ['wheelchair', 'wc'],
    ['surface', 'sf'],
  ],
  raisedKerb: [
    ['kerb', 'kb'],
    ['kerbHeight', 'kh', 'cm'],
    ['tactilePaving', 'tp'],
    ['wheelchair', 'wc'],
    ['surface', 'sf'],
  ],
  bench: [
    ['backrest', 'br'],
    ['armrest', 'ar'],
    ['seats', 'se'],
    ['wheelchair', 'wc'],
    ['covered', 'cv'],
    ['lit', 'li'],
    ['material', 'ma'],
    ['surface', 'sf'],
    ['access', 'ac'],
    ['openingHours', 'oh'],
  ],
  shelter: [
    ['type', 'ty'],
    ['bench', 'be'],
    ['bin', 'bi'],
    ['wheelchair', 'wc'],
    ['lit', 'li'],
    ['tactilePaving', 'tp'],
    ['departureBoard', 'db'],
    ['surface', 'sf'],
    ['covered', 'cv'],
    ['openingHours', 'oh'],
  ],
};

export const placeValue = (details, [, property, , words]) =>
  words ? (words[details[property]] ?? 'unknown') : details[property];
