import type {NeuralReading} from './neuralOcr';
type Field='D'|'L';
type Evidence={value:number;field:Field|'single';explicit:boolean;weight:number;reading:string;variant:string;extra:boolean};
const valid=(s:string)=>/^\d{1,5}$/.test(s)&&Number(s)<=100000;
function cleaned(s:string){return s.toUpperCase().replace(/\s|,/g,'').replace(/（/g,'(').replace(/）/g,')').replace(/／/g,'/').replace(/＋/g,'+');}
// A missing/garbled D/L suffix yields candidates only, not a published number.
function candidates(readings:NeuralReading[],lower:boolean):Evidence[]{
 const out:Evidence[]=[];
 for(const r of readings){
  if(r.confidence<.42)continue;
  const t=cleaned(r.text);if(!t||t.includes('TBA'))continue;
  const push=(n:string,field:Field|'single',explicit:boolean,factor=1,extra=false)=>{if(valid(n))out.push({value:Number(n),field,explicit,weight:r.confidence*factor,reading:r.text,variant:r.engine+':'+r.variant,extra});};
  const pair=t.split('/');
  if(pair.length>=2){
   const a=pair[0].replace(/^\(/,'').match(/^([0-9IL]{1,6})(.*)$/),b=pair[1].replace(/^\(/,'').match(/^([0-9IL]{1,6})(.*)$/);
   if(a&&b){
    const n=a[1].replace(/[IL]/g,'1'),m=b[1].replace(/[IL]/g,'1');
    push(n,'D',lower||/D\)?$/.test(a[2]),1);
    if(!lower&&/[0)]$/.test(a[2])&&n.endsWith('0')&&n.length>1)push(n.slice(0,-1),'D',false,.72);
    push(m,'L',lower||/L\)?$/.test(b[2]),1,b[2].includes('+'));
    if(!lower&&/[)]$/.test(b[2])&&m.endsWith('0')&&m.length>1)push(m.slice(0,-1),'L',false,.72,b[2].includes('+'));
   }
   continue;
  }
  
  const one=t.match(/^([0-9IL]{1,6})(?:\(?(D|L)\)?)$/);
  if(one){push(one[1].replace(/[IL]/g,'1'),one[2] as Field,true,1);continue;}
  // OCR can read the L in (L) as a zero or @ at extremely low resolution.
  // Retain both alternatives until another independently read field confirms the value/direction.
  const uncertain=t.replace(/^\(/,'').match(/^([0-9]{1,6})(?:[(@0-9IL)%A-Z]{0,5})$/);
  if(uncertain){
   const v=uncertain[1];push(v,'single',false,.85);
   if(v.length>1)push(v.slice(0,-1),'single',false,.72);
  }
 }
 return out;
}
function rank(rows:Evidence[],field:Field|'single'){
 const grouped=new Map<number,Evidence[]>();
 for(const e of rows.filter(e=>e.field===field)){const prev=grouped.get(e.value)??[];if(!prev.some(p=>p.variant===e.variant))prev.push(e);grouped.set(e.value,prev);}
 return [...grouped].map(([value,v])=>({value,weight:v.reduce((a,b)=>a+b.weight,0),count:v.length,explicit:v.filter(e=>e.explicit).length,extra:v.some(e=>e.extra)})).sort((a,b)=>b.weight-a.weight);
}
export function resolveQuantityEvidence(upper:NeuralReading[],lower:NeuralReading[]){
 const up=candidates(upper,false),lo=candidates(lower,true);
 let discharge:number|null=null,load:number|null=null,extra=false;
 const evidence:string[]=[];
 for(const field of ['D','L'] as const){
  const u=rank(up,field),l=rank(lo,field),both=u.flatMap(a=>l.filter(b=>b.value===a.value&&b.count>=2&&a.count>=2).map(b=>({value:a.value,score:a.weight+b.weight,extra:a.extra&&b.extra}))).sort((a,b)=>b.score-a.score);
  // Cross-check two independent image regions. Never allocate a lower voyage total to a day without upper-day evidence.
  // A standalone explicit marker may also be accepted if multiple high-confidence passes agree.
  const cross=both[0]&&(!both[1]||both[0].score-both[1].score>=.22)?both[0]:null;
  const singleAlt=rank(up,'single').find(a=>a.value!==u[0]?.value&&a.count>=2&&a.weight>=1.7);
  const singleForm=u[0]&&up.filter(e=>e.field===field&&e.value===u[0].value&&e.explicit&&!cleaned(e.reading).includes('/')).length>=2;
  const explicit=u[0]&&u[0].explicit>=2&&u[0].weight>=1.60&&(!u[1]||u[0].weight-u[1].weight>=.45)&&!(singleForm&&singleAlt&&String(singleAlt.value).length===String(u[0].value).length)?u[0]:null;
  const strongUpper=explicit&&new Set(up.filter(e=>e.field===field&&e.value===explicit.value&&e.explicit&&e.weight>=.72).map(e=>e.variant.split(':')[0])).size>=2;
  const v=strongUpper?explicit:cross??explicit;
  if(v){if(field==='D')discharge=v.value;else{load=v.value;extra=v.extra;}evidence.push(field+' '+v.value);}
 }
 // Resolve single direction only with a clear D/L label independently recognized from the lower table.
 if(discharge===null&&load===null){
  const single=rank(up,'single');
  const cross=(['D','L'] as const).flatMap(field=>rank(lo.filter(e=>!cleaned(e.reading).includes('/')),field).filter(l=>l.explicit>=2).flatMap(l=>single.filter(u=>u.value===l.value&&u.count>=2).map(u=>({field,value:u.value,score:u.weight+l.weight,extra:u.extra&&l.extra})))).sort((a,b)=>b.score-a.score);
  const v=cross[0]&&(!cross[1]||cross[0].score-cross[1].score>.25)?cross[0]:null;
  if(v){
   if(v.field==='D'){discharge=v.value;load=0;}else{load=v.value;discharge=0;}
   extra=v.extra;evidence.push(v.field+' '+v.value);
  }
 }
 if(discharge!==null&&load===null&&up.filter(e=>e.field==='D'&&e.value===discharge&&e.explicit&&!cleaned(e.reading).includes('/')).length>=2)load=0;
 if(load!==null&&discharge===null&&up.filter(e=>e.field==='L'&&e.value===load&&e.explicit&&!cleaned(e.reading).includes('/')).length>=2)discharge=0;
 // A slash quantity is specifically a pair. Unreadable fields remain null.
 return {discharge,load,extra,evidence};
}

