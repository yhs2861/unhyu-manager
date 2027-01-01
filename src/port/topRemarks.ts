import type {NeuralReading} from './neuralOcr';
export type Remark={text:string;uncertain:boolean};
const clean=(s:string)=>s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().replace(/\s+/g,' ').slice(0,160);
const key=(s:string)=>s.toUpperCase().replace(/\s/g,'');
// Only standalone footer/operator labels; keep any actual ship name or connecting quantity.
export const isOperatorFooter=(s:string)=>/^GLOVIS(?:\([A-Z]\))?[.,;:]?$/.test(key(s));
export function isBunker(s:string){
 const k=key(s).replace(/[^A-Z]/g,'');
 // Recognizer occasionally reads the first glyph as R or K, or U as A.
 // Only suppress an entire short BUNKER-like word, never a mixed cargo note.
 if(Math.abs(k.length-6)>1)return false;
 const target='BUNKER';let row=Array.from({length:7},(_,i)=>i);
 for(let i=1;i<=k.length;i++){const n=[i];for(let j=1;j<=6;j++)n[j]=Math.min(row[j]+1,n[j-1]+1,row[j-1]+Number(k[i-1]!==target[j-1]));row=n;}
 return row[6]<=1;
}
function stripBunker(s:string){return clean(s.replace(/\bBunker\b[ ,;]*/gi,''));}
export function pickRemark(readings:NeuralReading[]):Remark|null{
 const usable=readings.filter(r=>r.confidence>=.45&&clean(r.text).length>=2).map(r=>({...r,text:stripBunker(r.text)})).filter(r=>r.text&&!isBunker(r.text));
 if(!usable.length)return null;
 const buckets=new Map<string,{text:string;max:number;votes:Set<string>;weight:number}>();
 for(const r of usable){const k=key(r.text),v=buckets.get(k)??{text:r.text,max:0,votes:new Set<string>(),weight:0};const tag=r.engine+':'+r.variant;if(!v.votes.has(tag)){v.votes.add(tag);v.weight+=r.confidence;}if(r.confidence>v.max){v.text=r.text;v.max=r.confidence;}buckets.set(k,v);}
 const ranked=[...buckets.values()].sort((a,b)=>b.weight-a.weight),v=ranked[0];
 if(!v||!/[A-Za-z0-9]/.test(v.text))return null;
 const reliable=v.votes.size>=2&&v.max>=.72&&(!ranked[1]||v.weight-ranked[1].weight>=.3);
 // An unsupported digit or symbol is explicitly a candidate, never a cargo total.
 return {text:v.text,uncertain:!reliable};
}
export function isCargoOrName(s:string,name:string){
 const k=key(s).replace(/[^A-Z0-9]/g,''),n=key(name).replace(/[^A-Z0-9]/g,'');
 if(isOperatorFooter(s))return true;
 if(k===n||k.length>=4&&n.includes(k)&&!/[0-9]/.test(k))return true;
 if(/^TBA$/i.test(s.trim()))return true;
 // A line consisting of D/L quantities is not a remark; R is retained separately.
 return /^\s*\d[\d,]*\s*\+?[α@]?\s*\(?[DL]\)?\s*(?:\/\s*\d[\d,]*\s*\+?[α@]?\s*\(?[DL]\)?\s*)?$/i.test(s);
}
export function mergeRemarks(rows:Remark[],name:string):Remark[]{
 const seen=new Set<string>();return rows.filter(r=>{const k=key(r.text);if(!k||isOperatorFooter(r.text)||isBunker(r.text)||isCargoOrName(r.text,name)||seen.has(k))return false;seen.add(k);return true;}).slice(0,8);
}
