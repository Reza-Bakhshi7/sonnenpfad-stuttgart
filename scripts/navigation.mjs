import {tr} from './i18n.mjs';
// Turn-by-turn directions and live navigation along the calculated route (local metric coordinates).
import {routeMeasure} from './route-experience.mjs';
const bearingOf=(a,b)=>(Math.atan2(b[0]-a[0],b[1]-a[1])*180/Math.PI+360)%360;
const turnAngle=(incoming,outgoing)=>((outgoing-incoming+540)%360)-180;
function pointAt(measure,distance){
 const {coords,cumulative,total}=measure,d=Math.max(0,Math.min(total,distance));
 let i=1;while(i<cumulative.length-1&&cumulative[i]<d)i++;
 const span=cumulative[i]-cumulative[i-1]||1,f=(d-cumulative[i-1])/span,a=coords[i-1],b=coords[i];
 return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
}
export function routeBearingAt(measure,distance,look=12){return bearingOf(pointAt(measure,distance-look/2),pointAt(measure,distance+look));}
export function turnKind(angle){
 const size=Math.abs(angle),side=angle>0?'Right':'Left';
 if(size<35)return null;if(size<60)return 'slight'+side;if(size<135)return side.toLowerCase();if(size<165)return 'sharp'+side;return 'uturn';
}
// One maneuver per real change of direction; vertices of a gently curving path never count.
export function routeManeuvers(coords,{look=15,merge=12}={}){
 const measure=routeMeasure(coords),found=[];
 if(measure.total<1)return [];
 for(let i=1;i<coords.length-1;i++){
  const at=measure.cumulative[i];if(at<look/2||measure.total-at<look/2)continue;
  const angle=turnAngle(bearingOf(pointAt(measure,at-look),coords[i]),bearingOf(coords[i],pointAt(measure,at+look))),kind=turnKind(angle);
  if(!kind)continue;
  const last=found.at(-1);
  if(last&&at-last.at<merge){if(Math.abs(angle)>Math.abs(last.angle))Object.assign(last,{at,angle,kind,point:coords[i]});continue;}
  found.push({at,angle,kind,point:coords[i]});
 }
 found.push({at:measure.total,angle:0,kind:'arrive',point:coords.at(-1)});
 return found;
}
// Nearest point of the route; `along` is the travelled distance, `distance` the offset from the route.
export function locateOnRoute(measure,p,hint=0){
 const {coords,cumulative}=measure;let best={distance:Infinity,along:0,index:0};
 for(let i=1;i<coords.length;i++){
  const a=coords[i-1],b=coords[i],dx=b[0]-a[0],dy=b[1]-a[1],den=dx*dx+dy*dy,t=den?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den)):0;
  const distance=Math.hypot(p[0]-(a[0]+t*dx),p[1]-(a[1]+t*dy)),along=cumulative[i-1]+t*Math.sqrt(den);
  // Prefer the part ahead of the last known position where a route passes itself.
  const score=distance+(along<hint-25?15:0);
  if(score<best.distance+(best.along<hint-25?15:0))best={distance,along,index:i};
 }
 return best;
}
const TURN_ARROWS={left:'↰',right:'↱',slightLeft:'↖',slightRight:'↗',sharpLeft:'⤺',sharpRight:'⤻',uturn:'⮌',arrive:'⚑',straight:'↑'};
export function maneuverText(kind,language='de'){
 const de=language==='de';
 return ({left:tr('turnLeft'),right:tr('turnRight'),slightLeft:tr('keepSlightlyLeft'),slightRight:tr('keepSlightlyRight'),
  sharpLeft:tr('turnSharpLeft'),sharpRight:tr('turnSharpRight'),uturn:tr('turnAround'),arrive:tr('arriveAtDestination'),straight:tr('continueStraight')})[kind];
}
function formatMetres(metres){return metres>=1000?(metres/1000).toLocaleString(lang,{maximumFractionDigits:1})+' km':Math.max(5,Math.round(metres/5)*5)+' m';}

