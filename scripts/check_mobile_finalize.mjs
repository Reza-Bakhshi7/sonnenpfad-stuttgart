import {tr as trBase,OSM_VALUES} from './i18n.mjs';
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {validateStyleMin} from '@maplibre/maplibre-gl-style-spec';
import {createBasemapStyle} from './basemap-style.mjs';
import {durationMetric,singleSelectedGeometry,profileScale,formatWalkDuration} from './route-experience.mjs';
const source=fs.readFileSync(new URL('./app.source.mjs',import.meta.url),'utf8'),mobile=fs.readFileSync(new URL('./mobile-experience.mjs',import.meta.url),'utf8');
assert.deepEqual(durationMetric(183),{text:'3:03',unit:'h:min'});assert.deepEqual(durationMetric(59),{text:'59',unit:'min'});assert.equal(durationMetric(NaN).text,'—');
const a=[[[0,0],[1,0],[1,1],[0,1],[0,0]]],b=[[[3,0],[4,0],[4,1],[3,1],[3,0]]];assert.deepEqual(singleSelectedGeometry({type:'MultiPolygon',coordinates:[a,b]},[3.5,.5]),{type:'Polygon',coordinates:b});
const basin=profileScale([[0,380],[4000,210],[10000,400]]);assert(190/(basin.high-basin.low)>.5);assert(190/(basin.high-basin.low)<.8);
const choose=source.slice(source.indexOf('function chooseMapPoint('),source.indexOf('function installDirectMapPicking('));
let edits=0,routes=0;const elements=new Map(),ctx={tr:(key,vars,language)=>trBase(key,vars,language??ctx.lang),OSM_VALUES,points:[[9.1,48.7],[9.2,48.8]],pick:1,ready:true,stopRoutePreview(){},inPilot:()=>true,finishPickMode(value){ctx.pick=value;},hideToast(){},showToast(){},setCustom(index,p){edits++;ctx.points[index]=p;},calculate(){routes++;},map:{getCenter:()=>({lng:9.21,lat:48.78})},$:id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id);}};
vm.runInNewContext(choose,ctx);const confirm=mobile.slice(mobile.indexOf("$('map-pick-confirm').onclick="),mobile.indexOf("$('map-pick-cancel').onclick="));vm.runInNewContext(confirm,ctx);for(let i=0;i<100;i++)elements.get('map-pick-confirm').onclick();assert.equal(edits,1,'a committed centre pick is consumed once');assert.equal(routes,1);for(let i=0;i<100;i++)vm.runInNewContext('chooseMapPoint([9.3,48.8]);',ctx);assert.equal(edits,1,'incidental map interactions never replace an established route');assert.equal(ctx.pick,null,'picking does not arm the next endpoint');
const style=createBasemapStyle(),terrainCalls=[],layers=[],terrainContext={tr:(key,vars,language)=>trBase(key,vars,language??terrainContext.lang),OSM_VALUES,displayTerrain:null,createTerrainHeightfield:options=>options,location:{href:'https://example.test/'},URL,meta:{bounds:[9.03,48.69,9.32,48.87]},is3D:true,map:{getSource:id=>style.sources[id],addSource:(id,s)=>style.sources[id]=s,getStyle:()=>style,addLayer:layer=>{layers.push(layer);style.layers.push(layer);},setTerrain:t=>terrainCalls.push(t),setLayoutProperty(){}}};
const terrain=source.slice(source.indexOf('function ensureDisplayTerrain(){'),source.indexOf('async function placeDisplayTrees('));vm.runInNewContext(terrain+';ensureDisplayTerrain();',terrainContext);
assert.equal(terrainContext.displayTerrain.zoom,14);assert.equal(style.sources['display-terrain'].maxzoom,14);assert(style.sources['display-terrain'].tiles[0].includes('/{z}/{x}/{y}.png'));assert.equal(terrainCalls.at(-1).source,'display-terrain');assert.equal(terrainCalls.at(-1).exaggeration,1);assert.deepEqual(validateStyleMin(style),[]);
terrainContext.is3D=false;vm.runInNewContext('ensureDisplayTerrain();',terrainContext);assert.equal(terrainCalls.at(-1),null);assert.equal(layers.length,1,'repeated mode switches reuse relief layers');
console.log('Mobile finalization passed: one-shot confirmed picking, stable routes, bounded single-building selection, legible duration, padded linear basin profile and native terrain pyramid/hillshade.');

