// Anonymous usage counts for the statistics page (worker/stats.js): no cookies, no
// coordinates, nothing stored on the device. Off on test hosts and with Do Not Track or
// Global Privacy Control. ?zaehlen=aus switches counting off for this device and stores
// that one choice; ?zaehlen=an removes it again.
import { PRODUCTION_HOSTS } from '../config.js';
import { state } from '../state.js';
import { isPhone, storage } from './dom.js';

const OPT_OUT = 'sonnenpfad.noCount';
const queue = [];
let timer = 0;

export function usageAllowed({ navigator, hostname, optedOut }) {
  return (
    PRODUCTION_HOSTS.includes(hostname) &&
    navigator.doNotTrack !== '1' &&
    navigator.globalPrivacyControl !== true &&
    !optedOut
  );
}

const allowed = () =>
  usageAllowed({ navigator, hostname: location.hostname, optedOut: storage.get(OPT_OUT) === '1' });

export function track(type, value) {
  if (!allowed()) return;
  queue.push({ t: type, v: String(value) });
  clearTimeout(timer);
  if (queue.length >= 15) flush();
  else timer = setTimeout(flush, 2000);
}

function flush() {
  if (!queue.length) return;
  const body = JSON.stringify({ e: queue.splice(0, 20), d: isPhone() ? 'm' : 'd', l: state.lang });
  const type = 'application/json';
  if (navigator.sendBeacon?.('/api/event', new Blob([body], { type }))) return;
  fetch('/api/event', {
    method: 'POST',
    body,
    keepalive: true,
    credentials: 'omit',
    headers: { 'Content-Type': type },
  }).catch(() => {});
}

// Returns 'aus' or 'an' if the address contained the switch.
export function applyCountSwitch() {
  const url = new URL(location.href);
  const choice = url.searchParams.get('zaehlen');
  if (choice !== 'aus' && choice !== 'an') return null;
  if (!storage.set(OPT_OUT, choice === 'aus' ? '1' : null)) return null;
  url.searchParams.delete('zaehlen');
  history.replaceState(null, '', url);
  return choice;
}

export function flushOnLeave() {
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
  });
}
