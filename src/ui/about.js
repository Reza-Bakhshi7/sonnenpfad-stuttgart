import { REPOSITORY } from '../config.js';
import { h } from '../lib/dom.js';
import { t } from '../i18n/index.js';
import { version } from '../../package.json';
import { paragraph } from './content.js';

const CC_BY = 'https://creativecommons.org/licenses/by/4.0/';
const DL_DE = 'https://www.govdata.de/dl-de/by-2-0';
const OSM = 'https://www.openstreetmap.org/copyright';

// [what it is used for (key), credit]; the full list is SOURCES_AND_LICENCES.md.
const SOURCES = [
  [
    'network',
    `[© OpenStreetMap contributors](${OSM}), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)`,
  ],
  [
    'terrain',
    `Datenquelle: LGL, [www.lgl-bw.de](https://www.lgl-bw.de/), [dl-de/by-2-0](${DL_DE}) (DGM1, nDOM1, LoD2, DOP20)`,
  ],
  [
    'noise',
    `[Landeshauptstadt Stuttgart](https://opendata.stuttgart.de/de/dataset/laermkartierung), [CC BY 4.0](${CC_BY})`,
  ],
  [
    'districts',
    `[Landeshauptstadt Stuttgart, Stadtmessungsamt](https://opendata.stuttgart.de/dataset/kleinraumige-gliederung), [CC BY 4.0](${CC_BY})`,
  ],
  ['climate', `[Klimaatlas BW der LUBW](https://www.klimaatlas-bw.de/) (2026), [dl-de/by-2-0](${DL_DE})`],
  [
    'access',
    `[MobiData BW / NVBW](https://mobidata-bw.de/dataset/daten-barrierefreiheit), [dl-de/by-2-0](${DL_DE})`,
  ],
  [
    'state',
    `© [BKG](https://www.bkg.bund.de/) (2026) VG25, [CC BY 4.0](${CC_BY}), [Datenquellen](https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg25.pdf)`,
  ],
  [
    'maps',
    `[OpenStreetMap](${OSM}), [OpenFreeMap](https://openfreemap.org/) / [OpenMapTiles](https://www.openmaptiles.org/), [OpenTopoMap](https://opentopomap.org/) (CC BY-SA 3.0), [LGL-BW](https://www.lgl-bw.de/) (2026)`,
  ],
  [
    'weather',
    `[Open-Meteo](https://open-meteo.com/), [MET Norway](https://www.met.no/), [CC BY 4.0](${CC_BY})`,
  ],
  ['search', '[Photon](https://photon.komoot.io/) (komoot)'],
];

export function aboutContent() {
  const list = h(
    'dl',
    { class: 'sources' },
    SOURCES.flatMap(([use, credit]) => [
      h('dt', {}, t(`about.uses.${use}`)),
      h('dd', {}, ...paragraph(credit).childNodes),
    ]),
  );
  return [
    ...t('about.text')
      .split('\n')
      .map((text) => paragraph(text)),
    h('h3', {}, t('about.limitsTitle')),
    paragraph(t('about.limits')),
    h('h3', {}, t('about.sourcesTitle')),
    paragraph(t('about.sources')),
    list,
    h(
      'p',
      { class: 'hint' },
      ...paragraph(
        t('about.more')
          .replace('{version}', version)
          .replace('{licences}', `${REPOSITORY}/blob/main/SOURCES_AND_LICENCES.md`)
          .replace('{repository}', REPOSITORY),
      ).childNodes,
    ),
  ];
}
