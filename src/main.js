import './styles/main.css';
import { GPUInitializationError } from 'maplibre-gl';
import { loadCity } from './data/city.js';
import { setUpAnalysis } from './explore/analysis.js';
import { setUpAnalysisPanel } from './explore/analysis-panel.js';
import { setUpDetails } from './explore/details.js';
import { openTab, setUpExplore } from './explore/panel.js';
import { setUpReport } from './explore/report.js';
import { LANGUAGES, setLanguage, t } from './i18n/index.js';
import { $ } from './lib/dom.js';
import { applyCountSwitch, flushOnLeave } from './lib/usage.js';
import { setUpDisplay } from './map/display.js';
import { createMap, map } from './map/map.js';
import { setUpShade } from './map/shade.js';
import { setUpDirections } from './route/directions.js';
import { setUpFields } from './route/fields.js';
import { setUpNavigation } from './route/navigation.js';
import { savedProfile, setUpOptions } from './route/options.js';
import { setUpPicking } from './route/pick.js';
import { setUpPreview } from './route/preview.js';
import { setUpProfileChart } from './route/profile-chart.js';
import { setUpResult } from './route/result.js';
import { setUpRouteLayer } from './route/route-layer.js';
import { recalculate, setUpRouter } from './route/router.js';
import { readAddress, setUpSharing } from './route/share.js';
import { setUpPins } from './route/waypoints.js';
import { state } from './state.js';
import { setUpDialogs } from './ui/dialogs.js';
import { setUpSheet } from './ui/sheet.js';
import { setUpTime, turnSunDial } from './ui/time.js';
import { showToast } from './ui/toast.js';
import { setUpUsageEvents } from './usage-events.js';
import { setUpWeather } from './weather/weather.js';

// A page opened before a release asks for files that no longer exist.
addEventListener('vite:preloadError', () => navigator.onLine && location.reload());

const address = readAddress(location.search);
Object.assign(state, {
  lang: address.lang,
  mode: address.mode,
  preference: address.preference ?? state.preference,
  profile: address.profile ?? savedProfile(),
  theme: address.theme ?? state.theme,
  placeKinds: new Set(address.placeKinds),
  waypoints: address.points.map((point) => point && { point, label: null, own: false }),
});

// Everything that works without the map.
setUpTime(address);
setUpOptions({
  custom: address.custom,
  onChange: recalculate,
});
setUpFields();
setUpExplore();
setUpAnalysisPanel();
setUpDirections();
setUpSharing();
setUpDialogs();
setUpSheet();
setUpWeather();
$('toast-close').onclick = () => ($('toast').hidden = true);
for (const button of document.querySelectorAll('.language-switch'))
  button.onclick = () => setLanguage(state.lang === 'de' ? 'en' : 'de');
setLanguage(state.lang in LANGUAGES ? state.lang : 'de');

const counting = applyCountSwitch();
if (counting) showToast(t(counting === 'aus' ? 'usage.off' : 'usage.on'));
flushOnLeave();

start().catch((error) => {
  console.error(error);
  $('cover-text').textContent = t(error instanceof GPUInitializationError ? 'cover.noWebGl' : 'cover.failed');
  $('cover').classList.add('failed');
});

async function start() {
  await loadCity();
  await createMap();
  map.on('rotate', () => turnSunDial(-map.getBearing()));

  setUpPins();
  setUpPicking();
  setUpResult();
  setUpProfileChart();
  setUpRouteLayer();
  setUpDisplay();
  setUpShade();
  setUpPreview();
  setUpNavigation();
  setUpDetails();
  setUpUsageEvents();
  setUpRouter();
  $('cover').hidden = true;
  document.body.classList.add('ready');

  if (new URLSearchParams(location.search).get('validierung') === '1')
    import('./survey/shade-survey.js').then(({ setUpSurvey }) => setUpSurvey());
  await setUpAnalysis();
  if (setUpReport()) openTab('report');
}
