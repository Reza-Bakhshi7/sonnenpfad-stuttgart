// What the map currently shows. Modules read from here and announce changes
// with emit(); see lib/events.js for the list of events.
export const state = {
  lang: 'de',
  mode: 'route', // 'route' | 'explore'
  view3d: false,

  city: null, // public/city/manifest.json
  cityBoundary: null, // GeoJSON feature
  stateBoundary: null,

  date: '', // YYYY-MM-DD, local time in Stuttgart
  minutes: 0, // minutes after midnight
  sun: null, // { altitude, azimuth } in degrees
  forecast: null, // weather at the selected time, see weather/weather.js

  waypoints: [null, null], // start and destination: { point: [lon, lat], label, own }
  preference: 'balanced', // 'balanced' | 'shade' | 'sun'
  profile: 'standard',
  route: null,
  directRoute: null, // the shortest route with the same profile, for comparison
  navigating: false,

  theme: 'slope', // a name in explore/themes.js, or 'none'
  placeKinds: new Set(),
  report: false, // the city report is open and colours the districts
};
