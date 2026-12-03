// Anonymous usage counts for the admin dashboard (services/platform.mjs): no cookies, nothing stored on
// the device, no coordinates. Only on the production hosts and never with Do Not Track / Global Privacy Control.
// A device can opt out with ?zaehlen=aus (undo: ?zaehlen=an); only then one flag is kept in its localStorage.
const USAGE_HOSTS=new Set(['sonnenpfad-stuttgart.de','www.sonnenpfad-stuttgart.de','sonnenpfad-stuttgart.mohammadreza-bakhshi.workers.dev']);
export function usageAllowed(environment=globalThis){
 const nav=environment.navigator||{},host=environment.location?.hostname||'';
 let optedOut=false;try{optedOut=environment.localStorage?.getItem('sonnenpfad.noCount')==='1';}catch{}
 return USAGE_HOSTS.has(host)&&nav.doNotTrack!=='1'&&nav.globalPrivacyControl!==true&&!optedOut;
}
// ?zaehlen=aus|an switches counting off or on for this device and is removed from the address again.
export function applyCountSwitch(environment=globalThis){
 const url=new URL(environment.location.href),value=url.searchParams.get('zaehlen');if(value!=='aus'&&value!=='an')return null;
 try{if(value==='aus')environment.localStorage.setItem('sonnenpfad.noCount','1');else environment.localStorage.removeItem('sonnenpfad.noCount');}catch{return null;}
 url.searchParams.delete('zaehlen');environment.history?.replaceState(null,'',url);return value==='aus'?'countOff':'countOn';
}
// Districts are reported, never points: a route start counts for its district only.
export function districtAt(point,boundaries){
 const inside=(p,ring)=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
 for(const item of boundaries?.features||[]){if(item.properties?.level!=='district')continue;if(item.geometry.coordinates.some(polygon=>inside(point,polygon[0])&&!polygon.slice(1).some(ring=>inside(point,ring))))return item.properties.id;}
 return null;
}
const usageQueue=[];let usageTimer=0;
function track(type,value){
 if(!usageAllowed())return;
 usageQueue.push({t:type,v:String(value)});clearTimeout(usageTimer);
 if(usageQueue.length>=15)flushUsage();else usageTimer=setTimeout(flushUsage,2000);
}
function flushUsage(){
 if(!usageQueue.length)return;
 const body=JSON.stringify({e:usageQueue.splice(0,20),d:isMobileMap()?'m':'d',l:lang});
 try{if(navigator.sendBeacon?.('/api/event',new Blob([body],{type:'application/json'})))return;}catch{}
 fetch('/api/event',{method:'POST',body,keepalive:true,credentials:'omit',headers:{'Content-Type':'application/json'}}).catch(()=>{});
}
if(typeof document!=='undefined'){const switched=applyCountSwitch();if(switched)setTimeout(()=>showToast(switched),1500);addEventListener('pagehide',flushUsage);addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushUsage();});}
