import {dayOffset,type TopCell,type TopGrid} from './topGrid';
import type {PilotRow} from './pilot';
import type {Ship} from './model';
import type {NeuralReading} from './neuralOcr';
import {resolveQuantityEvidence,corroborateDay,reconcileTwoDay} from './quantityEvidence';
export type MatchedCell=TopCell&{resolvedName:string;source:'pilot'|'ocr'|'continuation'|'unknown';pilot:string;berthTime:string;departure:string;previousDayPlanned:boolean;reason:string;lower?:LowerVessel;useLowerTimes?:boolean;useLowerEta?:boolean;};
export type LowerRaw={name:string;eta:string;etb:string;etd:string;confidence:number;usable:boolean;quantityReadings?:NeuralReading[];nameReadings?:NeuralReading[];etaReadings?:NeuralReading[];etbReadings?:NeuralReading[];etdReadings?:NeuralReading[];lastPortReadings?:NeuralReading[];clipped?:boolean;suffixOnly?:boolean;rowIndex?:number;};
export type LowerVessel={name:string;raw:string;date:string;pilot:string;berthTime:string;departureDate:string;departure:string;berth:number|null;confidence:number;quantityReadings?:NeuralReading[];etaDate?:string;etaTime?:string;voyageDischarge?:number|null;voyageLoad?:number|null;voyageExtra?:boolean;voyageTba?:boolean;lastPortDate?:string;lastPortTime?:string;suffixOnly?:boolean;rowIndex?:number;};
import {normalizeName,matchName,selectName,partialOfKnown,partialUpperName,nameCandidates,voyageNumber,voyageName,readVoyage} from './nameEvidence';
export {normalizeName,matchName,nameCandidates};
import {parseVoyage,parseTimeEvidence,timeDayOptions,isVoyageTba} from './lowerEvidence';
function resolveDay(token:string,anchor:string){
 const n=Number(token);if(n<1||n>31)return '';
 const nearby=Array.from({length:31},(_,i)=>dayOffset(anchor,i)).filter(d=>Number(d.slice(8))===n);
 return nearby.length===1?nearby[0]:'';
}
function etaSequence(rows:LowerRaw[],anchor:string){
 const offsets=Array.from({length:53},(_,i)=>i-7),days=offsets.map(i=>dayOffset(anchor,i));
 // Each state remembers the last accepted ETA offset, not the last OCR token.
 type State={score:number;path:string[]};let states=new Map<number,State>([[0,{score:0,path:[]}]]);
 for(const row of rows){
  const legacy=row.usable&&row.eta?[{text:row.eta,confidence:row.confidence/100,engine:'v5' as const,variant:'legacy'}]:[];
  const options=timeDayOptions(row.etaReadings??legacy),next=new Map<number,State>();
  const accept=(offset:number,score:number,path:string[])=>{if(!next.has(offset)||next.get(offset)!.score<score)next.set(offset,{score,path});};
  for(const [prev,s] of states){
   accept(prev,s.score-.9,[...s.path,'']);
   for(const o of options)for(let i=0;i<days.length;i++){
    if(+days[i].slice(8)!==o.day)continue;const n=offsets[i],delta=n-prev;
    const penalty=delta>=0?Math.max(0,delta-3)*.14:Math.max(0,-delta-2)*1.65+.12*(-delta);
    if(delta>28||delta< -7)continue;
    const previous=dayOffset(anchor,prev),monthJump=days[i].slice(0,7)!==previous.slice(0,7)&&delta>0&&+previous.slice(8)<20&&delta>14?4:0;
    accept(Math.max(prev,n),s.score+Math.min(o.score,4.5)-penalty-monthJump,[...s.path,days[i]]);
   }
  }
  states=next;
 }
 return [...states.values()].sort((a,b)=>b.score-a.score)[0]?.path??rows.map(()=>'');
}
export function lowerVessels(rows:LowerRaw[],anchor:string,_pilotNames:string[]=[]):LowerVessel[]{
 const out:LowerVessel[]=[],etaDates=etaSequence(rows,anchor),range=Array.from({length:53},(_,i)=>dayOffset(anchor,i-7));
 const dayNear=(n:number|null,base:string,lookback=7,forward=39)=>{if(n===null)return '';return range.filter(d=>+d.slice(8)===n&&d>=dayOffset(base,-lookback)&&d<=dayOffset(base,forward)).sort((a,b)=>Math.abs(Date.parse(a)-Date.parse(base))-Math.abs(Date.parse(b)-Date.parse(base)))[0]??'';};
 for(let i=0;i<rows.length;i++){
  const row=rows[i],name=(row.suffixOnly?row.name:selectName(row.nameReadings??[],[],!!row.clipped))||matchName(row.name,[],.70,!!row.clipped)||(row.nameReadings?'선박명 미확인 (하단 '+((row.rowIndex??0)+1)+')':'');if(!name)continue;
  const parseOld=(x:string,berth=false)=>parseTimeEvidence([{text:x,confidence:row.confidence/100,engine:'v5',variant:'legacy-one'},{text:x,confidence:row.confidence/100,engine:'v5',variant:'legacy-two'}],berth);
  const eta=row.etaReadings?.length?parseTimeEvidence(row.etaReadings):row.usable?parseOld(row.eta):{day:null,time:'',berth:null};
  const berth=row.etbReadings?.length?parseTimeEvidence(row.etbReadings,true):row.usable?parseOld(row.etb,true):{day:null,time:'',berth:null};
  const departure=row.etdReadings?.length?parseTimeEvidence(row.etdReadings):row.usable?parseOld(row.etd):{day:null,time:'',berth:null};
  const last=row.lastPortReadings?.length?parseTimeEvidence(row.lastPortReadings):{day:null,time:'',berth:null};
  const etaDate=etaDates[i]||'',date=dayNear(berth.day,etaDate||anchor,2,21),departureDate=dayNear(departure.day,date||etaDate||anchor,0,21);
  const q=parseVoyage(row.quantityReadings??[]);
  const callName=voyageName(name,readVoyage(row.nameReadings??[],name,!!row.clipped)??voyageNumber(row.name));
  out.push({name:callName,raw:row.name,date,pilot:'',berthTime:berth.time,departureDate,departure:departure.time,berth:berth.berth,confidence:row.confidence,quantityReadings:row.quantityReadings,etaDate,etaTime:etaDate&&eta.day===+etaDate.slice(8)?eta.time:'',voyageDischarge:q.discharge,voyageLoad:q.load,voyageExtra:q.extra,voyageTba:isVoyageTba(row.quantityReadings??[]),lastPortDate:dayNear(last.day,etaDate||anchor,15,1),lastPortTime:last.time,suffixOnly:row.suffixOnly,rowIndex:row.rowIndex});
 }
 return out;
}
function similar(a:number[]|undefined,b:number[]|undefined){return !!a&&!!b&&Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<24;}
function cellEnd(c:TopCell){return c.box.x+c.box.w;}
function strongCellName(c:TopCell){
 // Old intermediate results can contain a wrapped prefix as the name.
 return c.name&&!partialOfKnown(c.name)?c.name:'';
}
export function groupTopCells(grid:TopGrid):TopCell[][] {
 const occupied=grid.cells.filter(c=>c.occupied).sort((a,b)=>a.berth-b.berth||a.column-b.column||a.box.x-b.box.x),groups:TopCell[][]=[];
 for(const cell of occupied){
  const prior=groups.filter(g=>{const last=g[g.length-1],priorNames=g.map(strongCellName).filter(Boolean).map(normalizeName),nextName=strongCellName(cell),nextVoyage=voyageNumber(nextName),priorVoyages=g.map(v=>voyageNumber(strongCellName(v))).filter(v=>v!==null);
   // Equal background colors alone cannot merge two distinctly printed names.
   return (nextVoyage===null||!priorVoyages.length||priorVoyages.every(v=>v===nextVoyage))&&(!nextName||!priorNames.length||priorNames.every(n=>n===normalizeName(nextName)))&&last.berth===cell.berth&&last.column===cell.column-1&&similar(last.rightColor,cell.leftColor)&&Math.abs(cell.box.x-cellEnd(last))<Math.max(9,grid.box.w*.02);});
  if(prior.length===1)prior[0].push(cell);else groups.push([cell]);
 }
 return groups;
}
export function matchTop(grid:TopGrid,firstDate:string,pilots:PilotRow[],lower:LowerVessel[]=[]):MatchedCell[]{
 const dates=(c:TopCell)=>dayOffset(firstDate,c.column);
 const result:MatchedCell[]=[];
 const allGroups=groupTopCells(grid);
 for(const group of allGroups){
  const berth=group[0].berth,start=dates(group[0]),end=dates(group[group.length-1]);
  const inbound=pilots.filter(p=>p.berth===berth&&p.direction==='in'&&p.date>=start&&p.date<=end);
  const outbound=pilots.filter(p=>p.berth===berth&&p.direction==='out'&&p.date>=start&&p.date<=end);
  const strong=group.map(strongCellName).filter(Boolean);
  const strongEvidence=[...new Set(strong.map(normalizeName))];
  const recognized=group.flatMap(c=>{
   const raw=c.text.split('\n')[0]??'';
   const candidate=c.confidence>=60?matchName(raw,[],.76):'';
   return candidate&&!partialOfKnown(raw)?[candidate]:[];
  });
  const evidence=[...new Set(recognized.map(normalizeName))];
  let name='',source:MatchedCell['source']='unknown';
  // TOP is the schedule of record. Official pilot rows never name a TOP
  // cell or select between conflicting candidates; only date/time comparison
  // occurs after the printed vessel has been identified.
  if(strongEvidence.length===1){name=strong[0];source='ocr';}
  else if(!strongEvidence.length&&evidence.length===1&&recognized.length>=2){name=recognized[0];source='ocr';}
  if(!name&&!strongEvidence.length){
   const rosterNames=lower.filter(l=>!l.name.startsWith('선박명 미확인')).map(l=>l.name);
   const hints=group.map(c=>partialUpperName(c.nameReadings??[],rosterNames)).filter(Boolean);
   const uniqueHints=[...new Set(hints.map(normalizeName))];
   const matches=lower.filter(l=>uniqueHints.length===1&&normalizeName(l.name)===uniqueHints[0]);
   if(matches.length===1){name=matches[0].name;source='ocr';}
  }
  // Cargo alone (even if it coincides with one roster row) does not identify
  // an obscured vessel. Leave a name unresolved without lexical evidence.
  // Explicit TOP ordinals disambiguate repeat visits of the same vessel.
  const ordinals=[...new Set(group.map(c=>voyageNumber(c.name)??readVoyage(c.nameReadings??[],name)).filter((v):v is number=>v!==null))];
  const ordinal=ordinals.length===1?ordinals[0]:null;
  const list=lower.filter(l=>name&&normalizeName(l.name)===normalizeName(name)&&(!l.suffixOnly||l.berth===berth&&!!l.date&&!!l.departureDate&&l.date<=end&&l.departureDate>=start));
  const lowerOrdinal=(l:LowerVessel)=>voyageNumber(l.name)??voyageNumber(l.raw);
  const exact=ordinal!==null?list.filter(l=>lowerOrdinal(l)===ordinal):[];
  const candidates=ordinal!==null?(exact.length?exact:list.filter(l=>lowerOrdinal(l)===null)):list;
  const overlaps=(l:LowerVessel)=>!!l.date&&l.date<=end&&(!l.departureDate?l.date>=dayOffset(start,-3):l.departureDate>=start);
  const aligned=candidates.filter(l=>l.berth===berth&&overlaps(l));
  const dated=candidates.filter(overlaps);
  const closest=candidates.filter(l=>l.berth===berth&&l.etaDate&&l.etaDate<=end&&l.etaDate>=dayOffset(start,-3));
  // Never select the first lower row merely because its bare name matches.
  const selected=aligned.length===1?aligned[0]:aligned.length>1?null:dated.length===1?dated[0]:dated.length>1?null:closest.length===1?closest[0]:candidates.length===1&&(!candidates[0].date||overlaps(candidates[0]))?candidates[0]:null;
  const l=ordinals.length>1?null:selected;
  // Upper berth is authoritative. A unique date-overlapping lower call can
  // supply TOP timing/ordinal independently; its cargo is never substituted.
  const otherOverlapping=allGroups.some(other=>other!==group&&dates(other[0])<=end&&dates(other[other.length-1])>=start&&other.some(v=>normalizeName(v.name)===normalizeName(name)));
  const lowerIdentity=l&&overlaps(l)&&dated.length===1&&!otherOverlapping?lowerOrdinal(l):null;
  if(name)name=voyageName(name,ordinal??lowerIdentity);
  const sameCall=!!l&&overlaps(l)&&((ordinal!==null&&exact.length===1&&exact[0]===l)||(dated.length===1&&!otherOverlapping));
  const timingLower=l&&(l.berth===berth||sameCall)?l:null;
  // ETA may be printed when ETB/ETD and the lower berth are still blank.
  // Keep it only when the TOP call is uniquely identified and its date is
  // near the work slot. Never guess from a clipped ambiguous suffix.
  const etaNear=(v:LowerVessel)=>!!v.etaDate&&!!v.etaTime&&v.etaDate<=end&&v.etaDate>=dayOffset(start,-3);
  const etaCandidates=candidates.filter(etaNear);
  const otherEtaCall=l&&allGroups.some(other=>other!==group&&other.some(v=>normalizeName(v.name)===normalizeName(name))&&dates(other[0])<=dayOffset(l.etaDate||start,3)&&dates(other[other.length-1])>=dayOffset(l.etaDate||start,-1)&&!(ordinal!==null&&other.some(v=>voyageNumber(v.name)!==null&&voyageNumber(v.name)!==ordinal)));
  const etaLower=!!l&&(!!timingLower||(!l.suffixOnly&&etaNear(l)&&etaCandidates.length===1&&etaCandidates[0]===l&&(ordinal!==null&&exact.length===1&&exact[0]===l||candidates.length===1&&!otherEtaCall)));
  const incoming=inbound.filter(p=>name&&normalizeName(p.name)===normalizeName(name));
  const leaving=outbound.filter(p=>name&&normalizeName(p.name)===normalizeName(name));
  const cargoLower=l?.berth===berth?l:null;
  const active=group.filter(c=>c.quantityReadings?.some(r=>/\d{2,}/.test(r.text)));
  const wholeVoyage=!group.some(v=>v.quantityUnknown)&&((group[0].column>0&&group[group.length-1].column<grid.columns-1)||!!l?.date&&!!l?.departureDate&&l.date>=start&&l.departureDate<=end);
  const splitD=cargoLower&&l&&wholeVoyage&&active.length===2&&l.voyageDischarge!==null&&l.voyageDischarge!==undefined&&l.voyageDischarge>0?reconcileTwoDay(active[0].quantityReadings!,active[1].quantityReadings!,l.voyageDischarge,'D'):null;
  const splitL=cargoLower&&l&&wholeVoyage&&active.length===2&&l.voyageDischarge===0&&l.voyageLoad!==null&&l.voyageLoad!==undefined&&l.voyageLoad>0?reconcileTwoDay(active[0].quantityReadings!,active[1].quantityReadings!,l.voyageLoad,'L'):null;
  for(const c of group){
   const date=dates(c),pi=incoming.filter(p=>p.date===date),po=leaving.filter(p=>p.date===date);const pilot=pi.length===1?pi[0].pob??'':'';
   // Official source only provides POB, never substitute it for ETB. Dates/berthing come from reliably parsed TOP lower table.
   const berthTime=timingLower&&timingLower.date===date?timingLower.berthTime:'';
   const departure=timingLower&&timingLower.departureDate===date?timingLower.departure:'';
   const previousDayPlanned=!!name&&(timingLower?.date?timingLower.date<date&&(!timingLower.departureDate||timingLower.departureDate>=date):date>start);
   const quantity=resolveQuantityEvidence(c.quantityReadings??[],cargoLower?.quantityReadings??[]);
   const cross=cargoLower&&l?corroborateDay(c.quantityReadings??[],{discharge:l.voyageDischarge??null,load:l.voyageLoad??null,extra:!!l.voyageExtra},group.length===1&&!allGroups.some(other=>other!==group&&other.filter(v=>v.name&&normalizeName(v.name)===normalizeName(name)).length>Math.max(0,other.filter(v=>v.name&&normalizeName(v.name)!==normalizeName(name)).length))&&!(l.date&&l.departureDate&&l.date!==l.departureDate)):{discharge:null,load:null,extra:false,evidence:[]};
   let discharge=quantity.discharge??cross.discharge??c.discharge,load=quantity.load??cross.load??c.load,extra=quantity.extra||cross.extra||c.extra;
   const idx=active.indexOf(c);if(!c.quantityUnknown&&idx>=0){if(splitD){discharge=idx===0?splitD.a:splitD.b;if(l?.voyageLoad===0)load=0;}if(splitL){load=idx===0?splitL.a:splitL.b;if(l?.voyageDischarge===0)discharge=0;}if(splitD&&l?.voyageLoad&&quantity.load===l.voyageLoad&&active.length===2){const other=active[1-idx];if(!(other.quantityReadings??[]).some(r=>r.text.includes('/')))load=l.voyageLoad;}if(splitD&&l?.voyageLoad&&idx>=0&&load===null){const other=active[1-idx];const q=resolveQuantityEvidence(other.quantityReadings??[],l.quantityReadings??[]);if(q.load===l.voyageLoad&&!(c.quantityReadings??[]).some(r=>r.text.includes('/')))load=0;}}
   if(c.quantityUnknown){discharge=null;load=null;extra=false;}
   const clock=(d:string,t:string)=>d&&t?+d.slice(5,7)+'/'+ +d.slice(8)+' '+t:'미정';
   const conflict=timingLower&&l?.berth!=null&&l.berth!==berth?' · 하단 접안 선석 상이(상단 '+berth+'번 / 하단 '+l.berth+'번 판독, 확인 필요) · 하단 TOP 접안 '+clock(l.date,l.berthTime)+' · 이안 '+clock(l.departureDate,l.departure):!timingLower&&!etaLower&&list.length?' · 동일 선박 항차·날짜 대조 필요':'';
   result.push({...c,discharge,load,extra,lower:l??undefined,useLowerTimes:!!timingLower,useLowerEta:etaLower,resolvedName:name,source:name?(c===group[0]?source:'continuation'):'unknown',pilot,berthTime,departure,previousDayPlanned,reason:(!name?'선박명 자동 확인 불가':(l?'TOP 상·하단 선박 이름 대조':'TOP 선박명 판독')+conflict+(!c.quantityUnknown&&(quantity.evidence.length||cross.evidence.length||splitD||splitL)?' · AI 수량 교차 확인':''))+(c.quantityUnknown?' · TOP 원문 TBA(수량 미정)':'')});
  }
 }
 return result;
}
export function draftShip(cell:MatchedCell,base:Ship,index:number):Ship{
 const l=cell.lower;return {...base,berth:cell.berth,name:cell.resolvedName||'선박명 미확인 ('+cell.berth+'번 '+index+')',pilot:cell.pilot,berthTime:cell.berthTime,departure:cell.departure,previousDayPlanned:cell.previousDayPlanned,topRemarks:cell.remarks??[],discharge:cell.discharge,load:cell.load,extra:cell.extra,unclassified:cell.hh??null,equipmentScope:cell.hh!==null&&cell.hh!==undefined?'day':'unknown',rCount:cell.rCount??null,sourceHint:cell.reason,...(l?{etaDate:(cell.useLowerEta??cell.useLowerTimes)?l.etaDate??'':'',etaTime:(cell.useLowerEta??cell.useLowerTimes)?l.etaTime??'':'',etbDate:cell.useLowerTimes?l.date||'':'',etbTime:cell.useLowerTimes?l.berthTime||'':'',etdDate:cell.useLowerTimes?l.departureDate||'':'',etdTime:cell.useLowerTimes?l.departure||'':'',voyageDischarge:l.voyageDischarge??null,voyageLoad:l.voyageLoad??null,voyageExtra:!!l.voyageExtra,voyageTba:!!l.voyageTba,lastPortDate:l.lastPortDate??'',lastPortTime:l.lastPortTime??''}:{})};
}

// Keep the lower register's entire itinerary distinct from date-specific work.
// A ship without an upper work slot is an estimated arrival, not a zero-work day.
export function draftArrival(l:LowerVessel,base:Ship):Ship{
 return {...base,name:l.name,berth:l.berth??0,arrivalOnly:true,sourceHint:'TOP 하단 선박 목록 · 항차 전체 물량(당일 합계 제외)',etaDate:l.etaDate??'',etaTime:l.etaTime??'',etbDate:l.date||'',etbTime:l.berthTime||'',etdDate:l.departureDate||'',etdTime:l.departure||'',lastPortDate:l.lastPortDate??'',lastPortTime:l.lastPortTime??'',voyageDischarge:l.voyageDischarge??null,voyageLoad:l.voyageLoad??null,voyageExtra:!!l.voyageExtra,voyageTba:!!l.voyageTba};
}
