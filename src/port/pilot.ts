import {validDay} from './topGrid';
export type PilotRow={date:string;name:string;berth:number;direction:'in'|'out';pob:string|null};
export type PilotFeed={updatedAt:string;source:string;checkedDates:string[];unavailableDates:string[];rows:PilotRow[]};
export const FEED_DELAY_MS=90*60000;
export type PilotResult={feed:PilotFeed|null;lastUpdatedAt:string|null;issue:'none'|'delayed'|'unavailable'|'partial'};
export function validatePilot(data:unknown,now=Date.now()):PilotFeed|null{
 const v=data as PilotFeed|null;
 if(!v||typeof v.updatedAt!=='string'||!Number.isFinite(Date.parse(v.updatedAt))||now-Date.parse(v.updatedAt)>6*3600000||Date.parse(v.updatedAt)>now+5*60000||typeof v.source!=='string'||!Array.isArray(v.checkedDates)||!v.checkedDates.every(validDay)||!Array.isArray(v.unavailableDates)||!v.unavailableDates.every(validDay)||v.unavailableDates.some(d=>v.checkedDates.includes(d))||!Array.isArray(v.rows))return null;
 if(!v.rows.every(r=>r&&v.checkedDates.includes(r.date)&&validDay(r.date)&&typeof r.name==='string'&&/^[A-Z0-9 ._-]{3,75}$/.test(r.name)&&[4,5,6,7].includes(r.berth)&&['in','out'].includes(r.direction)&&(r.pob===null||typeof r.pob==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(r.pob))))return null;
 return v;
}
export function evaluatePilot(data:unknown,now=Date.now()):PilotResult{
 const v=data as Partial<PilotFeed>|null;const stamp=v&&typeof v.updatedAt==='string'&&Number.isFinite(Date.parse(v.updatedAt))&&Date.parse(v.updatedAt)<=now+5*60000?v.updatedAt:null;
 const feed=validatePilot(data,now);
 if(!feed)return {feed:null,lastUpdatedAt:stamp,issue:stamp&&now-Date.parse(stamp)>FEED_DELAY_MS?'delayed':'unavailable'};
 if(now-Date.parse(feed.updatedAt)>FEED_DELAY_MS)return {feed:null,lastUpdatedAt:feed.updatedAt,issue:'delayed'};
 return {feed,lastUpdatedAt:feed.updatedAt,issue:feed.unavailableDates.length?'partial':'none'};
}
export async function fetchPilotDetailed():Promise<PilotResult>{
 const url=import.meta.env.VITE_PORT_PILOT_URL;if(!url)return {feed:null,lastUpdatedAt:null,issue:'unavailable'};
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(url+'?v='+Math.floor(Date.now()/300000),{cache:'no-store',signal:controller.signal});return r.ok?evaluatePilot(await r.json()):{feed:null,lastUpdatedAt:null,issue:'unavailable'};}catch{return {feed:null,lastUpdatedAt:null,issue:'unavailable'};}finally{clearTimeout(timer);}
}
export async function fetchPilot():Promise<PilotFeed|null>{return (await fetchPilotDetailed()).feed;}
