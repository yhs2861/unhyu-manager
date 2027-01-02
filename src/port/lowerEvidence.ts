import type {NeuralReading} from './neuralOcr';
export type VoyageCounts={discharge:number|null;load:number|null;extra:boolean};
const normalized=(s:string)=>s.toUpperCase().replace(/[\s,\.]/g,'').replace(/（/g,'(').replace(/）/g,')').replace(/／/g,'/');
const number=(s:string)=>{const n=s.replace(/O/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5').replace(/B/g,'8').replace(/\$/g,'5');return /^\d{1,5}$/.test(n)?Number(n):null;};
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
const strength=(r:NeuralReading)=>r.confidence*(r.engine==='v6'?1.30:r.engine==='v4'?.93:1);
// Independent model/variant votes. A malformed joined pair can corroborate a valid
// reading but cannot invent a slash or assign a D/L direction on its own.
export function parseVoyage(rs:NeuralReading[]):VoyageCounts{
 const pairs:{d:number;l:number;extra:boolean;r:NeuralReading}[]=[],single:{n:number;f:'D'|'L';r:NeuralReading}[]=[];
 for(const r of rs){if(r.confidence<.45)continue;const t=normalized(r.text);
  const p=t.match(/^([\dOILSB$]{1,5})\/([\dOILSB$]{1,5})(\+.*)?$/);if(p){const d=number(p[1]),l=number(p[2]);if(d!==null&&l!==null)pairs.push({d,l,extra:!!p[3],r});}
  const m=t.match(/^([\dOISB$]{1,5})[\(\[]?([DL])[\)\]\}]?$/);if(m){const n=number(m[1]);if(n!==null)single.push({n,f:m[2] as 'D'|'L',r});}
 }
 function vote(rows:{n:number;r:NeuralReading}[]){
  const map=new Map<number,Map<string,number>>();for(const {n,r} of rows){const m=map.get(n)??new Map(),key=r.engine+':'+r.variant;m.set(key,Math.max(m.get(key)??0,strength(r)));map.set(n,m);}
  const a=[...map].map(([n,m])=>{const engines=new Set([...m.keys()].map(k=>k.split(':')[0]));const best=[...m.values()].sort((a,b)=>b-a);const newer=[...m].filter(([k,v])=>k.startsWith('v6:')&&v>=1.18).length;const olderHigh=[...m].filter(([k,v])=>k.startsWith('v4:')&&v>=.87).length;return {n,count:m.size,newer,olderHigh,engines:engines.size,score:sum(best.slice(0,4))+engines.size*.65};}).sort((a,b)=>b.score-a.score);
  const fresh=a.find(v=>v.newer>=3&&!a.some(o=>o.n!==v.n&&o.olderHigh>=2));
  if(fresh)return fresh.n;
  return a[0]&&a[0].count>=2&&(!a[1]||a[0].score-a[1].score>.28)?a[0].n:null;
 }
 const ambiguousSingle=rs.filter(r=>/^[0-9]{1,5}\(0\)$/i.test(normalized(r.text))).length>=2;
 if(pairs.length&&!(ambiguousSingle&&pairs.every(p=>p.l<10||p.d<10))&&pairs.reduce((n,p)=>n+strength(p.r),0)>=single.reduce((n,p)=>n+strength(p.r),0)*.8){
  for(const p of [...pairs]){
   for(const r of rs){const t=normalized(r.text);if(!t.includes('/')&&t.match(/^\d+(?:\+.*)?$/)&&t.split('+')[0]===String(p.d)+String(p.l)&&r.confidence>.60)pairs.push({...p,r});}
  }
  const discharge=vote(pairs.map(p=>({n:p.d,r:p.r}))),load=vote(pairs.map(p=>({n:p.l,r:p.r})));return {discharge,load,extra:pairs.filter(p=>p.extra).length>=2};
 }
 let d=vote(single.filter(p=>p.f==='D').map(p=>({n:p.n,r:p.r}))),l=vote(single.filter(p=>p.f==='L').map(p=>({n:p.n,r:p.r})));
 if(d===null&&l===null){
  const strong=single.filter(s=>s.r.confidence>=.85);
  for(const v of strong){
   if(single.some(s=>s.f!==v.f||s.n!==v.n))continue;
   const corroborating=rs.filter(r=>r.confidence>=.65&&!normalized(r.text).includes('/')&&(normalized(r.text).match(/^\d+/)?.[0]===String(v.n)));
   if(corroborating.length>=3&&new Set(corroborating.map(r=>r.engine)).size>=2){if(v.f==='D')d=v.n;else l=v.n;break;}
  }
 }
 return d!==null&&l===null?{discharge:d,load:0,extra:false}:l!==null&&d===null?{discharge:0,load:l,extra:false}:{discharge:null,load:null,extra:false};
}
export type TimeEvidence={day:number|null;time:string;berth:number|null};
export function parseTimeEvidence(rs:NeuralReading[],berth=false):TimeEvidence{
 const options:{day:number;time:string;berth:number|null;r:NeuralReading}[]=[];
 for(const r of rs){if(r.confidence<.45)continue;const raw=normalized(r.text).replace(/[OD]/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5').replace(/B/g,'8');
  const m=raw.match(/^(\d{1,2})\/(\d{2}):?(\d{2})(?:\(?(0?[4-7])\)?)?$/)??raw.match(/^(\d{2})(\d{2}):?(\d{2})(?:\(?(0?[4-7])\)?)?$/);if(!m)continue;
  const d=+m[1],h=+m[2],min=+m[3],b=m[4]?+m[4]:null;
  if(d<1||d>31)continue;
  options.push({day:d,time:h<24&&min<60?m[2]+':'+m[3]:'',berth:berth?b:null,r});
 }
 function consensus<T>(values:{v:T;r:NeuralReading}[],blank:T):T{
  const grouped=new Map<T,Map<string,number>>();
  for(const {v,r} of values){if(v===blank)continue;const m=grouped.get(v)??new Map(),key=r.engine+':'+r.variant;m.set(key,Math.max(m.get(key)??0,strength(r)));grouped.set(v,m);}
  const a=[...grouped].map(([v,m])=>({v,count:m.size,score:sum([...m.values()])})).sort((a,b)=>b.score-a.score);
  if(a[0]&&a[0].count>=2&&(!a[1]||a[0].score-a[1].score>.26))return a[0].v;
  return blank;
 }
 const day=consensus(options.map(o=>({v:o.day,r:o.r})),null as number|null),same=options.filter(o=>o.day===day);
 return {day,time:consensus(same.map(o=>({v:o.time,r:o.r})),''),berth:consensus(same.map(o=>({v:o.berth,r:o.r})),null)};
}

// Global sequence of ETA days. Do not let one blurred day (e.g. 31 read as 11)
// shift the rest of the plan into a later month.
export function timeDayOptions(rs:NeuralReading[]){
 const m=new Map<number,Map<string,number>>();
 for(const r of rs){if(r.confidence<.55)continue;const t=normalized(r.text).replace(/[OD]/g,'0').replace(/[IL]/g,'1').replace(/S/g,'5').replace(/B/g,'8');
  const x=t.match(/^(\d{1,2})\/\d{2}:?\d{2}(?:\(?0?[4-7]\)?)?$/)??t.match(/^(\d{2})\d{2}:?\d{2}(?:\(?0?[4-7]\)?)?$/);if(!x)continue;const d=+x[1];if(d<1||d>31)continue;
  const z=m.get(d)??new Map();z.set(r.engine+':'+r.variant,strength(r));m.set(d,z);
 }
 return [...m].map(([day,vs])=>({day,score:Math.min(4,sum([...vs.values()].sort((a,b)=>b-a).slice(0,4)))+new Set([...vs.keys()].map(k=>k.split(':')[0])).size*.25})).sort((a,b)=>b.score-a.score);
}
export function isVoyageTba(rs:NeuralReading[]){
 return rs.filter(r=>{const t=normalized(r.text).replace(/8/g,'B');return r.confidence>.5&&/^[TYI][B][A4]$/.test(t);}).length>=2;
}