const routeHandler=source.slice(source.indexOf('function onWorker('),source.indexOf('\npopulate();'));const failureEvents=[],failureContext={tr:(key,vars,language)=>trBase(key,vars,language??failureContext.lang),OSM_VALUES,routeId:1,fallBackToBrowser:error=>error==='serverUnavailable',serverRoutingPending:true,result:null,shortest:null,$:()=>({hidden:false,disabled:true}),map:{getSource:()=>({setData(){}})},fc:x=>x,status:key=>failureEvents.push(key),syncMobileDock(){failureEvents.push('sync:'+failureContext.result.error);}};vm.runInNewContext(routeHandler+';onWorker({data:{type:"route",id:1,result:{error:"disconnected"}}});',failureContext);assert.deepEqual(failureEvents,['sync:disconnected','disconnected']);
failureEvents.length=0;vm.runInNewContext('onWorker({data:{type:"route",id:1,result:{error:"serverUnavailable"}}});',failureContext);assert.deepEqual(failureEvents,[],'an outage shows no error while the browser recomputes');
console.log('Failed routes clear stale mobile result state.');

// The actual result renderer must work after diagnostic-only DOM nodes are removed.
const resultElements=new Map();const element=id=>{if(['snap-note','elevation-scale'].includes(id))throw Error('Removed diagnostic node accessed');if(!resultElements.has(id))resultElements.set(id,{textContent:'',nextElementSibling:{},style:{}});return resultElements.get(id);};
const resultContext={tr:(key,vars,language)=>trBase(key,vars,language??resultContext.lang),OSM_VALUES,result:{minutes:11,length:1000,shade:.7,ascent:20,descent:10},shortest:null,currentSun:{altitude:30},lang:'de',preference:'balanced',durationMetric,document:{body:{classList:{remove(){}}}},finishPickMode(){},effectiveWeather:()=>null,$:element,t:x=>x,renderRouteAssessment(){},renderResultPreference(){},formatWalkDuration};
const resultCode=source.slice(source.indexOf('function showResult(){'),source.indexOf('function fitRoute(){'));vm.runInNewContext(resultCode+';showResult();',resultContext);assert.equal(element('duration').textContent,'11 min');assert.equal(element('duration').nextElementSibling.textContent,'Gehzeit');assert.equal(element('route-type').textContent,'balanced');
resultContext.result.minutes=183;vm.runInNewContext('showResult();',resultContext);assert.equal(element('duration').textContent,'3 Std. 3 min');

// Concise output still discloses relaxed constraints and missing profile data.
const node=()=>({children:[],textContent:'',classList:{add(){}},append(...children){this.children.push(...children);},replaceChildren(){this.children=[];}}),assessmentBox=node();
const assessmentContext={tr:(key,vars,language)=>trBase(key,vars,language??assessmentContext.lang),OSM_VALUES,result:{quality:{surfaceKnown:1,slopeKnown:1,poorSurface:0},criteria:{}},lang:'de',$:id=>id==='route-assessment'?assessmentBox:{value:'wheelchair'},document:{createElement:node},routePoiCounts:()=>({})};
const assessmentCode=source.slice(source.indexOf('function renderRouteAssessment(){'),source.indexOf('function showResult(){'));vm.runInNewContext(assessmentCode+';renderRouteAssessment();',assessmentContext);assert.equal(assessmentBox.hidden,true);
assessmentContext.result.relaxedCriteria=['steps'];assessmentContext.result.quality.surfaceKnown=.2;vm.runInNewContext('renderRouteAssessment();',assessmentContext);assert.equal(assessmentBox.hidden,false);assert(assessmentBox.children.some(child=>child.textContent.includes('erfüllen dein Profil nicht (Treppen)')));assert(assessmentBox.children.some(child=>child.textContent.includes('Angaben zur Eignung fehlen')&&child.textContent.includes('Oberfläche 80 %')));
// A small unknown share is still unknown, never silently suitable.
const noteText=()=>assessmentBox.children.map(child=>child.textContent).join(' ');
assessmentContext.result.relaxedCriteria=[];assessmentContext.result.quality.surfaceKnown=.9;vm.runInNewContext('renderRouteAssessment();',assessmentContext);assert(noteText().includes('Oberfläche 10 %'),noteText());assert(!noteText().includes('Ampeln'));
assessmentContext.result.snapDistances=[90.4,3];vm.runInNewContext('renderRouteAssessment();',assessmentContext);assert(noteText().includes('90 m vom nächsten begehbaren Weg'),noteText());assessmentContext.result.snapDistances=[12,3];
assessmentContext.$=id=>id==='route-assessment'?assessmentBox:{value:'vision'};assessmentContext.result.quality.surfaceKnown=1;vm.runInNewContext('renderRouteAssessment();',assessmentContext);assert(noteText().includes('Ampeln ohne Angaben werden nicht abgewertet'),noteText());
console.log('Concise result UI passed: removed diagnostics, minute/hour formatting and retained constraint warnings.');

