import {topScheduleShip,type Ship} from './model';
import type {PilotRow} from './pilot';
import {matchCallTimes,type DatedTime} from './pilotMatch';
const value=(d:string|undefined,t:string|undefined):DatedTime|null=>d&&t&&/^\d{4}-\d\d-\d\d$/.test(d)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)?{date:d,time:t}:null;
const key=(v:DatedTime)=>v.date+'T'+v.time;
// Only established discrepancies are shown. Missing/ambiguous data is not a disagreement.
// TOP ETA (pilot time) and ETB are separate events; do not compare official POB to ETB.
export function compareTopSchedule(ship:Ship,date:string,rows:PilotRow[]){
 const schedule=topScheduleShip(ship,date);
 const times=matchCallTimes(schedule,date,rows),eta=value(schedule.etaDate,schedule.etaTime);
 const incoming=times.officialIn,outgoing=times.officialOut;
 const berthDifference=times.berthConflict&&schedule.berth>=4;
 const incomingDifference=!!(eta&&incoming?.time&&key(eta)!==key(incoming));
 // An outbound pilot may board before ETD; a later pilot time means the
 // departure cannot follow the TOP schedule. Do not flag an ordinary earlier POB.
 const outgoingDifference=!!(times.leave&&outgoing?.time&&key(outgoing)>key(times.leave));
 const reasons:string[]=[];
 if(berthDifference)reasons.push('선석 차이');
 if(incomingDifference)reasons.push('TOP 도선 예정과 차이');
 if(outgoingDifference)reasons.push('TOP 이안 예정과 차이');
 return {eta,berth:times.berth,leave:times.leave,officialIn:incoming,officialOut:outgoing,officialBerth:times.officialBerth,berthDifference,incomingDifference,outgoingDifference,reasons};
}
