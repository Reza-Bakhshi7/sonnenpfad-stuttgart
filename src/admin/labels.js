// Readable names for the values in the statistics; unknown ones are shown as they are.
import { PLACE_KINDS } from '../explore/places.js';
import { THEMES } from '../explore/themes.js';
import { de } from '../i18n/de.js';
import { PROFILES } from '../route/options.js';

export const PREFERENCES = ['balanced', 'shade', 'sun'];

const pick = (names, name) => Object.fromEntries(names.map((key) => [key, name(key)]));

export const LABELS = {
  profile: pick(PROFILES, (key) => de.profile[key].name),
  preference: pick(PREFERENCES, (key) => de.preference[key]),
  theme: pick(Object.keys(THEMES), (key) => de.theme[key].name),
  place: Object.fromEntries(PLACE_KINDS.map(({ kind, name }) => [`poi${kind}`, de.place[name]])),
  mode: { route: de.mode.route, explore: de.mode.explore },
  device: { mobile: 'Handy oder Tablet', desktop: 'Computer' },
  lang: { de: 'Deutsch', en: 'Englisch' },
  route_fail: {
    outside: 'Zu weit weg von einem Weg',
    profileBlocked: 'Kein Weg für das Profil',
    disconnected: 'Start und Ziel nicht verbunden',
    same: 'Start und Ziel sind gleich',
    failed: 'Fehler bei der Berechnung',
    modelFailed: 'Fehler bei der Berechnung',
    serverUnavailable: 'Server nicht erreichbar',
  },
  use: {
    'nav start': 'Navigation gestartet',
    'nav arrive': 'Navigation bis zum Ziel',
    'nav reroute': 'Navigation neu berechnet',
    'view3d on': '3D-Ansicht',
    'shade on': 'Schatten auf der Karte',
    'export csv': 'Download als CSV',
    'export geojson': 'Download als GeoJSON',
  },
  security: {
    'login-ok': 'Angemeldet',
    'login-failed': 'Anmeldung fehlgeschlagen',
    'settings-changed': 'Einstellung geändert',
  },
};

export const nameOf = (group, value) => LABELS[group][value] ?? value;
