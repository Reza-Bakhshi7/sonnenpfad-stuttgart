// The two search fields. They follow the combobox pattern: the focus stays in the field,
// arrow keys move through the suggestions, Enter takes the marked (or first) one.
import { $, h, icon, isPhone } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { map } from '../map/map.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';
import { bothChosen, setWaypoint, startAtMyLocation, swapWaypoints, waypointLabel } from './waypoints.js';
import { searchPlaces } from './search.js';

const MIN_LETTERS = 3;
const TYPING_PAUSE = 350;

export function setUpFields() {
  const fields = ['start', 'destination'].map(createField);
  $('swap').onclick = swapWaypoints;
  $('search-close').onclick = () => fields.forEach((field) => field.leave());
  const show = () => fields.forEach((field) => field.show());
  on('waypoints', show);
  on('language', () => {
    show();
    for (const id of ['start', 'destination'])
      $(id).placeholder = t(`waypoint.${isPhone() ? 'phone' : 'desktop'}.${id}`);
  });
}

function createField(id, index) {
  const input = $(id);
  const list = $(`${id}-suggestions`);
  let options = [];
  let active = -1;
  let timer = 0;

  const show = () => {
    const waypoint = state.waypoints[index];
    if (waypoint) input.value = waypointLabel(waypoint);
    else if (input.classList.contains('chosen')) input.value = '';
    input.classList.toggle('chosen', Boolean(waypoint));
  };

  const close = () => {
    clearTimeout(timer);
    options = [];
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };

  const leave = () => {
    close();
    input.blur();
    document.body.classList.remove('searching');
  };

  const mark = (next) => {
    active = (next + options.length) % options.length;
    options.forEach(({ element }, i) => element.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', options[active].element.id);
    options[active].element.scrollIntoView({ block: 'nearest' });
  };

  const offer = (entries, message) => {
    active = -1;
    options = entries.map(({ symbol, title, detail, choose }, i) => ({
      choose,
      element: h(
        'div',
        { id: `${id}-option-${i}`, class: 'suggestion', role: 'option', 'aria-selected': 'false' },
        icon(symbol),
        h('span', {}, h('strong', {}, title), detail && h('small', {}, detail)),
      ),
    }));
    for (const { element, choose } of options) {
      element.onpointerdown = (event) => event.preventDefault(); // keeps the focus in the field
      element.onclick = choose;
    }
    list.replaceChildren(
      ...(message ? [h('p', { class: 'suggestion-note' }, message)] : options.map(({ element }) => element)),
    );
    list.hidden = !message && !options.length;
    input.setAttribute('aria-expanded', String(options.length > 0));
  };

  const offerMyLocation = () =>
    offer([
      {
        symbol: 'current-location',
        title: t('waypoint.myLocation'),
        choose: () => {
          leave();
          startAtMyLocation();
        },
      },
    ]);

  const search = async () => {
    const query = input.value.trim();
    if (query.length < MIN_LETTERS) {
      if (!query && index === 0) offerMyLocation();
      else close();
      return;
    }
    let places;
    try {
      const { lng, lat } = map?.getCenter() ?? { lng: 9.18, lat: 48.777 };
      places = await searchPlaces(query, { lang: state.lang, centre: [lng, lat] });
    } catch (error) {
      console.warn(error);
      if (input.value.trim() === query) offer([], t('search.unavailable'));
      return;
    }
    if (input.value.trim() !== query || (document.activeElement !== input && !isPhone())) return;
    offer(
      places.map(({ point, name, area, kind }) => ({
        symbol: kind === 'stop' ? 'bus-stop' : 'map-pin',
        title: name,
        detail: [kind && t(`search.${kind}`), area].filter(Boolean).join(' · '),
        choose: () => {
          leave();
          setWaypoint(index, point, { label: [name, area].filter(Boolean).join(', ') });
          if (!bothChosen() && !isPhone()) map?.flyTo({ center: point, zoom: 15 });
        },
      })),
      places.length ? '' : t('search.nothing'),
    );
  };

  input.oninput = () => {
    clearTimeout(timer);
    if (state.waypoints[index]) {
      const typed = input.value;
      setWaypoint(index, null);
      input.value = typed;
    }
    timer = setTimeout(search, input.value.trim().length < MIN_LETTERS ? 0 : TYPING_PAUSE);
  };
  input.onfocus = () => {
    if (isPhone()) document.body.classList.add('searching');
    if (state.waypoints[index]) input.select();
    else search();
  };
  // Phones blur the field when the keyboard is put away; the suggestions stay readable then.
  input.onblur = () => {
    if (!isPhone()) close();
    show();
  };
  input.onkeydown = (event) => {
    if (event.key === 'Escape') leave();
    else if (event.key === 'Enter') {
      event.preventDefault();
      if (options.length) options[Math.max(active, 0)].choose();
    } else if (options.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      mark(event.key === 'ArrowDown' ? active + 1 : Math.max(active, 0) - 1);
    }
  };
  return { show, leave };
}
