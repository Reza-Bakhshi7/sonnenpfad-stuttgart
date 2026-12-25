// On phones the panel is a sheet at the bottom of the screen. It has two stages: "plan"
// with the search fields and "result" with the route. The handle opens and closes it.
import { $, isPhone, onLayoutChange } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { state } from '../state.js';

const DRAG = 30; // pixels

export function setSheet({ stage = document.body.dataset.stage, open }) {
  document.body.dataset.stage = stage;
  $('panel').classList.toggle('open', open);
  $('sheet-handle').setAttribute('aria-expanded', String(open));
  if (!open) $('panel').scrollTop = 0;
}

export function setUpSheet() {
  const isOpen = () => $('panel').classList.contains('open');
  on('route', ({ error }) => {
    if (state.route) setSheet({ stage: 'result', open: false });
    else if (error) setSheet({ stage: 'plan', open: true });
  });
  on('waypoints', () => {
    if (!state.waypoints.every(Boolean)) setSheet({ stage: 'plan', open: true });
  });
  $('edit').onclick = () => setSheet({ stage: 'plan', open: true });

  const move = (up) => {
    // Pulling the search fields down brings back an existing route.
    if (!up && document.body.dataset.stage === 'plan' && state.route)
      setSheet({ stage: 'result', open: false });
    else setSheet({ open: up });
  };
  const handle = $('sheet-handle');
  let from = null;
  let dragged = false;
  handle.onpointerdown = (event) => {
    from = event.clientY;
    dragged = false;
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointerup = ({ clientY }) => {
    const distance = clientY - from;
    dragged = Math.abs(distance) > DRAG;
    if (dragged) move(distance < 0);
  };
  handle.onclick = () => {
    if (!dragged) move(!isOpen());
    dragged = false;
  };

  setSheet({ stage: 'plan', open: true });
  setUpMenu();

  // The credits of the map sit on top of whatever covers the lower edge of the screen.
  const covers = [$('panel'), $('pick-bar')];
  const observer = new ResizeObserver(() => {
    const height = Math.max(...covers.map((element) => element.offsetHeight));
    document.body.style.setProperty('--sheet-height', `${height}px`);
  });
  for (const element of covers) observer.observe(element);
}

function setUpMenu() {
  const toggle = $('menu-toggle');
  const menu = $('site-links');
  const show = (open) => {
    menu.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.onclick = () => show(!menu.classList.contains('open'));
  menu.addEventListener('click', () => show(false));
  document.addEventListener('pointerdown', ({ target }) => {
    if (!menu.contains(target) && !toggle.contains(target)) show(false);
  });
  document.addEventListener('keydown', ({ key }) => key === 'Escape' && show(false));
  onLayoutChange(() => show(false));
  // iOS zooms the whole page when two fingers start on the sheet.
  document.addEventListener('gesturestart', (event) => {
    if (isPhone() && !event.target.closest?.('#map')) event.preventDefault();
  });
}