// Phones: tapping a path must show its detail card (it was hidden by a stale rule), pinned above the bottom panel.
const phoneCss=fs.readFileSync(new URL('../dist/style.css',import.meta.url),'utf8');
assert(!/\.feature-detail\{display:none/.test(phoneCss)&&!/,\.feature-detail\{display:none/.test(phoneCss),'feature detail hidden on phones');
assert(phoneCss.includes('.feature-detail{position:fixed!important;transform:none!important'),'phone detail card not pinned');
console.log('Phone detail card visible and pinned above the bottom panel.');
// Phones, more map: one-row time bar, no time bar while choosing places, basemap as an icon, wrapping legend.
assert(phoneCss.includes('#mobile-dock>.time-panel:not(.mobile-time-open)>.time-top{display:contents}'),'time bar not one row');
assert(phoneCss.includes('body[data-mobile-step="1"]:not(.has-route):not(.is-exploring) #mobile-dock:has(>.sidebar-body.expanded)>.time-panel{display:none!important}'),'time bar shown while choosing places');
assert(/\.map-tools #basemap\{width:36px!important[^}]*color:transparent!important/.test(phoneCss),'basemap not an icon on phones');
assert(phoneCss.includes('.theme-legend .legend-items{flex-wrap:wrap'),'legend does not wrap');
console.log('Phone map space: one-row time bar, hidden while choosing places, basemap icon, wrapping legend.');
// Phase 2: named profiles on phones, remembered profile (never "custom"), three sheet heights, privacy note.
const appSource=fs.readFileSync(new URL('./app.source.mjs',import.meta.url),'utf8'),mobileSource=fs.readFileSync(new URL('./mobile-experience.mjs',import.meta.url),'utf8');
assert(phoneCss.includes('.sidebar-body .profile-icons button .sr-only{position:static'),'profile names hidden on phones');
assert(appSource.includes("if(profile!=='custom')try{localStorage.setItem('sonnenpfad.profile',profile);}catch{}"),'profile not remembered safely');
assert(/\?query\.get\('profile'\):\[[^\]]+\]\.slice\(0,-1\)\.includes\(savedProfile\)/.test(appSource),'link profile must win over the remembered one');
assert(mobileSource.includes("sheet.classList.add('full')")&&phoneCss.includes('.sidebar-body.expanded.full{max-height:calc(100dvh'),'no full sheet height');
assert(fs.readFileSync(new URL('../dist/datenschutz.html',import.meta.url),'utf8').includes('zuletzt gewählte Mobilitätsprofil'),'privacy page misses the remembered profile');
console.log('Phase 2 phone flow: named profiles, remembered profile, three sheet heights, privacy note.');
// Phase 3: the shade route names the direct route for comparison; the direct route itself does not.
resultContext.result={minutes:14,length:1180,shade:.78,ascent:5,descent:5};resultContext.shortest={minutes:12,length:1000,shade:.4};resultContext.preference='shade';vm.runInNewContext('showResult();',resultContext);
assert.equal(element('route-compare').hidden,false);assert.equal(element('route-compare').textContent,'Direkter Weg: 12 min · 1 km · 40 % im Schatten');
resultContext.preference='balanced';vm.runInNewContext('showResult();',resultContext);assert.equal(element('route-compare').hidden,true);
assert(appSource.includes('function renderResultPreference(shadeActive)')&&phoneCss.includes('.result-pref button[aria-pressed=true]'),'no way-of-walking switch in the phone result');
console.log('Phase 3 result: direct-route comparison and way-of-walking switch.');
// Phase 4: grouped filter menu, quick-pick presets (gradient keeps the grey no-value group), explore panel as a phone bottom sheet.
const plannerSource=fs.readFileSync(new URL('./planner.mjs',import.meta.url),'utf8');
assert(plannerSource.includes("['presetSteep',[{key:'slope',type:'number',op:'gt',value:6,missing:true},{key:'stairs',type:'category',mode:'exclude',codes:['yes'],missing:false}]]"),'steep preset must keep sections without a value');
assert(plannerSource.includes("document.createElement('optgroup')")&&plannerSource.includes('FILTER_GROUPS'),'filter menu not grouped');
assert(phoneCss.includes('.layers-panel{top:auto!important;left:0!important;right:0!important'),'explore panel not a bottom sheet on phones');
assert(!phoneCss.includes('body[data-mobile-step="1"]:not(.has-route) #mobile-dock'),'time bar rule must not hide the explore time bar');
console.log('Phase 4 filters: grouped menu, quick picks, bottom sheet; explore keeps its time bar.');
// iPhone feedback: compact step 1 (half-screen sheet, names in the placeholders) and closed corners under the explore sheet.
assert(phoneCss.includes('body[data-mobile-step="1"]:not(.has-route):not(.is-exploring) #mobile-dock>.sidebar-body.expanded:not(.full){max-height:min(50dvh'),'step 1 sheet not limited');
assert(phoneCss.includes('bottom:calc(var(--mobile-dock-height,0px) - 22px)!important'),'explore sheet corners open');
assert(fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8').includes('data-i-placeholder="searchDestination"')&&trBase('searchStart',{},'de')==='Start: Ort oder Adresse','field names missing in placeholders');
console.log('Phone step 1 compact, explore sheet corners closed.');
// Phone lite: routing only, now, short texts; recalculations keep the camera; search without duplicates.
const liteSource=fs.readFileSync(new URL('./app.source.mjs',import.meta.url),'utf8'),liteCss=fs.readFileSync(new URL('../dist/style.css',import.meta.url),'utf8');
for(const hidden of ['.phone-lite .time-panel','.phone-lite .mode-switch','.phone-lite .map-tools #view','.phone-lite .map-tools #basemap','.phone-lite .map-tools #fit','.phone-lite #elevation-profile','.phone-lite #route-preview','.phone-lite .metrics'])assert(liteCss.includes(hidden),'phone still shows '+hidden);
assert(liteSource.includes("exploreMode=query.get('mode')==='explore'&&!(typeof innerWidth==='number'&&innerWidth<=800)"),'explore mode reachable on phones');
assert(liteSource.includes('fitNewRoute();return;}')&&liteSource.includes('if(key===fitNewRoute.key)return;'),'recalculation must not move the camera');
assert(!liteSource.includes("'= '+"),'no equals sign before durations');
assert(fs.readFileSync(new URL('./mobile-experience.mjs',import.meta.url),'utf8').includes("querySelector('option[value=\"custom\"]')?.remove()"),'custom profile offered on phones');
const kindCode=liteSource.slice(liteSource.indexOf('function placeKind('),liteSource.indexOf('function placeLabel('));const kindContext={};vm.runInNewContext(kindCode,kindContext);
assert.equal(kindContext.placeKind({properties:{osm_key:'highway',osm_value:'bus_stop'}}),'placeStop');assert.equal(kindContext.placeKind({properties:{osm_key:'place',osm_value:'square'}}),'placeSquare');assert.equal(kindContext.placeKind({properties:{osm_key:'natural',osm_value:'water'}}),'');
console.log('Phone lite: routing only, camera kept on recalculation, place kinds in search.');
assert(liteCss.includes('.is-navigating .phone-menu,.is-navigating .phone-menu-panel{display:none!important}'),'phone menu covers the navigation banner');
console.log('Phone menu hidden while navigating.');
assert(fs.readFileSync(new URL('./guide.mjs',import.meta.url),'utf8').includes('Am Handy gibt es nur die Routenplanung.'),'phone guide must point to the computer');
console.log('Phone guide: routing only, computer for the rest.');
// Search: one entry per place, typed street must match the house number, platforms out, Stuttgart first.
{
 const code=liteSource.slice(liteSource.indexOf('function searchNorm('),liteSource.indexOf('function placeLabel('));const c={};vm.runInNewContext(code,c);
 const pt=(name,props)=>({type:'Feature',geometry:{type:'Point',coordinates:[9.18,48.78]},properties:{name,city:'Stuttgart',...props}});
 const hbf=c.refineSearchResults([pt('Hauptbahnhof',{type:'locality',district:'Stuttgart-Mitte'}),pt('Hauptbahnhof (Arnulf-Klett-Platz)',{osm_value:'halt',district:'Stuttgart-Mitte'}),pt('Hauptbahnhof (Arnulf-Klett-Platz)',{osm_value:'tram_stop',district:'Stuttgart-Mitte'}),pt('Hauptbahnhof / Arnulf-Klett-Platz',{osm_value:'bus_stop',district:'Stuttgart-Mitte'})],'Hauptbahnhof');
 assert.equal(hbf.length,1,'one Hauptbahnhof entry');assert.equal(hbf[0].properties.osm_value,'halt');
 const house=c.refineSearchResults([pt('Verein',{street:'Kühornweg',housenumber:'10'}),pt(undefined,{street:'Rosensteinstraße',housenumber:'31',type:'house'}),pt('Teeladen',{street:'Eberhardstraße',housenumber:'31'})],'Rosensteinstr. 31');
 assert.equal(JSON.stringify(house.map(f=>f.properties.street)),'["Rosensteinstraße"]');
 const street=c.refineSearchResults([pt('Tübinger Straße',{type:'street',district:'Stuttgart-Mitte'}),pt('Tübinger Straße',{type:'street',district:'Stuttgart-Mitte'}),pt('Verein',{street:'Hafenbahnstraße',housenumber:'15'})],'Tübinger Straße 15');
 assert.equal(street.length,1);assert.equal(street[0].properties.name,'Tübinger Straße');
 const towns=c.refineSearchResults([pt('Rosensteinstraße',{type:'street',city:'Leinfelden-Echterdingen'}),pt('Rosensteinstraße',{type:'street',district:'Stuttgart-Nord'})],'Rosensteinstraße');
 assert.equal(towns[0].properties.city,'Stuttgart');
 const shops=c.refineSearchResults([pt('Shop',{street:'Tübinger Straße',housenumber:'15',postcode:'70178'}),pt(undefined,{street:'Tübinger Straße',housenumber:'15',postcode:'70178'}),pt('Office',{street:'Tübinger Straße',housenumber:'15',postcode:'70178'})],'Tübinger Straße 15');
 assert.equal(shops.length,1);assert.equal(shops[0].properties.name,undefined,'the plain address wins over businesses in the house');
 const lake=c.refineSearchResults([pt('Johanneskirche',{street:'Gutenbergstraße',housenumber:'11'}),pt('Feuersee',{type:'locality',district:'Stuttgart-West'})],'Feuersee');
 assert.equal(lake[0].properties.name,'Feuersee','exact name before businesses nearby');
 console.log('Search: duplicates merged, house numbers matched to the typed street, Stuttgart first.');
}
// Phone navigation: a symbol per profile, places and tree crowns around a route, nothing extra while walking.
{
 const {displayDemand}=await import('./display-data.mjs');
 const route=displayDemand({zoom:16,route:true}),far=displayDemand({zoom:13,route:true}),explore=displayDemand({zoom:16,route:true,explore:true});
 assert.equal(route.pois,true);assert.equal(route.trees2d,true);assert.equal(far.pois,false);assert.equal(far.trees2d,false);assert.equal(explore.trees2d,false);
 const navSource=fs.readFileSync(new URL('./navigation.mjs',import.meta.url),'utf8'),c={};vm.runInNewContext(navSource.slice(navSource.indexOf('const NAV_PERSON='),navSource.indexOf('function navigationMarker(')),c);
 const icons=['standard','wheelchair','powerWheelchair','walkingAid','vision','stroller'].map(p=>c.navigationIcon(p));
 assert.equal(new Set(icons).size,6,'every profile needs its own symbol');assert.equal(c.navigationIcon('custom'),c.navigationIcon('standard'));
 const css=fs.readFileSync(new URL('../dist/style.css',import.meta.url),'utf8');assert(css.includes('.phone-lite.is-navigating .map-tools,.phone-lite.is-navigating .maplibregl-ctrl-top-right,.phone-lite.is-navigating #mobile-dock'));
 console.log('Phone navigation: six profile symbols, places and tree crowns around the route, clean walking view.');
}
assert(fs.readFileSync(new URL('./navigation.mjs',import.meta.url),'utf8').includes("get('simulation')==='1'"),'navigation simulation missing');
console.log('Navigation simulation available with ?simulation=1.');
{const s=fs.readFileSync(new URL('./navigation.mjs',import.meta.url),'utf8'),c={};vm.runInNewContext(s.slice(s.indexOf('const NAV_PERSON='),s.indexOf('function navigationMarker(')),c);assert(!c.navigationIcon('vision').includes('M25 16 L32 8 L39 16'),'white cane symbol without the direction tip');console.log('White cane symbol without the extra direction tip.');}
{const css=fs.readFileSync(new URL('../dist/style.css',import.meta.url),'utf8'),app=fs.readFileSync(new URL('./app.source.mjs',import.meta.url),'utf8');assert(css.includes('body.is-navigating .map-tools,body.is-navigating .maplibregl-ctrl-top-right,body.is-navigating .time-panel{display:none!important}'),'clean navigation view on larger screens');assert(app.includes("isMobileMap()||document.body.classList.contains('is-navigating')"),'route extras while navigating on larger screens');console.log('Desktop navigation: places, tree crowns, shade and clean view.');}
