// Place search with Photon (OpenStreetMap data, hosted by komoot).
import { PLACE_SEARCH_API } from '../config.js';

const STUTTGART = '9.03,48.69,9.32,48.87';
const MAX_QUERY = 200;
const SHOWN = 6;

// Photon returns every pole of a stop and every car park; people look for the place itself.
const EXCLUDED = [
  '!railway:platform',
  '!railway:subway_entrance',
  '!highway:platform',
  '!public_transport:platform',
  '!public_transport:stop_position',
  '!amenity:car_sharing',
  '!amenity:vending_machine',
  '!amenity:parking_entrance',
  '!advertising:board',
  '!:board',
];
const STOPS = [
  'station',
  'halt',
  'stop',
  'stop_position',
  'platform',
  'bus_stop',
  'tram_stop',
  'subway_entrance',
];

export const normalize = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/str\.(?=\s|$)/g, 'strasse')
    .replace(/\(.*?\)|\s\/\s.*$/g, '')
    .replace(/[^a-z0-9äöü]+/g, ' ')
    .trim();

const compact = (text) =>
  String(text ?? '')
    .replace(/\s/g, '')
    .toLowerCase();

// "Königstr. 5a, Stuttgart" -> { street: 'königstrasse', number: '5a' }
export function parseQuery(text) {
  const address = String(text)
    .replace(/,?\s*stuttgart\s*$/i, '')
    .trim();
  const [, street, number] = address.match(/^(.*?\D)\s*(\d+\s?[a-z]?)$/i) ?? [];
  return street
    ? { street: normalize(street), number: compact(number) }
    : { street: normalize(address), number: '' };
}

const plainName = (text) => normalize(text).replace(/^stuttgart /, '');

function rank({ properties: p }, typed) {
  const elsewhere = p.city === 'Stuttgart' ? 0 : 6;
  if (typed.number) return (p.housenumber ? 0 : 4) + (p.name ? 1 : 0) + elsewhere;
  const otherName = plainName(p.name) === typed.street ? 0 : 3;
  const kind = STOPS.includes(p.osm_value) ? 0 : ['street', 'locality', 'district'].includes(p.type) ? 1 : 2;
  return otherName + kind + elsewhere;
}

// Best match first, one entry per place.
export function refineResults(features, query) {
  const typed = parseQuery(query);
  let found = features.filter(({ geometry }) => geometry?.type === 'Point');
  if (typed.number) {
    // The last letters may be missing or abbreviated ("Königstr").
    const beginning = typed.street.slice(0, Math.max(4, typed.street.length - 2));
    const inStreet = ({ properties: p }) => normalize(p.street || p.name).startsWith(beginning);
    const exact = found.filter((f) => inStreet(f) && compact(f.properties.housenumber) === typed.number);
    found = exact.length ? exact : found.filter((f) => inStreet(f) && !f.properties.housenumber);
  }
  const places = new Map();
  for (const feature of found) {
    const p = feature.properties;
    const key =
      typed.number && p.housenumber
        ? [normalize(p.street), p.housenumber, p.postcode]
        : [plainName(p.name || p.street), p.housenumber, p.district || p.locality || p.city];
    const best = places.get(key.join('|'));
    if (!best || rank(feature, typed) < rank(best, typed)) places.set(key.join('|'), feature);
  }
  return [...places.values()].sort((a, b) => rank(a, typed) - rank(b, typed)).slice(0, SHOWN);
}

// Several results may share a name (stop, square, street), so the kind is shown with them.
export function placeKind({ osm_value: value, type }) {
  if (STOPS.includes(value)) return 'stop';
  if (value === 'square' || (value === 'pedestrian' && type !== 'street')) return 'square';
  if (type === 'street') return 'street';
  return value === 'park' ? 'park' : null;
}

export function describePlace({ geometry, properties: p }) {
  const address = !p.name && p.street && p.housenumber;
  const name = p.name || (address ? `${p.street} ${p.housenumber}` : p.street || p.city);
  const words = (...parts) => parts.filter(Boolean).join(' ');
  const street = !address && p.street !== name && words(p.street, p.housenumber);
  const area = [street, words(p.postcode, p.city)].filter(Boolean).join(', ');
  return { point: geometry.coordinates, name, area, kind: placeKind(p) };
}

const cache = new Map();

export async function searchPlaces(query, { lang, centre }) {
  const text = query.trim().slice(0, MAX_QUERY);
  const key = `${lang}:${text.toLowerCase()}`;
  if (cache.has(key)) return cache.get(key);

  const ask = async (words) => {
    const url = new URL(PLACE_SEARCH_API);
    url.search = new URLSearchParams([
      ['q', /stuttgart/i.test(words) ? words : `${words} Stuttgart`],
      ['limit', 15],
      ['lang', lang],
      ['bbox', STUTTGART],
      ['lon', centre[0].toFixed(3)],
      ['lat', centre[1].toFixed(3)],
      ...EXCLUDED.map((tag) => ['osm_tag', tag]),
    ]);
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Place search: ${response.status}`);
    return refineResults((await response.json()).features ?? [], words);
  };

  let found = await ask(text);
  // OpenStreetMap does not know every house number; the street is the next best answer.
  if (parseQuery(text).number && !found.some(({ properties }) => properties.housenumber))
    found = await ask(text.replace(/\s*\d+\s?[a-z]?\s*(,?\s*stuttgart)?\s*$/i, ''));
  const places = found.map(describePlace).filter(({ name }) => name);
  cache.set(key, places);
  return places;
}
