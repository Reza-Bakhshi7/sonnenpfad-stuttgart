// The route on the map: blue line, orange pieces that do not fit the profile, and dotted
// lines from the chosen points to the nearest path.
import { toLngLat, toLocal } from '../data/city.js';
import { $, definitionList, h } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { feature, featureCollection } from '../lib/geo.js';
import { fitTo, map } from '../map/map.js';
import { closePopup, openPopup } from '../map/popup.js';
import { state } from '../state.js';
import { formatNumber, formatTagValue, t } from '../i18n/index.js';
import { isPicking } from './pick.js';

const MIN_ACCESS = 3; // metres

let fittedFor = '';

export function setUpRouteLayer() {
  on('route', () => {
    closePopup();
    draw();
    $('fit').hidden = !state.route;
    // New options keep the view, only new points move the map.
    const points = JSON.stringify(state.waypoints.map((waypoint) => waypoint?.point));
    if (!state.route || state.navigating || points === fittedFor) return;
    fittedFor = points;
    fitRoute();
  });
  $('fit').onclick = fitRoute;
  map.on('click', 'route-warning', ({ features, lngLat }) => {
    if (isPicking() || state.mode !== 'route') return;
    openPopup(lngLat, warningCard(state.route.warnings[features[0].properties.warning]));
  });
  const cursor = (name) => () => {
    if (!isPicking()) map.getCanvas().style.cursor = name;
  };
  map.on('mouseenter', 'route-warning', cursor('pointer'));
  map.on('mouseleave', 'route-warning', cursor(''));
  draw();
}

export function fitRoute() {
  if (state.route) fitTo([...state.route.coords.map(toLngLat), ...state.waypoints.map(({ point }) => point)]);
}

function draw() {
  const { route } = state;
  const set = (source, features) => map.getSource(source).setData(featureCollection(features));
  if (!route) {
    set('route', []);
    set('access', []);
    return;
  }
  const line = (coords, properties) => feature('LineString', coords.map(toLngLat), properties);
  set('route', [
    line(route.coords),
    ...route.warnings.map(({ coords }, warning) => line(coords, { warning })),
  ]);
  set(
    'access',
    state.waypoints
      .map(({ point }, i) => [toLocal(point), route.snaps[i]])
      .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > MIN_ACCESS)
      .map((coords) => line(coords)),
  );
}

// Why a piece of the route does not suit the chosen profile.
function warningCard({ reasons, slope, limit, surface, name }) {
  const percent = (value) => `${formatNumber(value, 1)} %`;
  const custom = state.profile === 'custom';
  const rows = {
    steps: () => [t('warning.steps'), t('warning.stepsWhy')],
    escalator: () => [t('warning.escalator'), t('warning.escalatorWhy')],
    poorSurface: () => [
      t('warning.poorSurface'),
      [formatTagValue(surface), t('warning.poorSurfaceWhy')].filter(Boolean).join('. '),
    ],
    wheelchairNo: () => [t('warning.wheelchairNo'), t('warning.wheelchairNoWhy')],
    maxSlope: () => [
      `${t('warning.slope')} ${slope === null ? t('value.unknown') : percent(slope)}`,
      limit ? t('warning.slopeWhy', { limit: percent(limit) }) : t('warning.slopeAvoided'),
    ],
  };
  return h(
    'article',
    { class: 'card' },
    h(
      'h3',
      {},
      custom ? t('warning.titleCustom') : t('warning.title', { profile: t(`profile.${state.profile}.name`) }),
    ),
    name && h('p', { class: 'card-subtitle' }, name),
    definitionList(reasons.filter((reason) => rows[reason]).map((reason) => rows[reason]())),
    h('small', {}, t('warning.note')),
  );
}
