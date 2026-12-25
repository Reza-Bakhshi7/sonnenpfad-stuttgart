import { badgeVars } from '../explore/place-symbols.js';
import { CROSSING_QUALITY, PLACE_KINDS } from '../explore/places.js';
import { THEMES } from '../explore/themes.js';
import { h, icon, isPhone } from '../lib/dom.js';
import { t } from '../i18n/index.js';
import { PROFILES } from '../route/options.js';
import { button, dot, paragraph, textButton } from './content.js';

export const PROFILE_ICONS = {
  standard: 'walk',
  wheelchair: 'wheelchair',
  powerWheelchair: 'power-wheelchair',
  walkingAid: 'cane',
  vision: 'white-cane',
  stroller: 'baby-carriage',
  custom: 'adjustments',
};

const parts = () => ({
  pick: button('map-pin'),
  swap: button('arrows-up-down'),
  locate: button('current-location'),
  shade: button('shade'),
  fit: button('maximize'),
  layers: button('stack-2'),
  menu: button('menu-2'),
  edit: button('pencil'),
  view3d: textButton('3D'),
  now: textButton(t('time.now')),
  start: textButton(t('navigation.start')),
  startShort: textButton(t('navigation.startShort')),
  preview: textButton(t('preview.start')),
  share: textButton(t('share.button')),
  route: dot('#1a73e8'),
  warning: dot('#f28c28'),
  a: h('span', { class: 'pin pin-a' }, 'A'),
  b: h('span', { class: 'pin pin-b' }, 'B'),
});

const definitions = (rows) =>
  h(
    'dl',
    { class: 'symbols' },
    rows.flatMap(([symbol, name, text]) => [h('dt', {}, symbol, name), h('dd', {}, text)]),
  );

const profiles = (names) =>
  definitions(
    names.map((name) => [
      icon(PROFILE_ICONS[name]),
      t(`profile.${name}.name`),
      t(`profile.${name}.description`),
    ]),
  );

const LISTS = {
  profiles: () => profiles(PROFILES),
  phoneProfiles: () => profiles(PROFILES.filter((name) => name !== 'custom')),
  themes: () =>
    definitions(
      Object.entries(THEMES).map(([name, theme]) => [
        icon(theme.icon),
        t(`theme.${name}.name`),
        t(`theme.${name}.help`),
      ]),
    ),
  crossings: () =>
    definitions(
      CROSSING_QUALITY.toReversed().map(({ name, color }) => [
        dot(color),
        t(`crossing.${name}.name`),
        t(`crossing.${name}.rule`),
      ]),
    ),
  places: () =>
    h(
      'ul',
      { class: 'place-names' },
      PLACE_KINDS.map(({ name, symbol, color, glyph }) =>
        h(
          'li',
          {},
          h('span', {
            class: 'place-symbol',
            vars: badgeVars({ color, glyph, symbol }),
          }),
          t(`place.${name}`),
        ),
      ),
    ),
};

// Chapters come from the language files: { title, items: [{ title, text, list? }] }
export function guideContent() {
  const chapters = t(isPhone() ? 'guide.phone' : 'guide.desktop');
  return [
    paragraph(t('guide.intro')),
    ...chapters.map(({ title, items }, i) =>
      h(
        'details',
        { open: i === 0 },
        h('summary', {}, title),
        items
          .map((item) => [
            h('h3', {}, item.title),
            ...item.text.split('\n').map((text) => paragraph(text, parts())),
            item.list && LISTS[item.list](),
          ])
          .flat(),
      ),
    ),
  ];
}
