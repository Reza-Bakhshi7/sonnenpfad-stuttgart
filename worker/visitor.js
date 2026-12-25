// What a request tells about its visitor, as coarse as possible.

// Half of an IPv6 address changes every day, only the first half names the connection.
export function networkOf(request) {
  const address = request.headers.get('CF-Connecting-IP') ?? '';
  if (!address.includes(':')) return address;
  const [start, end] = address.split('::').map((part) => (part ? part.split(':') : []));
  const groups = end ? [...start, ...Array(8 - start.length - end.length).fill('0'), ...end] : start;
  return groups.slice(0, 4).join(':');
}

const BROWSERS = [
  ['Edge', /Edg\//],
  ['Opera', /OPR\//],
  ['Firefox', /Firefox\//],
  ['Chrome', /Chrome\/|CriOS\//],
  ['Safari', /Safari\//],
];
const SYSTEMS = [
  ['Android', /Android/],
  ['iOS', /iPhone|iPad|iPod/],
  ['Windows', /Windows/],
  ['macOS', /Mac OS X/],
  ['Linux', /Linux/],
];

export function describeBrowser(userAgent) {
  const find = (list) => list.find(([, pattern]) => pattern.test(userAgent))?.[0] ?? 'Other';
  return {
    browser: find(BROWSERS),
    system: find(SYSTEMS),
    isBot: /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(userAgent),
  };
}
