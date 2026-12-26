// Figures of the city report: 20 topics and the overall ranking for the 23 districts, as in the
// network analysis of the pedestrian atlas (pipeline/export_district_report.py).
//   good  whether a high or a low value is good; missing: neither
export const TOPICS = {
  ranking: { icon: 'flag', good: 'high' },
  slope: { icon: 'trending-up', good: 'low' },
  stairs: { place: 'stairs', good: 'low' },
  surface: { icon: 'texture', good: 'low' },
  barriers: { place: 'barrier', good: 'low' },
  shadeSummer: { icon: 'tree', good: 'low' },
  utciSummer: { icon: 'temperature-sun', good: 'low' },
  shadeWinter: { icon: 'sun' },
  utciWinter: { icon: 'temperature-snow', good: 'low' },
  wind: { icon: 'wind', good: 'low' },
  noise: { icon: 'volume', good: 'low' },
  crossings: { place: 'crossing', good: 'high' },
  audible: { icon: 'volume', good: 'high' },
  tactile: { icon: 'white-cane', good: 'high' },
  vibration: { place: 'crossing', good: 'high' },
  ramps: { place: 'ramp', good: 'high' },
  elevators: { place: 'elevator', good: 'high' },
  escalators: { place: 'escalator', good: 'high' },
  benches: { place: 'bench', good: 'high' },
  shelters: { place: 'shelter', good: 'high' },
  trees: { icon: 'tree', good: 'high' },
};

const CLASSES = 5;
// From good to bad, with a light middle so that the order also shows without red and green.
const JUDGED = ['#17806d', '#7dbf8e', '#f6e08a', '#f0a050', '#c9432f'];
const AMOUNT = ['#e3edf5', '#b4cfe3', '#7eabcd', '#4581b0', '#1d5080'];
const SUN = ['#dfe5ea', '#f7edc0', '#f8d973', '#f3b63c', '#d98a12'];

export const isPath = (report, topic) => topic in report.km;

const sum = (values) => values.reduce((total, value) => total + value, 0);

// Shares in % for paths, objects per km²; or the plain kilometres and numbers.
export function valuesOf(report, topic, relative) {
  if (topic === 'ranking') return report.ranking;
  const path = isPath(report, topic);
  const values = path ? report.km[topic] : report.count[topic];
  if (!relative) return values;
  return values.map((value, i) => (path ? (100 * value) / report.networkKm[i] : value / report.areaKm2[i]));
}

export function cityValue(report, topic, relative) {
  const path = isPath(report, topic);
  const total = sum(path ? report.km[topic] : report.count[topic]);
  if (!relative) return total;
  return path ? (100 * total) / sum(report.networkKm) : total / sum(report.areaKm2);
}

// Five groups of about the same size; equal values share a group.
export const classesOf = (values) =>
  values.map((value) =>
    Math.floor((CLASSES * values.filter((other) => other < value).length) / values.length),
  );

export function colorsOf(topic, relative) {
  const { good } = TOPICS[topic];
  if (!good) return SUN;
  if (!relative && topic !== 'ranking') return AMOUNT;
  return good === 'low' ? JUDGED : JUDGED.toReversed();
}

// 1 for the best district (or the highest value if neither end is good); equal values share a place.
export function placesOf(values, good = 'high') {
  const better = good === 'high' ? (a, b) => a > b : (a, b) => a < b;
  return values.map((value) => 1 + values.filter((other) => better(other, value)).length);
}

// The topics in which a district stands out: among the best or worst five, best and worst first.
export function standOut(report, index, count = 3) {
  const judged = Object.entries(TOPICS)
    .filter(([topic, { good }]) => good && topic !== 'ranking')
    .map(([topic, { good }]) => {
      const values = valuesOf(report, topic, true);
      const shared = values.filter((value) => value === values[index]).length;
      return { topic, place: placesOf(values, good)[index], shared, of: values.length };
    })
    // "None, like most others" is no weakness worth a line.
    .filter(({ shared }) => shared <= 5);
  const strong = judged.filter(({ place }) => place <= 5).sort((a, b) => a.place - b.place);
  const weak = judged.filter(({ place, of }) => place > of - 5).sort((a, b) => b.place - a.place);
  return { strong: strong.slice(0, count), weak: weak.slice(0, count) };
}