// If a vessel has one upper work day, its lower voyage count may corroborate
// blurred digits, but the upper line must independently contain matching digits.
export function corroborateDay(upper:NeuralReading[],total:{discharge:number|null;load:number|null;extra:boolean},oneDay:boolean){
 if(!oneDay)return {discharge:null,load:null,extra:false,evidence:[] as string[]};
 function support(value:number,field:'D'|'L'){
  const v=String(value),exact=new Set<string>(),near=new Set<string>();
  for(const r of upper){if(r.confidence<.43)continue;const t=cleaned(r.text).replace(/\$/g,'5').replace(/O/g,'0');const parts=t.split('/');
   const relevant=parts.length>=2?(field==='D'?parts[0]:parts[1]):t;const runs=relevant.match(/\d{1,6}/g)??[];
   if(runs.some(n=>n===v||n.startsWith(v)&&n.length-v.length<=2))exact.add(r.engine+':'+r.variant);
   else if(runs.some(n=>n.length===v.length&&[...n].filter((c,i)=>c!==v[i]).length===1&&v.length>=3||v.length>=3&&n.length===v.length-1&&[...v].some((_,i)=>v.slice(0,i)+v.slice(i+1)===n)))near.add(r.engine+':'+r.variant);
  }
  return {exact:exact.size,near:near.size,strong:exact.size>=2||exact.size>=1&&near.size>=2};
 }
 const ds=total.discharge?support(total.discharge,'D'):{exact:0,near:0,strong:false},ls=total.load?support(total.load,'L'):{exact:0,near:0,strong:false};
 // A single work day with a genuine two-sided quantity has an independent
 // matching anchor on the other side. Accept a blurred one-digit field only
 // if the paired field is repeatedly exact and the voyage register supplies it.
 const paired=upper.filter(r=>r.text.includes('/')).length>=2;
 let discharge=total.discharge&&(ds.strong||paired&&ls.strong&&ds.near>=2)?total.discharge:null,load=total.load&&(ls.strong||paired&&ds.strong&&ls.near>=2)?total.load:null;
 if(discharge!==null&&total.load===0)load=0;if(load!==null&&total.discharge===0)discharge=0;
 const evidence=[...(discharge!==null?['D '+discharge]:[]),...(load!==null?['L '+load]:[])];
 return {discharge,load,extra:load!==null&&total.extra,evidence};
}

