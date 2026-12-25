// Choosing start or destination on the map: with a click on large screens, on phones by
// moving the map under a cross and confirming.
import { inCity } from '../data/city.js';
import { $, isPhone, setPressed } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { map } from '../map/map.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';
import { hideToast, showToast } from '../ui/toast.js';
import { setWaypoint } from './waypoints.js';

let picking = null;

export const isPicking = () => picking !== null;

export function stopPicking() {
  if (picking === null) return;
  picking = null;
  hideToast();
  update();
}

function update() {
  document.body.classList.toggle('picking', isPicking());
  setPressed($('pick-start'), picking === 0);
  setPressed($('pick-destination'), picking === 1);
  $('pick-bar').hidden = !isPicking() || !isPhone();
  $('pick-cross').hidden = $('pick-bar').hidden;
  if (isPicking()) $('pick-label').textContent = t(picking ? 'pick.moveToDestination' : 'pick.moveToStart');
}

function choose({ lng, lat }) {
  if (!inCity([lng, lat])) {
    showToast(t('pick.outsideCity'));
    return;
  }
  const index = picking;
  stopPicking();
  setWaypoint(index, [lng, lat]);
}

export function setUpPicking() {
  ['pick-start', 'pick-destination'].forEach((id, index) => {
    $(id).onclick = () => {
      if (picking === index) {
        stopPicking();
        return;
      }
      picking = index;
      update();
      if (!isPhone()) showToast(t(index ? 'pick.clickDestination' : 'pick.clickStart'), { lasting: true });
    };
  });
  map.on('click', ({ lngLat }) => {
    if (isPicking() && !isPhone()) choose(lngLat);
  });
  $('pick-confirm').onclick = () => choose(map.getCenter());
  $('pick-cancel').onclick = stopPicking;
  $('toast-close').addEventListener('click', stopPicking);
  document.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape') stopPicking();
  });
  on('mode', () => {
    if (state.mode !== 'route') stopPicking();
  });
}