function renderDirections(){
 const box=$('directions'),list=$('directions-list');if(!box||!list)return;
 list.replaceChildren();if(!result?.coords?.length||result.error){box.hidden=true;return;}
 const maneuvers=routeManeuvers(result.coords);let previous=0;
 const head=document.createElement('li');head.innerHTML='<i>↑</i><span></span>';head.querySelector('span').textContent=tr('startWalking');list.append(head);
 for(const item of maneuvers){const row=document.createElement('li');row.innerHTML='<i></i><span></span><small></small>';row.querySelector('i').textContent=TURN_ARROWS[item.kind];row.querySelector('span').textContent=maneuverText(item.kind,lang);row.querySelector('small').textContent=(tr('after'))+formatMetres(item.at-previous);previous=item.at;list.append(row);}
 $('directions-title').textContent=tr('directionsTitle',{count:maneuvers.length});box.hidden=false;
 $('navigate').hidden=!navigator.geolocation;$('navigate').textContent=tr('startNavigation');
 const mobile=$('mobile-navigate');if(mobile){mobile.hidden=!navigator.geolocation;mobile.textContent=tr('go');}
}

let nav=null;
// Navigation symbols seen from above, pointing up (= walking direction): one per mobility profile.
const NAV_PERSON=(y=0,tip=true)=>`<g transform="translate(0 ${y})">${tip?'<path d="M25 16 L32 8 L39 16 Z" fill="#1a5fd0" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>':''}<ellipse cx="32" cy="38" rx="17" ry="9" fill="#1a5fd0" stroke="#fff" stroke-width="3"/><ellipse cx="18" cy="38" rx="4" ry="6" fill="#0c4fb3"/><ellipse cx="46" cy="38" rx="4" ry="6" fill="#0c4fb3"/><circle cx="32" cy="35" r="8" fill="#3b2b24" stroke="#fff" stroke-width="2.5"/></g>`;
const NAV_CHAIR='<rect x="22" y="11" width="20" height="4" rx="2" fill="#7b8491"/><circle cx="20" cy="12" r="3" fill="#2b2f36"/><circle cx="44" cy="12" r="3" fill="#2b2f36"/><rect x="7" y="22" width="8" height="30" rx="3.5" fill="#2b2f36"/><rect x="9.5" y="25" width="2" height="24" rx="1" fill="#8a929c"/><rect x="49" y="22" width="8" height="30" rx="3.5" fill="#2b2f36"/><rect x="52" y="25" width="2" height="24" rx="1" fill="#8a929c"/><rect x="17" y="23" width="30" height="28" rx="5" fill="#1a5fd0" stroke="#fff" stroke-width="2.5"/><rect x="23" y="14" width="7" height="15" rx="3" fill="#0c4fb3"/><rect x="34" y="14" width="7" height="15" rx="3" fill="#0c4fb3"/><rect x="17" y="47" width="30" height="6" rx="3" fill="#0c4fb3"/><rect x="18" y="52" width="4" height="7" rx="2" fill="#2b2f36"/><rect x="42" y="52" width="4" height="7" rx="2" fill="#2b2f36"/><ellipse cx="32" cy="41" rx="11" ry="6" fill="#5aa2ff"/><circle cx="32" cy="39" r="6.5" fill="#3b2b24" stroke="#fff" stroke-width="2"/>';
const NAV_ICONS={
 arrow:'<path d="M32 4 L10 56 L32 44 Z" fill="#5aa2ff"/><path d="M32 4 L54 56 L32 44 Z" fill="#1a5fd0"/><path d="M32 4 L54 56 L32 44 L10 56 Z" fill="none" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"/>',
 wheelchair:NAV_CHAIR,
 powerWheelchair:NAV_CHAIR+'<rect x="22" y="57" width="20" height="6" rx="2" fill="#f2b233" stroke="#fff" stroke-width="1.5"/><circle cx="45" cy="30" r="2.6" fill="#f2b233"/>',
 walkingAid:'<rect x="14" y="9" width="6" height="9" rx="2" fill="#2b2f36"/><rect x="44" y="9" width="6" height="9" rx="2" fill="#2b2f36"/><rect x="14" y="36" width="6" height="9" rx="2" fill="#2b2f36"/><rect x="44" y="36" width="6" height="9" rx="2" fill="#2b2f36"/><path d="M19 48 L19 18 Q19 12 25 12 L39 12 Q45 12 45 18 L45 48" fill="none" stroke="#7b8491" stroke-width="3.5" stroke-linecap="round"/><rect x="23" y="22" width="18" height="12" rx="3" fill="#aab2bc" stroke="#fff" stroke-width="1.5"/><ellipse cx="32" cy="55" rx="14" ry="6.5" fill="#1a5fd0" stroke="#fff" stroke-width="2.5"/><circle cx="32" cy="54" r="6" fill="#3b2b24" stroke="#fff" stroke-width="2"/>',
 vision:NAV_PERSON(8,false)+'<path d="M45 44 L28 6" stroke="#2b2f36" stroke-width="5.5" stroke-linecap="round"/><path d="M45 44 L28 6" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M31 12 L28 6" stroke="#e24b4a" stroke-width="3" stroke-linecap="round"/><path d="M10 10 Q28 -3 46 6" fill="none" stroke="#e24b4a" stroke-width="2" stroke-dasharray="3 3"/>',
 stroller:'<rect x="13" y="9" width="5" height="9" rx="2" fill="#2b2f36"/><rect x="46" y="9" width="5" height="9" rx="2" fill="#2b2f36"/><rect x="13" y="33" width="5" height="9" rx="2" fill="#2b2f36"/><rect x="46" y="33" width="5" height="9" rx="2" fill="#2b2f36"/><rect x="18" y="6" width="28" height="36" rx="10" fill="#cfe2ff" stroke="#fff" stroke-width="2.5"/><path d="M18 24 L46 24 L46 32 Q46 42 36 42 L28 42 Q18 42 18 32 Z" fill="#1a5fd0"/><path d="M19 29 H45 M20 35 H44" stroke="#5aa2ff" stroke-width="1.2"/><path d="M21 44 V48 H43 V44" fill="none" stroke="#2b2f36" stroke-width="3" stroke-linecap="round"/><ellipse cx="32" cy="56" rx="13" ry="6" fill="#0c4fb3" stroke="#fff" stroke-width="2.5"/><circle cx="32" cy="55" r="5.5" fill="#3b2b24" stroke="#fff" stroke-width="2"/>'
};
function navigationIcon(profile){return NAV_ICONS[profile]||NAV_ICONS.arrow;}
function navigationMarker(){const el=document.createElement('div');el.className='nav-position nav-icon';el.innerHTML=`<svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">${navigationIcon($('mobility-profile')?.value)}</svg>`;return new maplibregl.Marker({element:el,rotationAlignment:'map'});}
function setNavBanner({arrow='↑',instruction='',remaining='',reroute=false}){$('nav-turn').textContent=arrow;$('nav-instruction').textContent=instruction;$('nav-remaining').textContent=remaining;$('nav-reroute').hidden=!reroute;}
function startNavigation(){
 if(!result?.coords?.length||result.error||!navigator.geolocation||!map)return;
 stopRoutePreview(false);featurePopup?.remove();track('nav','start');
 nav={measure:routeMeasure(result.coords),maneuvers:routeManeuvers(result.coords),along:0,off:0,marker:navigationMarker(),lock:null,arrived:false,watch:null,rerouting:false};
 document.body.classList.add('is-navigating');$('nav-banner').hidden=false;$('sidebar-body').classList.remove('expanded');$('panel-toggle').setAttribute('aria-expanded','false');
 $('nav-stop').textContent=tr('end');$('nav-reroute').textContent=tr('recalculate');
 setNavBanner({arrow:'⌖',instruction:tr('findingYourLocation')});
 navigator.wakeLock?.request('screen').then(lock=>{if(nav)nav.lock=lock;else lock.release();}).catch(()=>{});
 // ?simulation=1: a virtual walk along the route (about three times walking speed) instead of GPS, for tests and demonstrations anywhere.
 if(new URLSearchParams(location.search).get('simulation')==='1'){nav.sim=true;nav.simAlong=0;document.body.classList.add('nav-simulation');$('nav-banner').dataset.simulation=tr('navSimulation');
  const step=()=>{if(!nav?.sim)return;nav.simAlong=Math.min(nav.measure.total,nav.simAlong+4);const p=ll(pointAt(nav.measure,nav.simAlong));onNavigationPosition({coords:{longitude:p[0],latitude:p[1],accuracy:5,heading:routeBearingAt(nav.measure,nav.simAlong),speed:1.3}});if(nav&&nav.simAlong>=nav.measure.total)clearInterval(nav.watch);};
  nav.watch=setInterval(step,1000);step();}
 else nav.watch=navigator.geolocation.watchPosition(onNavigationPosition,()=>setNavBanner({arrow:'!',instruction:tr('navNeedsLocation')}),{enableHighAccuracy:true,maximumAge:2000,timeout:20000});
 if(!isMobileMap()){nav.autoShade=!shadeOverlay;routeExtrasChanged();}
 syncMobileDock();
}
function stopNavigation(){
 if(!nav)return;const desktopShade=!isMobileMap()&&nav.autoShade;if(nav.sim)clearInterval(nav.watch);else navigator.geolocation.clearWatch(nav.watch);document.body.classList.remove('nav-simulation');nav.marker.remove();nav.lock?.release?.().catch?.(()=>{});nav=null;
 document.body.classList.remove('is-navigating');$('nav-banner').hidden=true;map?.easeTo({bearing:0,duration:400});if(!isMobileMap()){if(desktopShade&&shadeOverlay)setShadeOverlay(false);routeExtrasChanged();}syncMobileDock();
}
function onNavigationPosition(position){
 if(!nav)return;const p=[position.coords.longitude,position.coords.latitude],here=local(p),place=locateOnRoute(nav.measure,here,nav.along),de=lang==='de';
 nav.marker.setLngLat(p).addTo(map);
 if(nav.rerouting)return;
 nav.off=place.distance>35?nav.off+1:0;if(place.distance<=35)nav.along=Math.max(nav.along-10,place.along);
 const heading=Number.isFinite(position.coords.heading)&&position.coords.speed>.6?position.coords.heading:routeBearingAt(nav.measure,nav.along);
 nav.marker.setRotation(heading);map.easeTo({center:p,zoom:Math.max(map.getZoom(),17.5),bearing:heading,duration:900,essential:true});
 // Real-time shade follows the clock while walking (every two minutes).
 if(typeof shadeOverlayActive==='function'&&shadeOverlayActive()&&Date.now()-(nav.shadeAt||0)>120000){nav.shadeAt=Date.now();const now=berlinParts(new Date());$('date').value=dateNow();$('time').value=Math.min(1439,+now.hour*60+ +now.minute);updateImmediateSun();requestShade(false,{silent:true});}
 const remaining=Math.max(0,nav.measure.total-nav.along),minutes=Number.isFinite(result?.minutes)&&nav.measure.total?Math.max(1,Math.round(result.minutes*remaining/nav.measure.total)):null,summary=`${formatMetres(remaining)}${minutes?' · '+formatWalkDuration(minutes,lang):''}`;
 if(nav.off>=2){setNavBanner({arrow:'!',instruction:tr('youLeftTheRoute'),remaining:summary,reroute:true});return;}
 if(remaining<20){if(!nav.arrived)track('nav','arrive');nav.arrived=true;setNavBanner({arrow:'⚑',instruction:tr('youHaveArrived'),remaining:''});return;}
 const next=nav.maneuvers.find(item=>item.at>nav.along+3)||nav.maneuvers.at(-1),distance=next.at-nav.along;
 setNavBanner({arrow:TURN_ARROWS[distance>150&&next.kind!=='arrive'?'straight':next.kind],instruction:distance>150&&next.kind!=='arrive'?`${maneuverText('straight',lang)} · ${formatMetres(distance)}`:`In ${formatMetres(distance)}: ${maneuverText(next.kind,lang)}`,remaining:summary});
}
function rerouteNavigation(){
 if(!nav)return;track('nav','reroute');navigator.geolocation.getCurrentPosition(position=>{if(!nav)return;const p=[position.coords.longitude,position.coords.latitude];if(!inPilot(p)){showToast('outsideLocation');return;}nav.rerouting=true;setNavBanner({arrow:'⟳',instruction:tr('recalculating')});setCustom(0,p,tr('myLocation'));calculate();},()=>setNavBanner({arrow:'!',instruction:t('locationFail'),reroute:true}),{enableHighAccuracy:true,timeout:15000,maximumAge:5000});
}
// A new route while navigating (reroute or changed settings) continues the navigation on it.
function navigationRouteChanged(){
 if(!nav)return;if(!result?.coords?.length||result.error){nav.rerouting=false;setNavBanner({arrow:'!',instruction:t(result?.error||'modelFailed'),reroute:true});return;}
 Object.assign(nav,{measure:routeMeasure(result.coords),maneuvers:routeManeuvers(result.coords),along:0,off:0,rerouting:false});
}
function setupNavigation(){
 $('navigate').onclick=startNavigation;$('nav-stop').onclick=stopNavigation;$('nav-reroute').onclick=rerouteNavigation;
 const mobile=$('mobile-navigate');if(mobile)mobile.onclick=startNavigation;
}
