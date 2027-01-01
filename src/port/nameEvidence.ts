import type {NeuralReading} from './neuralOcr';
export const knownVessels=['GRAND EAGLE','GLOVIS SUNRISE','DONG A GLAUCOS','VIOLET RAY','GLOVIS SPLENDOR','GLOVIS CHORUS','LEO SPIRIT','GLOVIS CONDOR','GLOVIS LINK','RCC AMSTERDAM','RCC ANTWERP','GLOVIS SUN','TRIUMPH ACE','GLOVIS CENTURY','RCC COMPASS','ARGUS RAY','GLOVIS SUCCESS','MODERN LINK','GRAND MERCURY','GLOVIS CORONA','GLOVIS SAFETY','GLOVIS SELENE','GLOVIS NOBLE','PARANA','RCC EUROPE','MORNING LAURA','GLOVIS SPIRIT','LAPIS ARROW','RCC CLASSIC','HORIZON RAY','GLOVIS SOLOMON','JIUYANG BLOSSOM','SIEM DARWIN','GLOVIS CHALLENGE','LIBERTY KING'];
export function normalizeName(s:string){return s.toUpperCase().replace(/(?:[- ]?\d+(?:ST|ND|RD|TH))\b/g,'').replace(/[^A-Z0-9]/g,'');}
export function editDistance(a:string,b:string){let p=Array.from({length:b.length+1},(_,j)=>j);for(let i=1;i<=a.length;i++){const q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(q[j-1]+1,p[j]+1,p[j-1]+Number(a[i-1]!==b[j-1]));p=q;}return p[b.length];}
export function nameCandidates(raw:string,pilotNames:string[]=[],known:string[]=knownVessels,clipped=false){
 const t=normalizeName(raw);if(t.length<4)return [];
 const unique=new Map<string,string>();for(const n of [...pilotNames,...known])unique.set(normalizeName(n),n.toUpperCase().replace(/[- ]?\d+(?:ST|ND|RD|TH)\b/ig,'').trim());
 return [...unique].map(([key,name])=>{let score=1-editDistance(t,key)/Math.max(t.length,key.length);
  if(clipped&&t.length>=4){for(let n=Math.max(4,t.length-2);n<=Math.min(key.length,t.length+2);n++){const tail=key.slice(-n);score=Math.max(score,.94*(1-editDistance(t,tail)/Math.max(t.length,tail.length)));}}
  return {name,score};}).sort((a,b)=>b.score-a.score);
}
export function matchName(raw:string,pilotNames:string[]=[],min=.70,clipped=false){
 const ranked=nameCandidates(raw,pilotNames,knownVessels,clipped);if(!ranked.length)return '';const a=ranked[0],b=ranked[1];return a.score>=min&&(!b||a.score-b.score>=.09)?a.name:'';
}
export function nameDictionary(extra:string[]=[],clipped=false){
 const set=new Set<string>();for(const item of [...knownVessels,...extra]){
  const n=item.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());set.add(n);if(n.startsWith('Rcc '))set.add('RCC '+n.slice(4));
  if(n.includes('Glaucos')||/Link|Condor|Selene|Success|Europe|Violet/.test(n)){for(const suffix of ['-1st','-2nd','-3rd'])set.add(n+suffix);}
  if(clipped){const parts=n.split(' ');if(parts.length>1)set.add(parts.slice(1).join(' '));}
 }return [...set];
}
// A repeated fragment is not a new vessel. In wrapped TOP cells, e.g.
 // "Dong A" followed by "Glaucos-2nd", several models may agree on only
 // the first line. Preserve it as a hint until the rest is confirmed.
export function partialOfKnown(raw:string,extra:string[]=[]){
 const t=normalizeName(raw);
 const names=[...knownVessels,...extra].map(normalizeName);
 return t.length>=4&&!names.includes(t)&&names.some(n=>n.startsWith(t)||n.endsWith(t));
}
export function selectName(readings:NeuralReading[],extra:string[]=[],clipped=false){
 const votes=new Map<string,Map<string,number>>();
 function add(n:string,r:NeuralReading,score:number){const m=votes.get(n)??new Map(),key=r.engine+':'+r.variant;m.set(key,Math.max(m.get(key)??0,score));votes.set(n,m);}
 for(const r of readings){if(r.confidence<.35)continue;const a=nameCandidates(r.text,extra,knownVessels,clipped),best=a[0];
  if(best&&best.score>=.65&&(!a[1]||best.score-a[1].score>=.09))add(best.name,r,best.score*r.confidence);
  const c=r.candidate;if(c&&c.score>-2.35&&c.margin>=.24){const v=matchName(c.text,extra,.65,clipped);if(v)add(v,r,Math.max(.20,(2.5+c.score)/2.5)*Math.min(1,c.margin+.2));}
 }
 const ranked=[...votes].map(([n,m])=>({name:n,count:m.size,score:[...m.values()].reduce((a,b)=>a+b,0)})).sort((a,b)=>b.score-a.score);
 if(ranked[0]&&ranked[0].count>=2&&ranked[0].score>=.50&&(!ranked[1]||ranked[0].score-ranked[1].score>=.20))return ranked[0].name;
 // A previously unseen vessel is allowed if two model variants read the same plausible name.
 const unseen=readings.filter(r=>r.confidence>=.86&&/^[A-Za-z][A-Za-z -]{5,45}(?:\d(?:st|nd|rd|th))?$/i.test(r.text));
 for(const r of unseen){const candidate=nameCandidates(r.text,extra,knownVessels,clipped)[0];if(candidate&&candidate.score>.55||partialOfKnown(r.text,extra)||/^(?:TBA|BUNKER|FEEDER|TOTAL)$/i.test(r.text.trim()))continue;
  const independent=new Set(unseen.filter(x=>normalizeName(x.text)===normalizeName(r.text)).map(x=>x.engine+':'+x.variant));
  if(independent.size>=2)return r.text.toUpperCase();
 }
 return '';
}

// A name split across two lines may be too short for fuzzy full-name
// matching. Use a unique printed prefix/suffix only as a lower-table hint.
export function partialUpperName(readings:NeuralReading[],extra:string[]=[]){
 const names=[...new Map([...knownVessels,...extra].map(n=>[normalizeName(n),n])).entries()];
 const votes=new Map<string,Set<string>>();
 for(const r of readings){const t=normalizeName(r.text);if(r.confidence<.55||t.length<5||!/^[A-Z]+$/.test(t))continue;
  if(names.some(([key])=>key===t))continue;
  const matches=names.filter(([key])=>key.length>t.length&&(key.startsWith(t)||key.endsWith(t)));
  if(matches.length!==1)continue;const n=matches[0][1],v=votes.get(n)??new Set();v.add(r.engine+':'+r.variant);votes.set(n,v);
 }
 const ranked=[...votes].sort((a,b)=>b[1].size-a[1].size);
 return ranked[0]&&ranked[0][1].size>=2&&(!ranked[1]||ranked[0][1].size>ranked[1][1].size)?ranked[0][0]:'';
}
