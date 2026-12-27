// "For whom" and "which way": profile, custom requirements and preference.
import { LOW_SUN } from '../config.js';
import { MOBILITY_PROFILES } from '../engine/profiles.js';
import { $, storage } from '../lib/dom.js';
import { on } from '../lib/events.js';
import { state } from '../state.js';
import { t } from '../i18n/index.js';

const SAVED_PROFILE = 'sonnenpfad.profile';
export const PROFILES = [...Object.keys(MOBILITY_PROFILES), 'custom'];
export const PREFERENCES = ['balanced', 'shade', 'sun'];

// Checkbox id -> routing option
const REQUIREMENTS = {
  'avoid-steps': 'avoidSteps',
  'avoid-escalators': 'avoidEscalators',
  'avoid-surface': 'avoidPoorSurface',
  'avoid-wheelchair-no': 'avoidWheelchairNo',
};

const radios = (name) => [...document.querySelectorAll(`input[name="${name}"]`)];
const select = (name, value) => radios(name).forEach((radio) => (radio.checked = radio.value === value));

export const customOptions = () => ({
  ...Object.fromEntries(Object.entries(REQUIREMENTS).map(([id, option]) => [option, $(id).checked])),
  slopeMode: radios('slope').find((radio) => radio.checked).value,
});

export function routeOptions() {
  const options = {
    // Without sun there is nothing to seek or avoid.
    preference: state.sun.altitude > LOW_SUN ? state.preference : 'balanced',
    mobilityProfile: state.profile,
  };
  if (state.profile !== 'custom') return options;
  return { ...options, ...customOptions(), unknownFactor: 0.45, speedMpm: 75, ascentMinutesPer10m: 1 };
}

export function savedProfile() {
  const profile = storage.get(SAVED_PROFILE);
  return Object.hasOwn(MOBILITY_PROFILES, profile ?? '') ? profile : 'standard';
}

// `custom` comes from a shared link: { avoidSteps: true, …, slopeMode: 'uphill' }
export function setUpOptions({ custom = {}, onChange }) {
  for (const link of document.querySelectorAll('[data-home]'))
    link.onclick = () => storage.set(SAVED_PROFILE, null);
  select('profile', state.profile);
  select('preference', state.preference);
  select('slope', custom.slopeMode ?? 'none');
  for (const [id, option] of Object.entries(REQUIREMENTS)) $(id).checked = Boolean(custom[option]);

  const show = () => {
    $('custom-options').hidden = state.profile !== 'custom';
    $('profile-description').textContent = t(`profile.${state.profile}.description`);
  };
  for (const radio of radios('profile'))
    radio.onchange = () => {
      state.profile = radio.value;
      if (state.profile !== 'custom') storage.set(SAVED_PROFILE, state.profile);
      show();
      onChange();
    };
  for (const radio of radios('preference'))
    radio.onchange = () => {
      state.preference = radio.value;
      onChange();
    };
  for (const input of [...radios('slope'), ...Object.keys(REQUIREMENTS).map($)]) input.onchange = onChange;
  // Without sun there is nothing to choose.
  const showPreferences = () => {
    const dark = state.sun.altitude <= LOW_SUN;
    $('preferences').disabled = dark;
    $('preference-hint').hidden = !dark;
  };
  on('time', showPreferences);
  on('language', show);
  show();
  showPreferences();
}
