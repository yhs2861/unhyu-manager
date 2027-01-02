// Conservative detection of the familiar full-week TOP grid. A failure is not an empty schedule.
export type Box={x:number;y:number;w:number;h:number};
export type TopCell={column:number;berth:number;box:Box;occupied:boolean;text:string;name:string;discharge:number|null;load:number|null;extra:boolean;confidence:number;occluded?:boolean;quantityUnknown?:boolean;remarks?:import('./topRemarks').Remark[];hh?:number|null;rCount?:number|null;nameReadings?:import('./neuralOcr').NeuralReading[];quantityReadings?:import('./neuralOcr').NeuralReading[];leftColor?:number[];rightColor?:number[];background?:number[]};
export type TopGrid={box:Box;header:Box;columns:number;cells:TopCell[];sourceWidth:number;sourceHeight?:number};
export function dayOffset(date:string,n:number){return new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function validDay(date:string){return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&dayOffset(date,0)===date;}
export function gridGeometry(data:Uint8ClampedArray,w:number,h:number):TopGrid|null {
 if(w<320||h<100)return null;
 const sat=(x:number,y:number)=>{const i=(y*w+x)*4;const a=data[i],b=data[i+1],c=data[i+2];return Math.max(a,b,c)-Math.min(a,b,c)>35&&Math.max(a,b,c)>140;}
 const grey=(x:number,y:number)=>{const i=(y*w+x)*4;return (data[i]+data[i+1]+data[i+2])/3;}
 // Search the upper sheet only; the shaded four berth rows are separated by narrow pale rows.
 const start=0,end=Math.min(h,Math.floor(w*.85)),scores=[];
 const lo=Math.floor(w*.06),hi=Math.floor(w*.98);
 for(let y=start;y<end;y++){let n=0;for(let x=lo;x<hi;x+=2){if(sat(x,y))n++;}scores.push(n/Math.ceil((hi-lo)/2));}
 const bands:{a:number;b:number}[]=[];
 for(let y=0;y<scores.length;){if(scores[y]<.14){y++;continue;}let a=y;while(y<scores.length&&scores[y]>=.14)y++;if(y-a>=w*.016&&y-a<=w*.12)bands.push({a,b:y});}
 let bm:{a:number;b:number}[]|null=null;
 for(let i=0;i+3<bands.length;i++){const z=bands.slice(i,i+4),height=z.map(r=>r.b-r.a),steps=z.slice(1).map((r,j)=>r.a-z[j].a),avg=steps.reduce((a,b)=>a+b,0)/3;
  if(height.every(n=>n>avg*.55&&n<avg*1.05)&&steps.every(s=>Math.abs(s-avg)<avg*.22)){bm=z;break;}}
 if(!bm)return null;
 const first=bm[0],step=(bm[3].a-first.a)/3;
 // Fit vertical header rules near the expected seven full-day columns. Reject partial/zoomed images.
 const center=first.a-Math.round(step*.23),top=Math.max(0,first.a-Math.round(step*.42));
 // Find the 6 interior day boundaries in the header; permit screenshots panned to the left.
 let xs:number[]=[];let bestFit=-Infinity;
 const contrast=(x:number)=>{let v=0,n=0;for(let y=top;y<center+Math.round(step*.15)&&y<first.a;y++){v+=(grey(x-2,y)+grey(x+2,y))/2-grey(x,y);n++;}return n?v/n:0;};
 for(let startF=0;startF<=.09;startF+=.01)for(let endF=.97;endF<=1.001;endF+=.01){
  const candidate:number[]=[Math.round(w*startF)],width=(endF-startF)/7;let strength=0,score=0;
  for(let k=1;k<7;k++){const target=w*(startF+width*k);let bestX=Math.round(target),best=-Infinity;
   for(let x=Math.max(2,Math.floor(target-w*.009));x<Math.min(w-2,Math.ceil(target+w*.009));x++){
    const v=contrast(x)-Math.abs(x-target)*.16;if(v>best){best=v;bestX=x;}
   }candidate.push(bestX);if(best>=4)strength++;score+=Math.min(35,best);
  }
  candidate.push(Math.min(w-1,Math.round(w*endF)));
  if(strength<5||candidate.some((x,i)=>i>0&&(x-candidate[i-1]<w*.10||x-candidate[i-1]>w*.17)))continue;
  if(score>bestFit){bestFit=score;xs=candidate;}
 }
 if(!xs.length)return null;
 const cells:TopCell[]=[];
 for(let column=0;column<7;column++)for(let ri=0;ri<4;ri++){
  const band=bm[ri],left=xs[column]+2,right=xs[column+1]-2,y=band.a+1,y2=band.b-1;
  // Distinguish two vessels sharing a date/berth by a sustained different cell background.
  const median=(v:number[])=>{v.sort((a,b)=>a-b);return v[Math.floor(v.length/2)]??255;};
  const colors=Array.from({length:right-left},(_,i)=>{
   const v=[[] as number[],[] as number[],[] as number[]];for(let yy=y+1;yy<y2-1;yy++){const j=(yy*w+left+i)*4;for(let c=0;c<3;c++)v[c].push(data[j+c]);}return v.map(median);
  });
  const diff=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const span=Math.max(3,Math.round((right-left)*.06)),min=Math.max(12,Math.round((right-left)*.25));
  const average=(from:number,to:number)=>[0,1,2].map(c=>median(colors.slice(from,to).map(v=>v[c])));
  const candidates:{x:number;score:number}[]=[];
  for(let i=Math.max(min,Math.floor(colors.length*.35));i<Math.min(colors.length-min,Math.ceil(colors.length*.65));i++){
   const a=average(i-span,i-1),b=average(i+1,i+span),colorDiff=diff(a,b);
   const color=(v:number[])=>Math.max(...v)>=190&&(Math.max(...v)-Math.min(...v)>=22||Math.min(...v)>=225);
   // Same or near-same colored adjacent ships can share a date. A physical
   // vertical divider spans the colored row; text strokes don't. Measure
   // sustained center contrast versus the neighboring columns independently.
   const gap=Math.max(2,Math.round(w/480)),contrasts:number[]=[];
   const x=left+i;for(let yy=y+2;yy<y2-2;yy++){let l=0,r=0;for(let d=1;d<=gap;d++){l+=grey(x-d,yy);r+=grey(x+d,yy);}contrasts.push((l+r)/(2*gap)-grey(x,yy));}
   const coverage=contrasts.filter(v=>v>8).length/Math.max(1,contrasts.length),line=median(contrasts);
   // A scrollbar or overlay may also be vertical, but continues through
   // the merged date header. A printed intra-day divider starts in the berth.
   let headerInk=0,headerCount=0;
   for(let yy=top+2;yy<first.a-2;yy++){let l=0,r=0;for(let d=1;d<=gap;d++){l+=grey(x-d,yy);r+=grey(x+d,yy);}headerCount++;if((l+r)/(2*gap)-grey(x,yy)>8)headerInk++;}
   const overlay=headerCount>=5&&headerInk/headerCount>=.78;
   const divider=coverage>=.77&&line>=12&&!overlay;
   if((colorDiff>65||divider)&&color(a)&&color(b))candidates.push({x:i,score:Math.max(colorDiff,divider?80+Math.min(100,line):0)});
  }
  const cuts=[0,colors.length];const cut=candidates.sort((a,b)=>b.score-a.score)[0];if(cut&&cuts.every(x=>Math.abs(x-cut.x)>=min))cuts.push(cut.x);
  cuts.sort((a,b)=>a-b);
  for(let k=0;k<cuts.length-1;k++){
   const x=left+cuts[k],x2=left+cuts[k+1];let count=0,col=0,sum=0,ss=0;
   for(let yy=y;yy<y2;yy++)for(let xx=x;xx<x2;xx++){const g=grey(xx,yy);count++;sum+=g;ss+=g*g;if(sat(xx,yy))col++;}
   const density=col/Math.max(1,count),std=Math.sqrt(Math.max(0,ss/count-(sum/count)**2));
   function tint(a:number,b:number):number[]|undefined{
    let count=0,good=0;const sum=[0,0,0];
    for(let yy=y+1;yy<y2-1;yy++)for(let xx=a;xx<b;xx++){count++;if(sat(xx,yy)){good++;const j=(yy*w+xx)*4;for(let c=0;c<3;c++)sum[c]+=data[j+c];}}
    return good/Math.max(1,count)>.35?sum.map(v=>Math.round(v/good)):undefined;
   }
   const edge=Math.max(2,Math.round((x2-x)*.06));
   // Ignore an empty white half created by a few colored border pixels.
   // Real white text cells still contain interior dark ink, and a partially
   // colored continuation has measurable interior color even without text.
   const insetX=Math.max(2,Math.floor((x2-x)*.08)),insetY=Math.max(2,Math.floor((y2-y)*.10));
   let interior=0,interiorTint=0,interiorInk=0;
   for(let yy=y+insetY;yy<y2-insetY;yy++)for(let xx=x+insetX;xx<x2-insetX;xx++){interior++;if(sat(xx,yy))interiorTint++;if(grey(xx,yy)<170)interiorInk++;}
   const realInk=interiorTint/Math.max(1,interior)>.025||interiorInk/Math.max(1,interior)>.006;
   cells.push({column,berth:4+ri,box:{x,y,w:x2-x,h:y2-y},occupied:(density>.08||std>12)&&realInk,text:'',name:'',discharge:null,load:null,extra:false,confidence:0,leftColor:tint(x,x+edge),rightColor:tint(x2-edge,x2),background:tint(x,x2)});
  }
 }
 const box={x:xs[0],y:top,w:xs[7]-xs[0],h:bm[3].b-top};
 return {box,header:{x:xs[0],y:top,w:xs[7]-xs[0],h:first.a-top},columns:7,cells,sourceWidth:w,sourceHeight:h};
}
// Names and numbers are only filled when OCR explicitly identifies the field at a usable resolution.
// Don't turn unknown/TBA/ambiguous OCR into zero or use the voyage-total table.
export function parseTopCell(raw:string,confidence:number,usable:boolean){
 const text=raw.trim(),lines=text.split(/\n/).map(l=>l.trim()).filter(Boolean);
 let name='',discharge:number|null=null,load:number|null=null;
 if(usable&&confidence>=65){
  const m=lines[0]?.match(/^(?:(?:GLOVIS|RCC|VIOLET|GRAND|DONG[- ]A|TRIUMPH|LEO|ARGUS|MODERN|MORNING|LAPIS|HORIZON|SIEM|PARANA)\s+[A-Za-z][A-Za-z -]{1,45})(?:[- ]?\d{1,2}(?:st|nd|rd|th))?$/i);
  if(m)name=m[0].toUpperCase();
 }
 if(usable&&confidence>=80&&name&&!/\bTBA\b/i.test(text)){
  const values={D:[] as number[],L:[] as number[]};
  for(const m of text.matchAll(/(?:^|[\s/])([0-9][0-9,]{0,5})\s*\(([DL])\)/gi)){
   const n=Number(m[1].replace(/,/g,''));if(Number.isInteger(n)&&n<=100000)values[m[2].toUpperCase() as 'D'|'L'].push(n);
  }
  discharge=values.D.length===1?values.D[0]:null;load=values.L.length===1?values.L[0]:null;
 }
 return {text,name,discharge,load,extra:/\+\s*(?:α|a\b)/i.test(text),confidence};
}
export function inferFirstDate(headers:{column:number;text:string}[],anchor:string):string {
 if(!validDay(anchor))return '';
 const weekday=['SUN','MON','TUE','WED','THU','FRI','SAT'];
 const evidence=headers.flatMap(h=>{
  const m=h.text.toUpperCase().match(/\b(SUN|MON|TUE|WED|THU|FRI|FRH|SAT)\s*([0-9ODTSILZB|/().\[\] ]{2,10})/);
  if(!m)return [];
  const digits=m[2].replace(/[OD]/g,'0').replace(/[TIL|]/g,'1').replace(/S/g,'3').replace(/Z/g,'2').replace(/B/g,'8').replace(/[^0-9]/g,'');
  if(digits.length<2)return [];
  const d=Number(digits.slice(-2));return d>=1&&d<=31?[{column:h.column,day:d,weekday:weekday.indexOf(m[1]==='FRH'?'FRI':m[1])}]:[];
 });
 const scores=Array.from({length:15},(_,i)=>dayOffset(anchor,i-7)).map(first=>({first,matches:new Set(evidence.filter(h=>{const d=dayOffset(first,h.column);return Number(d.slice(8))===h.day&&new Date(d+'T00:00:00Z').getUTCDay()===h.weekday;}).map(h=>h.column)).size})).sort((a,b)=>b.matches-a.matches);
 return scores[0].matches>=2&&scores[0].matches>scores[1].matches?scores[0].first:'';
}
