import type {Ship} from './model';
import type {PilotRow} from './pilot';
import {normalizeName} from './nameEvidence';
import {dayOffset} from './topGrid';
export type DatedTime={date:string;time:string};
const unique=(a:PilotRow[]):PilotRow|null=>{const v=[...new Map(a.map(r=>[r.date+':'+r.berth+':'+r.pob,r])).values()];return v.length===1?v[0]:null;};
const timeOf=(p:PilotRow|null):DatedTime|null=>p?{date:p.date,time:p.pob??''}:null;
// Official POB/berth/date have precedence. TOP remains the source of cargo and estimated ETB/ETD.
// If more than one official call could match, do not attach another vessel's cargo to it.
export function matchCallTimes(ship:Ship,date:string,rows:PilotRow[]){
 const related=rows.filter(r=>normalizeName(r.name)===normalizeName(ship.name)&&r.date>=dayOffset(date,-6)&&r.date<=dayOffset(date,6));
 const dated=(d:string|undefined,t:string|undefined):DatedTime|null=>d&&t&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t)?{date:d,time:t}:null;
 const topBerth=dated(ship.etbDate,ship.etbTime),topDeparture=dated(ship.etdDate,ship.etdTime);
 const activeArrival=(r:PilotRow)=>!related.some(o=>o.berth===r.berth&&o.direction==='out'&&o.date<date&&(o.date>r.date||o.date===r.date&&(!o.pob||!r.pob||o.pob>=r.pob)));
 // A call may be delayed; only use a future arrival within two days of the selected TOP slot/ETB.
 const inbound=related.filter(r=>r.direction==='in'&&activeArrival(r)&&r.date<=dayOffset(date,2)&&r.date>=dayOffset(ship.etbDate||date,-6));
 const sameBerth=inbound.filter(r=>r.berth===ship.berth);
 const candidates=sameBerth.length?sameBerth:inbound;
 const anchor=ship.etbDate||date;
 const score=(r:PilotRow)=>Math.abs(Date.parse(r.date)-Date.parse(anchor));
 const ranked=[...candidates].sort((a,b)=>score(a)-score(b));
 const nearest=ranked[0]?ranked.filter(r=>score(r)===score(ranked[0])):[];
 const arrival=unique(nearest);
 const berthCandidates=arrival?[arrival.berth]:[...new Set(related.filter(r=>r.direction==='out'&&r.date===date).map(r=>r.berth))];
 const officialBerth=berthCandidates.length===1?berthCandidates[0]:null;
 const selectedBerth=officialBerth??ship.berth;
 const scoped=related.filter(r=>r.berth===selectedBerth);
 const nextIn=scoped.filter(r=>r.direction==='in'&&r.date>(arrival?.date??date)).map(r=>r.date).sort()[0];
 const out=scoped.filter(r=>r.direction==='out'&&r.date>=date&&(!arrival||r.date>=arrival.date)&&(!nextIn||r.date<nextIn)&&(r.date===date||!!arrival||ship.previousDayPlanned||ship.priorDay));
 const firstOut=out.map(r=>r.date).sort()[0];const departure=firstOut?unique(out.filter(r=>r.date===firstOut)):null;
 const officialIn=timeOf(arrival),officialOut=timeOf(departure),storedPilot=dated(date,ship.pilot);
 const berth=ship.berthTime?dated(date,ship.berthTime):topBerth&&topBerth.date<=date&&topBerth.date>=dayOffset(date,-6)&&(!topDeparture||topDeparture.date>=date)?topBerth:null;
 const leave=ship.departure?dated(date,ship.departure):topDeparture&&topDeparture.date>=date&&topDeparture.date<=dayOffset(date,6)?topDeparture:null;
 const berthConflict=officialBerth!==null&&officialBerth!==ship.berth;
 const delayed=!!arrival&&arrival.date>date;
 const timeConflict=!!(arrival&&berth&&(arrival.date>berth.date||arrival.date===berth.date&&arrival.pob&&arrival.pob>berth.time));
 const ambiguous=nearest.length>0&&!arrival||berthCandidates.length>1;
 // Never use a stale stored time when an official date exists but the time is pending.
 const displayPilot=officialIn??(ambiguous?null:storedPilot);
 return {officialIn,officialOut,officialBerth,berthConflict,delayed,timeConflict,ambiguous,displayPilot,berth,leave,storedPilot};
}
export function formatCallTime(t:DatedTime|null){return t?`${+t.date.slice(5,7)}/${+t.date.slice(8)} ${t.time||'시간 미정'}`:'미정';}
