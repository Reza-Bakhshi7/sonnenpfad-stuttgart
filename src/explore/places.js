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
