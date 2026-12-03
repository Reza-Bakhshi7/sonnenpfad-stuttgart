import {tr} from './i18n.mjs';
// Mobile map gestures never edit endpoints. Choosing a point is a separate,
// explicit centre-and-confirm transaction, cancelled after one committed point.
function isMobileMap(){return innerWidth<=800;}
function syncMapInteraction(){
 document.body.classList.toggle('is-picking',pick!==null);
 const bar=$('map-pick-bar');if(bar){bar.hidden=pick===null||!isMobileMap();$('map-pick-label').textContent=tr(pick===0?'pickBarStart':'pickBarEnd');}
 if(map){map.getCanvas().style.cursor=pick!==null&&!isMobileMap()?'crosshair':exploreMode?'default':'';}
}
// Map buttons the open route sheet would cover are hidden (and so not focusable) instead of lying half under it.
function hideCoveredMapTools(mobile,dock){const limit=mobile?dock.getBoundingClientRect().top-6:Infinity;for(const element of document.querySelectorAll('.map-tools>button,.maplibregl-ctrl-top-right .maplibregl-ctrl')){element.style.visibility='';if(element.getBoundingClientRect().bottom>limit)element.style.visibility='hidden';}}
function syncMobileDock(){
 const mobile=isMobileMap(),dock=$('mobile-dock'),sheet=$('sidebar-body'),time=document.querySelector('.time-panel'),controls=$('preview-controls');
 if(!dock)return;
 if(mobile){if(time.parentElement!==dock)dock.prepend(time);if(sheet.parentElement!==dock)dock.append(sheet);
  const slot=previewState?$('mobile-preview-slot'):$('preview-controls-home');if(controls.parentElement!==slot)slot.append(controls);
 }else{if(time.parentElement!==mobileTimeHome.parentElement)mobileTimeHome.after(time);if(sheet.parentElement!==mobileSheetHome.parentElement)mobileSheetHome.after(sheet);if(controls.parentElement!==$('preview-controls-home'))$('preview-controls-home').append(controls);const profile=$('elevation-profile');if(profile.parentElement!==$('profile-home'))$('profile-home').append(profile);}
 if(mobile&&result&&!result.error){if($('result').previousElementSibling)$('journey-panel').prepend($('result'));}else if(mobileResultHome&&$('result').previousSibling!==mobileResultHome)mobileResultHome.after($('result'));
 if(mobile){const profile=$('elevation-profile'),slot=previewState?$('mobile-preview-slot'):$('profile-home');if(profile.parentElement!==slot)slot.append(profile);}
 document.body.classList.toggle('has-route',Boolean(result&&!result.error));document.body.classList.toggle('preview-active',Boolean(previewState));
 const summary=$('mobile-route-summary');if(summary){summary.hidden=!result||Boolean(result.error);if(result&&!result.error){$('mobile-route-time').textContent=formatWalkDuration(result.minutes,lang);$('mobile-route-distance').textContent=(result.length/1000).toLocaleString(lang,{maximumFractionDigits:2})+' km';}}
 if(mobile)$('panel-toggle').lastElementChild.textContent=result&&!result.error?(document.body.classList.contains('route-editing')?(tr('editRoute')):t('yourRoute')):t('planRoute');
 if(mobile){const height=Math.ceil(dock.getBoundingClientRect().height);document.documentElement.style.setProperty('--mobile-dock-height',`${height}px`);}
 hideCoveredMapTools(mobile,dock);
 syncMapInteraction();
}
let mobileTimeHome=null,mobileSheetHome=null,mobileResultHome=null;
function setupMobileExperience(){
 const time=document.querySelector('.time-panel'),sheet=$('sidebar-body');mobileTimeHome=document.createComment('time-home');time.before(mobileTimeHome);mobileSheetHome=document.createComment('sheet-home');sheet.before(mobileSheetHome);
 mobileResultHome=document.createComment('result-home');$('result').before(mobileResultHome);
 const dock=document.createElement('div');dock.id='mobile-dock';dock.setAttribute('role','region');dock.dataset.iAria='plannerPanel';dock.setAttribute('aria-label',tr('plannerPanel'));document.body.append(dock);
 const summary=document.createElement('div');summary.id='mobile-route-summary';summary.hidden=true;summary.innerHTML='<strong id="mobile-route-time"></strong><span id="mobile-route-distance"></span><button id="mobile-edit-route" type="button" aria-label="Start oder Ziel bearbeiten">✎</button>';$('panel-toggle').after(summary);
 $('mobile-edit-route').onclick=()=>{stopRoutePreview(false);document.body.classList.add('route-editing');sheet.classList.add('expanded');$('panel-toggle').setAttribute('aria-expanded','true');requestAnimationFrame(()=>{sheet.scrollTop=0;syncMobileDock();});};
 const slot=document.createElement('div');slot.id='mobile-preview-slot';summary.after(slot);
 const toggle=document.createElement('button');toggle.id='mobile-weather-toggle';toggle.type='button';toggle.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';toggle.setAttribute('aria-expanded','false');time.querySelector('.time-top').append(toggle);
 toggle.onclick=()=>{const open=time.classList.toggle('mobile-time-open');toggle.setAttribute('aria-expanded',String(open));syncMobileDock();};
 $('map-pick-confirm').onclick=()=>{if(pick===null||!map)return;const c=map.getCenter();chooseMapPoint([c.lng,c.lat],{forcedIndex:pick});};$('map-pick-cancel').onclick=()=>{finishPickMode(null);hideToast();document.body.classList.remove('route-editing');syncMobileDock();};
 $('panel-toggle').addEventListener('click',()=>requestAnimationFrame(()=>{if(!sheet.classList.contains('expanded')){sheet.classList.remove('full');if(pick===null)document.body.classList.remove('route-editing');}syncMobileDock();}));
 // Drag only the handle, never the scrollable contents or map. All sheet
 // positions have the same DOM; no duplicated state or intercepted map taps.
 let start=null,lastDrag=-Infinity;const handle=$('panel-toggle');handle.style.touchAction='none';handle.addEventListener('pointerdown',e=>{if(!isMobileMap())return;start=e.clientY;handle.setPointerCapture(e.pointerId);});handle.addEventListener('pointerup',e=>{if(start===null)return;const delta=e.clientY-start;start=null;if(Math.abs(delta)>30){lastDrag=performance.now();
  // Three heights: closed, open (up to 64 % of the screen), full; each drag moves one step.
  if(delta<0){if(sheet.classList.contains('expanded'))sheet.classList.add('full');sheet.classList.add('expanded');}else if(sheet.classList.contains('full'))sheet.classList.remove('full');else sheet.classList.remove('expanded');
  handle.setAttribute('aria-expanded',String(sheet.classList.contains('expanded')));requestAnimationFrame(syncMobileDock);}});handle.addEventListener('pointercancel',()=>start=null);handle.addEventListener('click',e=>{if(performance.now()-lastDrag<500){e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
 if(globalThis.ResizeObserver){new ResizeObserver(()=>requestAnimationFrame(syncMobileDock)).observe(dock);}
 setupMobileSteps();
 if(isMobileMap())setupPhoneLite();
 if(new URLSearchParams(location.search).get('validierung')==='1')setupShadeCapture();
 window.addEventListener('resize',syncMobileDock);document.addEventListener('keydown',e=>{if(e.key==='Escape'){finishPickMode(null);hideToast();}if(e.key==='Control')document.body.classList.add('map-camera-key');});document.addEventListener('keyup',e=>{if(e.key==='Control')document.body.classList.remove('map-camera-key');});window.addEventListener('blur',()=>document.body.classList.remove('map-camera-key'));
 syncMobileDock();
}

// Mobile journey in three steps (1 where, 2 how, 3 route); the map stays visible above the sheet.
let mobileStep=1;
function mobileStepAllowed(step){return step===1||(step===2&&points.every(Boolean))||(step===3&&Boolean(result&&!result.error));}
function renderMobileSteps(){
 document.body.dataset.mobileStep=String(mobileStep);const de=lang==='de';
 const labels=[tr('stepWhere'),tr('stepHow'),tr('stepRoute')];
 document.querySelectorAll('#mobile-steps [data-step]').forEach(button=>{const step=+button.dataset.step;button.querySelector('span').textContent=labels[step-1];button.disabled=!mobileStepAllowed(step);button.setAttribute('aria-current',step===mobileStep?'step':'false');});
 const next=$('mobile-next');if(next){next.disabled=!points.every(Boolean);next.textContent=tr('nextHowWouldYouLike');}
 const back=$('mobile-back');if(back)back.textContent=tr('changeStartAndDestination');
 const here=$('use-location');if(here)here.textContent=tr('useMyLocationAsStart');
}
function setMobileStep(step,{open=true}={}){
 if(!mobileStepAllowed(step))step=points.every(Boolean)?2:1;mobileStep=step;renderMobileSteps();
 if(open&&isMobileMap()&&!document.body.classList.contains('is-navigating')){$('sidebar-body').classList.add('expanded');$('panel-toggle').setAttribute('aria-expanded','true');$('sidebar-body').scrollTop=0;}
 requestAnimationFrame(syncMobileDock);
}
function setupMobileSteps(){
 const panel=$('journey-panel');if(!panel||$('mobile-steps'))return;
 const steps=document.createElement('nav');steps.id='mobile-steps';steps.className='mobile-steps';steps.setAttribute('aria-label','Schritte');
 steps.innerHTML='<button type="button" data-step="1"><b>1</b><span></span></button><button type="button" data-step="2"><b>2</b><span></span></button><button type="button" data-step="3"><b>3</b><span></span></button>';
 panel.prepend(steps);steps.querySelectorAll('[data-step]').forEach(button=>button.onclick=()=>setMobileStep(+button.dataset.step));
 const journey=panel.querySelector('.journey'),here=document.createElement('button');here.type='button';here.id='use-location';here.className='mobile-only text-button';here.onclick=()=>$('locate').click();journey.querySelector('#pick-hint').before(here);
 const next=document.createElement('button');next.type='button';next.id='mobile-next';next.className='primary mobile-only';next.onclick=()=>setMobileStep(2);journey.append(next);
 const back=document.createElement('button');back.type='button';back.id='mobile-back';back.className='text-button mobile-only';back.onclick=()=>setMobileStep(1);panel.querySelector('.preferences').prepend(back);
 const go=document.createElement('button');go.type='button';go.id='mobile-navigate';go.hidden=true;$('mobile-edit-route').before(go);
 $('mobile-edit-route').addEventListener('click',()=>setMobileStep(1));
 renderMobileSteps();
 if(isMobileMap()&&!points.every(Boolean))setMobileStep(1);
}

// Phone: one job only, from here to there for me, now. Explore, 3D, time, basemaps and extra figures stay on the computer;
// the header goes into a small menu, the start defaults to the own location and the custom profile is left out.
function setupPhoneLite(){
 if($('phone-menu'))return;
 document.body.classList.add('phone-lite');
 $('origin').dataset.iPlaceholder='searchStartPhone';$('destination').dataset.iPlaceholder='searchDestinationPhone';
 $('origin').placeholder=tr('searchStartPhone');$('destination').placeholder=tr('searchDestinationPhone');
 $('mobility-profile').querySelector('option[value="custom"]')?.remove();
 const button=document.createElement('button');button.type='button';button.id='phone-menu';button.className='phone-menu';button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','phone-menu-panel');
 button.innerHTML='<span class="brandmark" aria-hidden="true">S<span>•</span></span><span class="phone-menu-lines" aria-hidden="true"></span>';
 const panel=document.createElement('div');panel.id='phone-menu-panel';panel.className='phone-menu-panel';panel.hidden=true;
 const item=(text,action)=>{const entry=document.createElement('button');entry.type='button';entry.textContent=text;entry.onclick=()=>{close();action();};return entry;};
 const close=()=>{panel.hidden=true;button.setAttribute('aria-expanded','false');};
 const render=()=>{button.setAttribute('aria-label',tr('menu'));panel.replaceChildren(
  item(tr('otherLanguage'),()=>{$('language').click();render();}),
  item(t('guide'),()=>$('guide').click()),item(t('about'),()=>$('about').click()),
  ...[...document.querySelectorAll('.mobile-legal a')].map(link=>{const copy=link.cloneNode(true);copy.removeAttribute('data-i');copy.onclick=close;return copy;}));};
 button.onclick=()=>{render();panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden));};
 document.addEventListener('click',event=>{if(!panel.hidden&&!panel.contains(event.target)&&!button.contains(event.target))close();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape')close();});
 $('map').parentElement.append(button,panel);
 // Pinching outside the map must not zoom the whole page (iOS Safari).
 document.addEventListener('gesturestart',event=>{if(!event.target.closest?.('.maplibregl-canvas-container'))event.preventDefault();});
}

// Shade validation on site (?validierung=1): one tap records time, position, GPS accuracy and what you see.
// The model is not shown, so the observation stays blind. Points stay on this device until exported as CSV
// (evaluated with scripts/shade-validation.mjs).
function setupShadeCapture(){
 if($('shade-capture'))return;
 const KEY='sonnenpfad.shadeObservations',read=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'[]');}catch{return [];}},write=list=>{try{localStorage.setItem(KEY,JSON.stringify(list));}catch{}};
 const box=document.createElement('section');box.id='shade-capture';box.className='shade-capture';box.setAttribute('aria-label',tr('obsTitle'));
 box.innerHTML='<strong></strong><div class="shade-capture-buttons"><button type="button" data-obs="sun"></button><button type="button" data-obs="half"></button><button type="button" data-obs="shade"></button></div><p role="status" aria-live="polite"></p><div class="shade-capture-tools"><button type="button" data-act="undo"></button><button type="button" data-act="export"></button></div>';
 const say=text=>{box.querySelector('p').textContent=text;},render=()=>{box.querySelector('strong').textContent=tr('obsTitle')+' · '+tr('obsCount',{count:read().length});for(const [k,label] of [['sun','obsSun'],['half','obsHalf'],['shade','obsShade']])box.querySelector(`[data-obs="${k}"]`).textContent=tr(label);box.querySelector('[data-act="undo"]').textContent=tr('obsUndo');box.querySelector('[data-act="export"]').textContent=tr('obsExport');};
 for(const button of box.querySelectorAll('[data-obs]'))button.onclick=()=>{
  if(!navigator.geolocation){say(t('locationFail'));return;}say(tr('obsWaiting'));
  navigator.geolocation.getCurrentPosition(pos=>{const accuracy=Math.round(pos.coords.accuracy);if(accuracy>25){say(tr('obsInaccurate',{accuracy}));return;}
   const list=read();list.push({time:new Date().toISOString(),lat:+pos.coords.latitude.toFixed(6),lon:+pos.coords.longitude.toFixed(6),accuracy_m:accuracy,observation:button.dataset.obs});write(list);render();say(tr('obsSaved',{accuracy}));},
   ()=>say(t('locationFail')),{enableHighAccuracy:true,timeout:20000,maximumAge:0});};
 box.querySelector('[data-act="undo"]').onclick=()=>{const list=read();list.pop();write(list);render();};
 box.querySelector('[data-act="export"]').onclick=async()=>{const rows=read();if(!rows.length)return;const csv=['time,lat,lon,accuracy_m,observation,note',...rows.map(r=>[r.time,r.lat,r.lon,r.accuracy_m,r.observation,''].join(','))].join('\n');
  const file=new File([csv],`schatten-beobachtungen-${new Date().toISOString().slice(0,10)}.csv`,{type:'text/csv'});
  try{if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]});return;}}catch{}
  const link=document.createElement('a');link.href=URL.createObjectURL(file);link.download=file.name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),2000);};
 $('map').parentElement.append(box);render();
}
