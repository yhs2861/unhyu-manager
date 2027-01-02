import {topScheduleShip,type Ship} from './model';
import type {PilotRow} from './pilot';
import {matchCallTimes,type DatedTime} from './pilotMatch';
const value=(d:string|undefined,t:string|undefined):DatedTime|null=>d&&t&&/^\d{4}-\d\d-\d\d$/.test(d)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)?{date:d,time:t}:null;
const key=(v:DatedTime)=>v.date+'T'+v.time;
// TOP remains the displayed schedule. Official POB is a reference, never copied into TOP ETA/ETB/ETD.
export function compareTopSchedule(ship:Ship,date:string,rows:PilotRow[]){
 const schedule=topScheduleShip(ship,date);
 const times=matchCallTimes(schedule,date,rows),eta=value(schedule.etaDate,schedule.etaTime);
 const reasons:string[]=[];
 if(times.berthConflict)reasons.push('선석 차이');
 if(times.delayed)reasons.push('입항일 변경');
 if(times.ambiguous)reasons.push('도선예보 복수 후보');
 if(times.officialIn){
  const incoming=times.officialIn;
  if(!incoming.time)reasons.push('입항 도선시간 미정');
  else if(eta&&key(eta)!==key(incoming))reasons.push('TOP 도선 예정과 차이');
  else if(times.berth&&key(incoming)>key(times.berth))reasons.push('TOP 접안 예정 이후 입항 도선');
  else if(!eta&&!times.berth)reasons.push('TOP 입항·접안시간 미정');
 }
 if(times.officialOut){const outgoing=times.officialOut;
  if(!outgoing.time)reasons.push('출항 도선시간 미정');
  else if(times.leave&&(outgoing.date!==times.leave.date||key(outgoing)>key(times.leave)))reasons.push('TOP 이안 예정과 차이');
  else if(!times.leave)reasons.push('TOP 이안시간 미정');
 }
 return {eta,berth:times.berth,leave:times.leave,officialIn:times.officialIn,officialOut:times.officialOut,officialBerth:times.officialBerth,reasons:[...new Set(reasons)]};
}
