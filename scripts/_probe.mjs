import {requestProfileV1} from './profile-routing-v1.mjs';
import {PROFILE_V2_API} from './route-experience.mjs';
const [a,b]=[[9.1677,48.7780],[9.1819,48.7757]];
const cases=[['dez 13:00','2026-12-03T12:00:00Z',false],['jul 13:00','2026-07-15T11:00:00Z',true],['jul 17:00','2026-07-15T15:00:00Z',true]];
for(const [name,iso,leafOn] of cases)for(const sw of [1,0.25,0.05]){
 const row=[];
 for(const preference of ['balanced','shade','sun']){
  try{const {data}=await requestProfileV1(a,b,{preference,mobilityProfile:'standard',solarWeight:sw},{baseURL:PROFILE_V2_API,preview:false,iso,leafOn,allowRelaxation:true,fetchImpl:fetch});
   const p=data.properties;row.push(`${preference}: ${Math.round(p.length_m??p.distance_m??0)}m shade=${(p.shade_share??p.shade??NaN)}`);}catch(e){row.push(preference+': ERR '+e.message.slice(0,80));}
 }
 console.log(name,'sw',sw,'|',row.join(' | '));
}
