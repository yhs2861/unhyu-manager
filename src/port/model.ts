export type CargoCount = number | null;
export type Ship = {
 id:string; name:string; berth:number; pilot:string; berthTime:string; departure:string;
 arrived:boolean; priorDay?:boolean; previousDayPlanned?:boolean; sourceHint?:string; discharge:CargoCount; load:CargoCount; extra:boolean;
 topRemarks?:{text:string;uncertain:boolean}[];topCellImage?:string;
 arrivalOnly?:boolean;rCount?:CargoCount; etaDate?:string;etaTime?:string;etbDate?:string;etbTime?:string;etdDate?:string;etdTime?:string;lastPortDate?:string;lastPortTime?:string;voyageDischarge?:CargoCount;voyageLoad?:CargoCount;voyageExtra?:boolean;voyageTba?:boolean;
 machine:CargoCount; commercial:CargoCount; unclassified:CargoCount; equipmentScope:'day'|'voyage'|'unknown'; imo:string;
};
export type Plan = {date:string; updatedAt:string; sourceDate:string; ships:Ship[]};
export const count = (v:string):CargoCount => v.trim()==='' ? null : Number(v.replace(/,/g,''));
export const display = (v:CargoCount) => v===null?'미정':v.toLocaleString('ko-KR');
// preview.40 saved these OCR times verbatim in the generated evidence hint when
// TOP upper/lower berths differed. Recover only that exact, bounded format.
// Never infer an ETB from official pilot boarding or alter persisted data.
export function recoveredTopTimes(s:Ship,date:string){
 const hint=s.sourceHint??'';
 const m=hint.match(/^TOP 상·하단 선박 이름 대조 · 하단 접안 선석 상이\(상단 ([4-7])번 \/ 하단 ([4-7])번 판독, 확인 필요\) · 하단 TOP 접안 (\d{1,2})\/(\d{1,2}) ((?:[01]\d|2[0-3]):[0-5]\d) · 이안 (\d{1,2})\/(\d{1,2}) ((?:[01]\d|2[0-3]):[0-5]\d)(?: · |$)/);
 if(!m||!validCalendarDay(date)||+m[1]!==s.berth||m[1]===m[2]||s.name.startsWith('선박명 미확인'))return null;
 const base=Date.parse(date+'T00:00:00Z');
 const fromMD=(month:string,day:string)=>Array.from({length:13},(_,i)=>new Date(base+(i-6)*86400000).toISOString().slice(0,10)).find(d=>+d.slice(5,7)===+month&&+d.slice(8)===+day);
 const etbDate=fromMD(m[3],m[4]),etdDate=fromMD(m[6],m[7]);
 if(!etbDate||!etdDate||etbDate>date||etdDate<date||etbDate+'T'+m[5]>etdDate+'T'+m[8])return null;
 return {etbDate,etbTime:m[5],etdDate,etdTime:m[8],lowerBerth:+m[2]};
}
export function topScheduleShip(s:Ship,date:string):Ship{
 const t=recoveredTopTimes(s,date);
 if(!t)return s;
 // An explicit/manual day time or stored time remains authoritative.
 return {...s,...(!s.etbDate&&!s.etbTime&&!s.berthTime?{etbDate:t.etbDate,etbTime:t.etbTime}:{}),...(!s.etdDate&&!s.etdTime&&!s.departure?{etdDate:t.etdDate,etdTime:t.etdTime}:{})};
}
export function hasTopLowerBerthMismatch(s:Ship){return !!s.sourceHint?.includes('하단 접안 선석 상이');}
// The selected upper TOP day is the work plan. Missing ETB is a warning,
// not evidence that the scheduled work is absent. Only a known same-day
// berthing after the cutoff excludes its work; lower-only arrivals never count.
export function berthStatus(s:Ship,date?:string):'prior'|'scheduled'|'late'|'unknown' {
 if(s.priorDay)return 'prior';
 // Upper berth remains authoritative; uniquely matched TOP dates/times apply.
 if(date)s=topScheduleShip(s,date);
 const timeValid=(t:string|undefined):t is string=>!!t&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
 // Day-specific/manual ETB takes priority over the stored voyage metadata.
 if(s.previousDayPlanned&&(!date||!validCalendarDay(s.etbDate)))return 'prior';
 if(timeValid(s.berthTime))return s.berthTime>'21:30'?'late':'scheduled';
 if(date&&validCalendarDay(s.etbDate)){
  if(s.etbDate<date&&(!validCalendarDay(s.etdDate)||s.etdDate>=date))return 'prior';
  if(s.etbDate===date&&timeValid(s.etbTime))return s.etbTime>'21:30'?'late':'scheduled';
  // A future ETB or already departed voyage conflicts with the upper slot.
  return 'unknown';
 }
 return s.previousDayPlanned?'prior':'unknown';
}
export function shipStatusLabel(s:Ship,date:string,now=Date.now()):{text:string;tone:'late'|'done'|'normal'}{
 const status=berthStatus(s,date);
 if(status==='late')return {text:'21:30 이후 접안',tone:'late'};
 if(s.arrived)return {text:s.priorDay?'전날부터 접안':'접안 기록',tone:'done'};
 const t=topScheduleShip(s,date),kst=new Date(now+9*3600000).toISOString().slice(0,16),today=kst.slice(0,10);
 const clock=(d:string|undefined,v:string|undefined)=>validCalendarDay(d)&&v&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?d+'T'+v:'';
 const start=t.berthTime?clock(date,t.berthTime):clock(t.etbDate,t.etbTime);
 const end=t.departure?clock(date,t.departure):clock(t.etdDate,t.etdTime);
 if(date===today&&start&&end&&start<=end){
  if(start<=kst&&kst<=end)return {text:'접안 중(TOP 기준)',tone:'done'};
  if(kst>end)return {text:'이안 예정시간 경과',tone:'normal'};
 }
 if(date===today&&start&&start<=kst&&!end)return {text:'접안 예정시간 경과',tone:'normal'};
 if(status==='prior')return {text:'계속 작업 예정',tone:'normal'};
 if(status==='unknown')return {text:'접안 확인 필요',tone:'late'};
 return {text:'예정',tone:'normal'};
}
export const late = (s:Ship,date?:string) => !s.arrivalOnly && berthStatus(s,date)==='late';
export function summarize(ships:Ship[],date?:string) {
 const arrivals=ships.filter(s=>s.arrivalOnly),work=ships.filter(s=>!s.arrivalOnly);
 const eligible=work.filter(s=>!late(s,date)),excluded=work.filter(s=>late(s,date)),
 unknown=eligible.filter(s=>berthStatus(s,date)==='unknown');
 const d=eligible.reduce((n,s)=>n+(s.discharge??0),0), l=eligible.reduce((n,s)=>n+(s.load??0),0);
 const partial=eligible.some(s=>s.discharge===null||s.load===null||s.extra);
 const totalUnknown=partial&&!eligible.some(s=>s.discharge!==null||s.load!==null);
 return {eligible,excluded,unknown,arrivals,d,l,total:d+l,partial,totalUnknown};
}
export function blankShip():Ship {return {id:crypto.randomUUID(),name:'',berth:5,pilot:'',berthTime:'',departure:'',arrived:false,priorDay:false,discharge:null,load:null,extra:false,machine:null,commercial:null,unclassified:null,equipmentScope:'unknown',imo:''};}
function validCalendarDay(d:unknown):d is string{
 if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d+'T00:00:00Z')))return false;
 return new Date(Date.parse(d+'T00:00:00Z')).toISOString().slice(0,10)===d;
}
export function validate(p:Plan):string|null {
 if(!p||!validCalendarDay(p.date)||!validCalendarDay(p.sourceDate)||typeof p.updatedAt!=='string'||!Number.isFinite(Date.parse(p.updatedAt)))return '날짜를 확인하세요.';
 if(!Array.isArray(p.ships)||p.ships.length>30)return '선박은 최대 30척입니다.';
 const ids=new Set(),keys=new Set();
 for(const s of p.ships){
  if(!s||typeof s.id!=='string'||!s.id||typeof s.name!=='string'||!s.name.trim()||s.name.length>80||!Number.isInteger(s.berth)||(s.berth<4&&!(s.arrivalOnly&&s.berth===0))||s.berth>7)return '선박명과 선석을 확인하세요.';
  if(ids.has(s.id)||keys.has(s.name.trim().toUpperCase()))return '동일 선박이 중복 입력되었습니다.';
  ids.add(s.id);keys.add(s.name.trim().toUpperCase());
  for(const v of [s.discharge,s.load,s.machine,s.commercial,s.unclassified,s.voyageDischarge??null,s.voyageLoad??null,s.rCount??null])if(v!==null&&(!Number.isSafeInteger(v)||v<0||v>100000))return '물량은 0 이상의 정수 또는 미정으로 입력하세요.';
  for(const t of [s.pilot,s.berthTime,s.departure,s.etaTime,s.etbTime,s.etdTime,s.lastPortTime])if(t&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))return '시간은 HH:MM 형식으로 입력하세요.';
  for(const d of [s.etaDate,s.etbDate,s.etdDate,s.lastPortDate])if(d&&!validCalendarDay(d))return '입출항 예정일을 확인하세요.';
  if(s.priorDay&&!s.arrived)return '이전 날짜 접안은 접안 중으로 표시하세요.';
  if(s.imo&&!/^\d{7}$/.test(s.imo))return 'IMO 번호는 7자리 숫자입니다.';
  if(s.topRemarks&&(!Array.isArray(s.topRemarks)||s.topRemarks.length>8||s.topRemarks.some(r=>!r||typeof r.text!=='string'||r.text.length>160||typeof r.uncertain!=='boolean')))return '상단 비고 형식을 확인하세요.';
  if(s.topCellImage&&(typeof s.topCellImage!=='string'||s.topCellImage.length>22000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s.topCellImage)))return '상단 원문 이미지 형식을 확인하세요.';
 }
 return null;
}
export function dateKst(offset=0) {const now=new Date(Date.now()+9*3600000+offset*86400000);return now.toISOString().slice(0,10);}
export function demoPlan(date:string):Plan{
 return {date,sourceDate:date,updatedAt:new Date().toISOString(),ships:[
 {...blankShip(),id:'demo-1',name:'DEMO SUNRISE',berth:6,pilot:'11:30',berthTime:'13:00',discharge:1200,load:960,machine:3,commercial:2,equipmentScope:'day'},
 {...blankShip(),id:'demo-2',name:'DEMO EAGLE',berth:4,arrived:true,priorDay:true,discharge:280,load:400,machine:null,commercial:null,unclassified:8,equipmentScope:'voyage'},
 {...blankShip(),id:'demo-3',name:'DEMO GLAUCOS',berth:7,pilot:'20:30',berthTime:'22:30',discharge:800,load:900,machine:2,equipmentScope:'voyage'}
 ]};
}
