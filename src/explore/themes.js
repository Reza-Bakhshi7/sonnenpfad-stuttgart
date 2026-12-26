// Line themes of the explore mode. The order is the column order in data/city/display.
//   key     name of the value in the map features and detail files
//   colors  MapLibre expression for the line colour
//   legend  [colour, label]; labels starting with "@" are translated
// Colours follow the printed maps of the pedestrian atlas.
export const NO_VALUE = '#9aa6ad';

const value = (key) => ['get', key];
const known = (key, colors) => ['case', ['==', ['typeof', value(key)], 'number'], colors, NO_VALUE];
const ramp = (key, ...stops) => known(key, ['interpolate', ['linear'], value(key), ...stops]);

// The theme that shows an attribute of the analysis, if there is one.
export const themeOf = (attribute) =>
  ['surfaceQuality', 'smoothness'].includes(attribute) ? 'surface' : attribute in THEMES ? attribute : null;

export const THEMES = {
  slope: {
    key: 'sl',
    icon: 'trending-up',
    colors: known('sl', ['step', value('sl'), '#3f9b61', 3, '#d7b83f', 6, '#e98437', 10, '#c74646']),
    legend: [
      ['#3f9b61', '0–3 %'],
      ['#d7b83f', '3–6 %'],
      ['#e98437', '6–10 %'],
      ['#c74646', '> 10 %'],
    ],
  },
  surface: {
    key: 'su',
    icon: 'texture',
    colors: ['match', value('su'), 1, '#3f9b61', 2, '#d7b83f', 3, '#c74646', NO_VALUE],
    legend: [
      ['#3f9b61', '@surface.good'],
      ['#d7b83f', '@surface.medium'],
      ['#c74646', '@surface.poor'],
      [NO_VALUE, '@value.unknown'],
    ],
  },
  shadeSummer: {
    key: 'ss',
    icon: 'tree',
    colors: ramp('ss', 0, '#f4d35e', 25, '#9fc8c2', 60, '#4c83a3', 100, '#284b73'),
    legend: [
      ['#f4d35e', '0 %'],
      ['#9fc8c2', '25 %'],
      ['#4c83a3', '60 %'],
      ['#284b73', '100 %'],
      [NO_VALUE, '@value.unknown'],
    ],
  },
  shadeWinter: {
    key: 'sw',
    icon: 'snowflake',
    colors: ramp('sw', 0, '#f4d35e', 25, '#b7cbd0', 60, '#6d8ca8', 100, '#3a506b'),
    legend: [
      ['#f4d35e', '0 %'],
      ['#b7cbd0', '25 %'],
      ['#6d8ca8', '60 %'],
      ['#3a506b', '100 %'],
      [NO_VALUE, '@value.unknown'],
    ],
  },
  utciSummer: {
    key: 'us',
    icon: 'temperature-sun',
    colors: ramp('us', 36.3, '#f2c84b', 37.3, '#ed8b3a', 38.3, '#d84a38', 38.9, '#8e2d3b'),
    legend: [
      ['#f2c84b', '36 °C'],
      ['#ed8b3a', '37 °C'],
      ['#d84a38', '38 °C'],
      ['#8e2d3b', '39 °C'],
      [NO_VALUE, '@value.unknown'],
    ],
  },
  utciWinter: {
    key: 'uw',
    icon: 'temperature-snow',
    colors: ramp('uw', -14.3, '#315a9c', -11, '#5e91c6', -8, '#a8cbe0', -5, '#d9e7e7'),
    legend: [
      ['#315a9c', '−14 °C'],
      ['#5e91c6', '−11 °C'],
      ['#a8cbe0', '−8 °C'],
      ['#d9e7e7', '−5 °C'],
      [NO_VALUE, '@value.unknown'],
    ],
  },
  noise: {
    key: 'n',
    icon: 'volume',
    // The city maps noise from 55 dB upwards; streets without a value are quieter.
    colors: [
      'case',
      ['==', ['typeof', value('n')], 'number'],
      [
        'interpolate',
        ['linear'],
        value('n'),
        55,
        '#7eb26d',
        60,
        '#d5c35b',
        65,
        '#e28b42',
        70,
        '#ce513f',
        78,
        '#7e2945',
      ],
      '#4f9c70',
    ],
    legend: [
      ['#4f9c70', '@noise.quiet'],
      ['#d5c35b', '60–65 dB'],
      ['#e28b42', '65–70 dB'],
      ['#7e2945', '> 70 dB'],
    ],
  },
  wind: {
    key: 'w',
    icon: 'wind',
    colors: ramp('w', 0, '#4f8fbd', 0.33, '#7ab7aa', 0.66, '#e3ad4c', 1, '#c85a42'),
    legend: [
      ['#4f8fbd', '@wind.sheltered'],
      ['#7ab7aa', '@wind.moderate'],
      ['#e3ad4c', '@wind.exposed'],
      ['#c85a42', '@wind.strong'],
    ],
  },
};
