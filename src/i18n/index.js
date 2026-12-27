import { state } from '../state.js';
import { emit } from '../lib/events.js';
import { describe } from '../lib/dom.js';
import { de } from './de.js';
import { en } from './en.js';

export const LANGUAGES = { de, en };

const lookUp = (texts, key) => key.split('.').reduce((node, part) => node?.[part], texts);

// t('directions.title', { count: 3 }) fills in "{count}". A missing text shows its key.
export function t(key, values) {
  const text = lookUp(LANGUAGES[state.lang], key) ?? key;
  if (!values || typeof text !== 'string') return text;
  return text.replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder);
}

// Fills everything marked in the HTML with data-t, data-t-label, data-t-title or
// data-t-placeholder.
export function translatePage(root = document) {
  for (const element of root.querySelectorAll('[data-t]')) element.textContent = t(element.dataset.t);
  for (const element of root.querySelectorAll('[data-t-title]')) element.title = t(element.dataset.tTitle);
  for (const element of root.querySelectorAll('[data-t-placeholder]'))
    element.placeholder = t(element.dataset.tPlaceholder);
  for (const element of root.querySelectorAll('[data-t-label]')) {
    if (element.matches('button')) describe(element, t(element.dataset.tLabel));
    else element.setAttribute('aria-label', t(element.dataset.tLabel));
  }
}

export function setLanguage(lang) {
  state.lang = lang;
  document.documentElement.lang = lang;
  translatePage();
  for (const link of document.querySelectorAll('[data-legal]')) link.hash = lang === 'en' ? 'en' : '';
  // Loads the page without the rest of the address, so the app starts afresh.
  for (const link of document.querySelectorAll('[data-home]')) link.href = lang === 'en' ? '/?lang=en' : '/';
  emit('language');
}

const locale = () => (state.lang === 'en' ? 'en-GB' : 'de-DE');

export const formatNumber = (value, digits = 0) =>
  Number(value).toLocaleString(locale(), { maximumFractionDigits: digits });

// Numbers and units stay on one line.
export const formatPercent = (share) => `${Math.round(share * 100)}\u00a0%`;

export const formatKilometres = (metres) => `${formatNumber(metres / 1000, metres < 10_000 ? 2 : 1)}\u00a0km`;

// For instructions on the way: 5 m steps, kilometres from 1000 m.
export const formatMetres = (metres) =>
  metres >= 1000
    ? `${formatNumber(metres / 1000, 1)}\u00a0km`
    : `${Math.max(5, Math.round(metres / 5) * 5)}\u00a0m`;

export function formatDuration(minutes) {
  if (!Number.isFinite(minutes)) return '–';
  const total = Math.max(1, Math.round(minutes));
  if (total < 60) return `${total}\u00a0min`;
  const rest = total % 60;
  return `${Math.floor(total / 60)} ${t('hours')}${rest ? ` ${rest} min` : ''}`;
}

export const formatDateTime = (time) =>
  new Intl.DateTimeFormat(locale(), {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(time);

// Values of OpenStreetMap tags as they appear in the atlas: "paving_stones", "yes;no", 12.5
export function formatTagValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return formatNumber(value, 2);
  const { tagValues } = LANGUAGES[state.lang];
  const single = (text) => {
    const known = tagValues[text.toLowerCase()];
    if (known) return known;
    if (state.lang === 'en' && /^[a-z_]+$/.test(text))
      return text[0].toUpperCase() + text.slice(1).replaceAll('_', ' ');
    return text;
  };
  return String(value)
    .split(';')
    .map((part) => single(part.trim()))
    .join(' · ');
}