// A voyage split over two visible work days can be reconciled only when both
// printed daily quantities supply evidence and the independently-read voyage total agrees.
export function reconcileTwoDay(a:NeuralReading[],b:NeuralReading[],total:number,field:'D'|'L'){
 function observed(rows:NeuralReading[]){
  const map=new Map<number,Set<string>>();
  for(const e of candidates(rows,false).filter(e=>e.field===field||e.field==='single')){
   const n=e.value;if(n>total||n<=0)continue;const set=map.get(n)??new Set();set.add(e.variant);map.set(n,set);
  }
  return [...map].map(([n,v])=>({n,count:v.size})).sort((a,b)=>b.count-a.count);
 }
 const x=observed(a),y=observed(b),pairs=new Map<string,{a:number;b:number;score:number}>();
 const similar=(p:number,q:number)=>{const a=String(p),b=String(q);return a.length===b.length&&a.length>=3&&[...a].filter((c,i)=>c!==b[i]).length===1;};
 for(const src of x.filter(e=>e.count>=2)){const other=total-src.n;if(other<=0)continue;
  const exact=y.find(e=>e.n===other&&e.count>=2),near=y.filter(e=>similar(e.n,other)).reduce((n,v)=>n+v.count,0);
  if(exact||near>=2)pairs.set(src.n+':'+other,{a:src.n,b:other,score:src.count+(exact?exact.count+3:Math.min(near,3))});
 }
 for(const src of y.filter(e=>e.count>=2)){const other=total-src.n;if(other<=0)continue;
  const exact=x.find(e=>e.n===other&&e.count>=2),near=x.filter(e=>similar(e.n,other)).reduce((n,v)=>n+v.count,0),key=other+':'+src.n;
  if(exact||near>=2){const score=src.count+(exact?exact.count+3:Math.min(near,3));if(score>(pairs.get(key)?.score??-1))pairs.set(key,{a:other,b:src.n,score});}
 }
 const ranked=[...pairs.values()].sort((a,b)=>b.score-a.score);
 return ranked[0]&&(!ranked[1]||ranked[0].score-ranked[1].score>=2)?ranked[0]:null;
}
export function singleQuantityDictionary(readings:NeuralReading[]){
 // The grammar is generic: all plausible observed integer prefixes and the
 // three real printed suffixes. No vessel-specific or date-specific numbers.
 if(readings.filter(r=>r.text.includes('/')).length>=2)return [];
 const votes=rank(candidates(readings,false),'single').filter(r=>r.value>0&&r.value<=100000).slice(0,5);
 return votes.flatMap(v=>['D','L','R'].map(f=>v.value+'('+f+')'));
}
export function singleDirection(readings:NeuralReading[]){
 if(readings.filter(r=>r.text.includes('/')).length>=2)return null;
 const nums=rank(candidates(readings,false),'single'),v=nums[0];
 if(v&&nums.some(n=>n.value!==v.value&&n.count>=3&&n.weight>=2&&String(n.value).length===String(v.value).length))return null;
 if(!v||v.count<2||nums[1]&&v.weight-nums[1].weight<.35)return null;
 const matched=readings.filter(r=>r.candidate&&r.candidate.score>=-1.45&&r.candidate.margin>=.18&&r.candidate.text.match(/^\d+\([DLR]\)$/));
 const scores=new Map<string,number>();
 for(const r of matched){const f=r.candidate!.text.match(/\(([DLR])\)$/)![1];scores.set(f,(scores.get(f)??0)+1);}
 const ranked=[...scores].sort((a,b)=>b[1]-a[1]);if(!ranked[0]||ranked[0][1]<2||ranked[1]&&ranked[0][1]<=ranked[1][1])return null;
 if(ranked[0][0]==='R')return null;
 return ranked[0][0]==='D'?{discharge:v.value,load:0}:{discharge:0,load:v.value};
}
export function ancillaryCount(readings:NeuralReading[],kind:'H&H'|'R'){
 const map=new Map<number,Set<string>>();
 for(const r of readings){if(r.confidence<.65)continue;const t=cleaned(r.text);
  const m=kind==='H&H'?t.match(/H[D0O]S\(?H[&+8S]H[\)1]?(\d{1,4})(?!\d)/):t.match(/(?:^|\/)(\d{1,5})\(R\)/);
  if(!m)continue;const n=Number(m[1]),set=map.get(n)??new Set();set.add(r.engine+':'+r.variant);map.set(n,set);
 }
 const sorted=[...map].sort((a,b)=>b[1].size-a[1].size);
 return sorted[0]&&sorted[0][1].size>=2&&(!sorted[1]||sorted[0][1].size>sorted[1][1].size)?sorted[0][0]:null;
}
