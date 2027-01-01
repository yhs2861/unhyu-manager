// On-device English PP-OCR models. Source photo never leaves this browser.
import type {Box} from './topGrid';
import type * as Ort from 'onnxruntime-web/wasm';
export type NeuralReading={text:string;confidence:number;engine:'v4'|'v5'|'v6';variant:string;candidate?:{text:string;score:number;margin:number}};
type Ver='v4'|'v5'|'v6';
const assets=()=>new URL('ocr-neural/',new URL(import.meta.env.BASE_URL,location.href));
let runtime:Promise<typeof Ort>|null=null;
const sessions:Partial<Record<Ver,Promise<{session:Ort.InferenceSession;labels:string[]}>>>={};
async function getRuntime(){
 if(!runtime)runtime=import('onnxruntime-web/wasm').then(ort=>{
  ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;
  ort.env.wasm.wasmPaths={wasm:new URL('ort-wasm-simd-threaded.wasm',assets()).href,mjs:new URL('ort-wasm-simd-threaded.mjs',assets()).href};
  return ort;
 });
 return runtime;
}
async function model(v:Ver){
 if(!sessions[v])sessions[v]=(async()=>{const ort=await getRuntime();const [session,res]=await Promise.all([ort.InferenceSession.create(new URL('en-'+v+'.onnx',assets()).href,{executionProviders:['wasm'],graphOptimizationLevel:'all'}),fetch(new URL('en-'+v+'.json',assets()))]);if(!res.ok)throw new Error('문자 모델 목록을 읽지 못했습니다.');return {session,labels:await res.json() as string[]};})();
 return sessions[v]!;
}
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
function cubic(x:number){const a=-.75,v=Math.abs(x);return v<=1?(a+2)*v*v*v-(a+3)*v*v+1:v<2?a*v*v*v-5*a*v*v+8*a*v-4*a:0;}
function lanczos(x:number){const v=Math.abs(x);if(v<1e-8)return 1;if(v>=4)return 0;return Math.sin(Math.PI*v)*Math.sin(Math.PI*v/4)/(Math.PI*Math.PI*v*v/4);}
export type RGB={data:Uint8ClampedArray;width:number;height:number};
function resample(src:RGB,w:number,h:number,mode:'cubic'|'linear'|'lanczos'):RGB{
 const output=new Uint8ClampedArray(w*h*4),radius=mode==='lanczos'?4:mode==='linear'?1:2;
 const weight=mode==='lanczos'?lanczos:mode==='cubic'?cubic:(v:number)=>Math.max(0,1-Math.abs(v));
 const xs=Array.from({length:w},(_,x)=>{const p=(x+.5)*src.width/w-.5,k=Math.floor(p);return Array.from({length:radius*2},(_,i)=>{const q=k-radius+1+i;return {i:clamp(q,0,src.width-1),w:weight(p-q)};});});
 const ys=Array.from({length:h},(_,y)=>{const p=(y+.5)*src.height/h-.5,k=Math.floor(p);return Array.from({length:radius*2},(_,i)=>{const q=k-radius+1+i;return {i:clamp(q,0,src.height-1),w:weight(p-q)};});});
 // Separable interpolation mirrors the native recognition experiment.
 const tmp=new Float32Array(w*src.height*3);
 for(let y=0;y<src.height;y++)for(let x=0;x<w;x++)for(const a of xs[x]){const j=(y*src.width+a.i)*4,k=(y*w+x)*3;for(let c=0;c<3;c++)tmp[k+c]+=src.data[j+c]*a.w;}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=(y*w+x)*4;const v=[0,0,0];for(const a of ys[y]){const j=(a.i*w+x)*3;for(let c=0;c<3;c++)v[c]+=tmp[j+c]*a.w;}for(let c=0;c<3;c++)output[k+c]=v[c];output[k+3]=255;}
 return {data:output,width:w,height:h};
}
function clip(source:RGB,box:Box,pad:number):RGB{
 const x=clamp(box.x-pad,0,source.width-1),y=clamp(box.y-pad,0,source.height-1),w=clamp(box.x+box.w+pad,x+1,source.width)-x,h=clamp(box.y+box.h+pad,y+1,source.height)-y,d=new Uint8ClampedArray(w*h*4);
 for(let r=0;r<h;r++){const j=((y+r)*source.width+x)*4;d.set(source.data.subarray(j,j+w*4),r*w*4);}
 return {width:w,height:h,data:d};
}
type Variant={pad:number;scale:number;mode:'cubic'|'lanczos'|'linear';gray:boolean;label:string};
const variants:Variant[]=[
 {pad:1,scale:5,mode:'cubic',gray:false,label:'color-pad'},
 {pad:0,scale:5,mode:'cubic',gray:false,label:'color'},
 {pad:0,scale:5,mode:'cubic',gray:true,label:'contrast'},
 {pad:1,scale:8,mode:'lanczos',gray:false,label:'detail'},
];
function preprocess(source:RGB,box:Box,v:Variant):{data:Float32Array;width:number}{
 let r=clip(source,box,v.pad),sc=v.scale;
 r=resample(r,r.width*sc,r.height*sc,v.mode);
 if(v.gray){let min=255,max=0;const gs=new Float32Array(r.width*r.height);for(let i=0;i<gs.length;i++){const idx=i*4,g=.299*r.data[idx]+.587*r.data[idx+1]+.114*r.data[idx+2];gs[i]=g;min=Math.min(min,g);max=Math.max(max,g);}
  for(let i=0;i<gs.length;i++){const g=255*(gs[i]-min)/Math.max(1,max-min);for(let c=0;c<3;c++)r.data[i*4+c]=g;}
 }
 const pad=sc,w=r.width+2*pad,h=r.height+2*pad,data=new Uint8ClampedArray(w*h*4).fill(255);for(let y=0;y<r.height;y++)data.set(r.data.subarray(y*r.width*4,(y+1)*r.width*4),((y+pad)*w+pad)*4);
 const rw=Math.ceil(w/h*48),width=Math.max(320,rw);
 const resized=resample({data,width:w,height:h},rw,48,'linear'),buf=new Float32Array(3*48*width);
 for(let y=0;y<48;y++)for(let x=0;x<rw;x++){const i=(y*rw+x)*4;for(let channel=0;channel<3;channel++)buf[channel*48*width+y*width+x]=resized.data[i+2-channel]/127.5-1;}
 return {data:buf,width};
}
export async function recognizeNeural(source:RGB,box:Box,version:Ver='v5',passes=2,dictionary:string[]=[]):Promise<NeuralReading[]>{
 if(box.h<3||box.w<6)return [];
 const {session,labels}=await model(version),ort=await getRuntime();
 const results:NeuralReading[]=[];
 for(const v of variants.slice(0,passes)){
  const {data,width}=preprocess(source,box,v);
  if(width>1800)continue;
  const input=new ort.Tensor('float32',data,[1,3,48,width]);
  const output=await session.run({x:input}).finally(()=>input.dispose());
  try{const tensor=output[session.outputNames[0]],scores=tensor.data as Float32Array;
  const chars=tensor.dims[2],steps=tensor.dims[1];if(chars!==labels.length)throw new Error('OCR 문자 모델 불일치');
  let text='',sum=0,n=0,last=-1;
  for(let t=0;t<steps;t++){let id=0,best=-Infinity;for(let j=0;j<chars;j++)if(scores[t*chars+j]>best){best=scores[t*chars+j];id=j;}if(id!==last&&id!==0){text+=labels[id];sum+=best;n++;}last=id;}
  if(text.trim()){const candidate=dictionary.length?scoreDictionary(scores,steps,chars,labels,text,dictionary):undefined;results.push({text:text.trim(),confidence:n?sum/n:0,engine:version,variant:v.label,...(candidate?{candidate}:{})});}
  }finally{for(const tensor of Object.values(output))tensor.dispose();}
 }
 return results;
}
export async function releaseNeural(){for(const v of ['v4','v5','v6'] as Ver[]){const p=sessions[v];if(p){try{await (await p).session.release();}catch{}delete sessions[v];}}}
// Locate separate ink lines inside a TOP cell; do not confuse cargo and the heading or adjacent date.
export function inkLines(source:RGB,box:Box):Box[]{
 const {x,y,w,h}=box;if(w<8||h<8)return [];
 const px=(xx:number,yy:number)=>{const i=(yy*source.width+xx)*4;return (source.data[i]+source.data[i+1]+source.data[i+2])/3;};
 const values:number[]=[];for(let yy=y+1;yy<y+h-1;yy++)for(let xx=x+2;xx<x+w-2;xx++)values.push(px(xx,yy));
 values.sort((a,b)=>a-b);const bg=values[Math.floor(values.length*.85)]??255;
 const rows=Array.from({length:h},(_,j)=>{let s=0;for(let i=2;i<w-2;i++)s+=Math.max(0,bg-px(x+i,y+j)-10);return s;});
 const max=Math.max(...rows);if(max<30)return [];
 const spans:{a:number;b:number}[]=[];
 for(let j=1;j<h-1;){if(rows[j]<max*.085){j++;continue;}const a=j;while(j<h-1&&rows[j]>=max*.085)j++;if(j-a>=2)spans.push({a,b:j});}
 return spans.map(s=>({x,y:y+Math.max(0,s.a-1),w,h:Math.min(h,s.b+1)-Math.max(0,s.a-1)}));
}
export function trimInk(source:RGB,box:Box):Box{
 const p=clip(source,box,0),gs:number[]=[];for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){const i=(y*p.width+x)*4;gs.push((p.data[i]+p.data[i+1]+p.data[i+2])/3);}
 const sorted=[...gs].sort((a,b)=>a-b),bg=sorted[Math.floor(sorted.length*.85)]??255;
 const cols=Array.from({length:p.width},(_,x)=>{let s=0;for(let y=1;y<p.height-1;y++)s+=Math.max(0,bg-gs[y*p.width+x]-12);return s;});
 const max=Math.max(...cols);if(max<20)return box;
 // Cargo text starts near the left side; don't let a remote vertical grid rule widen the crop.
 const spans:{a:number;b:number}[]=[];for(let i=1;i<cols.length-1;){if(cols[i]<max*.13){i++;continue;}const a=i;while(i<cols.length-1&&cols[i]>=max*.13)i++;spans.push({a,b:i});}
 if(!spans.length)return box;
 let start=spans[0].a,end=spans[0].b;
 for(const s of spans.slice(1)){if(s.a-end>Math.max(4,box.h*.75))break;end=s.b;}
 return {x:box.x+Math.max(0,start-2),y:box.y,w:Math.min(box.w,end+2)-Math.max(0,start-2),h:box.h};
}

// Isolate the text footprint instead of feeding an entire wide, colored grid cell.
export function tightText(source:RGB,box:Box):Box{
 const px=(xx:number,yy:number)=>{const i=(yy*source.width+xx)*4;return Math.max(source.data[i],source.data[i+1],source.data[i+2]);};
 const col=Array(box.w).fill(0),row=Array(box.h).fill(0);
 for(let j=0;j<box.h;j++){const vals=Array.from({length:box.w},(_,i)=>px(box.x+i,box.y+j)).sort((a,b)=>a-b);const bg=vals[Math.floor(vals.length*.85)]??255;
  for(let i=2;i<box.w-2;i++){const d=Math.max(0,bg-px(box.x+i,box.y+j)-12);if(d>=7){col[i]+=d;row[j]+=d;}}
 }
 const mx=Math.max(...col),my=Math.max(...row);if(mx<20||my<30)return box;
 const xs=col.map((v,i)=>v>=Math.max(15,mx*.13)?i:-1).filter(i=>i>=0);
 const ys=row.map((v,i)=>v>=Math.max(15,my*.075)?i:-1).filter(i=>i>=0);
 if(!xs.length||!ys.length)return box;
 const l=Math.max(0,xs[0]-1),r=Math.min(box.w,xs[xs.length-1]+2),t=Math.max(0,ys[0]-1),b=Math.min(box.h,ys[ys.length-1]+2);
 return r-l>=6&&b-t>=3?{x:box.x+l,y:box.y+t,w:r-l,h:b-t}:box;
}
export function whiteInk(source:RGB,box:Box):RGB{
 const s=clip(source,box,0),out=new Uint8ClampedArray(s.data.length);
 // Highest color channel retains the text contrast on saturated yellow/green backgrounds.
 const vals=Array.from({length:s.width*s.height},(_,i)=>Math.max(s.data[i*4],s.data[i*4+1],s.data[i*4+2]));
 const sorted=[...vals].sort((a,b)=>a-b),bg=sorted[Math.floor(sorted.length*.85)]??255,fg=sorted[Math.floor(sorted.length*.07)]??0;
 for(let i=0;i<vals.length;i++){const value=clamp((vals[i]-fg)*255/Math.max(20,bg-fg),0,255);out[i*4]=out[i*4+1]=out[i*4+2]=value;out[i*4+3]=255;}
 return {data:out,width:s.width,height:s.height};
}
export function textBands(source:RGB,box:Box):Box[]{
 const px=(xx:number,yy:number)=>{const i=(yy*source.width+xx)*4;return Math.max(source.data[i],source.data[i+1],source.data[i+2]);};
 const scores=Array.from({length:box.h},(_,j)=>{const vals=Array.from({length:box.w-4},(_,i)=>px(box.x+i+2,box.y+j)).sort((a,b)=>a-b);const bg=vals[Math.floor(vals.length*.85)]??255;return vals.reduce((s,v)=>s+Math.max(0,bg-v-12),0);});
 const max=Math.max(...scores);if(max<40)return [];
 const bands:{a:number;b:number}[]=[];for(let y=0;y<box.h;){if(scores[y]<max*.085){y++;continue;}const a=y;while(y<box.h&&scores[y]>=max*.085)y++;if(y-a>=2)bands.push({a,b:y});}
 return bands.map((v,i)=>tightText(source,{x:box.x,y:box.y+Math.max(i?bands[i-1].b:0,v.a-1),w:box.w,h:Math.min(box.h,i+1<bands.length?bands[i+1].a:box.h,v.b+1)-Math.max(i?bands[i-1].b:0,v.a-1)})).filter(b=>b.h>=3);
}
export async function recognizeTextLine(source:RGB,box:Box,passes=2,dictionary:string[]=[]):Promise<NeuralReading[]>{
 const tight=tightText(source,box),norm=whiteInk(source,tight),b={x:0,y:0,w:norm.width,h:norm.height};
 const a=await recognizeNeural(source,tight,'v5',passes,dictionary),c=await recognizeNeural(norm,b,'v5',passes,dictionary);
 return [...a,...c.map(r=>({...r,variant:'white-'+r.variant}))];
}

// CTC sequence likelihood checks a constrained vessel dictionary against the actual
// model's character probabilities rather than correcting names solely by edit distance.
function logAdd(a:number,b:number){if(a===-Infinity)return b;if(b===-Infinity)return a;const m=Math.max(a,b);return m+Math.log1p(Math.exp(Math.min(a,b)-m));}
function scoreDictionary(scores:Float32Array,steps:number,chars:number,labels:string[],greedy:string,words:string[]){
 const idx=new Map(labels.map((v,i)=>[v,i]));const logs=Float64Array.from(scores,v=>Math.log(Math.max(1e-12,v)));
 const seqScore=(s:string)=>{
  const ids=[...s].map(c=>idx.get(c)??-1);if(ids.some(i=>i<1)||ids.length>steps)return -Infinity;
  const seq=[0,...ids.flatMap(i=>[i,0])];let prev=new Float64Array(seq.length).fill(-Infinity);prev[0]=logs[0];if(seq.length>1)prev[1]=logs[seq[1]];
  for(let t=1;t<steps;t++){const next=new Float64Array(seq.length).fill(-Infinity);for(let k=0;k<seq.length;k++){let p=prev[k];if(k>0)p=logAdd(p,prev[k-1]);if(k>1&&seq[k]!==0&&seq[k]!==seq[k-2])p=logAdd(p,prev[k-2]);next[k]=p+logs[t*chars+seq[k]];}prev=next;}
  return logAdd(prev[seq.length-1],prev[seq.length-2]??-Infinity);
 };
 const greedyScore=seqScore(greedy),ranked=words.map(text=>({text,score:seqScore(text)})).filter(v=>Number.isFinite(v.score)).sort((a,b)=>b.score-a.score);
 if(!ranked.length)return undefined;const best=ranked[0],normalize=(s:string)=>s.toUpperCase().replace(/[^A-Z0-9]/g,''),second=ranked.find(v=>normalize(v.text)!==normalize(best.text));
 return {text:best.text,score:(best.score-greedyScore)/Math.max(1,best.text.length),margin:second?(best.score-second.score)/Math.max(1,best.text.length):1};
}

// The UI scrollbar in a screenshot is not a spreadsheet column or a character.
// Detect a sustained narrow dark band in the right edge and exclude those pixels.
export function screenOverlay(source:RGB,box:Box):number|null{
 const g=(x:number,y:number)=>{const i=(y*source.width+x)*4;return (source.data[i]+source.data[i+1]+source.data[i+2])/3;};
 const scores:{x:number;v:number}[]=[];const radius=Math.max(6,Math.round(source.width*.018));
 for(let x=Math.max(box.x,Math.floor(source.width*.85));x<source.width-radius;x++){
  let hit=0,n=0;for(let y=box.y+2;y<box.y+box.h-2;y+=2){const local=Math.max(g(x-radius,y),g(x+radius,y));if(local-g(x,y)>65)hit++;n++;}
  if(hit/Math.max(1,n)>.58)scores.push({x,v:hit/n});
 }
 for(let i=0;i<scores.length-3;i++)if(scores[i+3].x-scores[i].x<=4)return scores[i].x-1;
 return null;
}

// Intensify the channel with the strongest foreground/background separation,
// important for green/yellow/cyan cells where luminance hides fine strokes.
export function channelInk(source:RGB,box:Box):RGB{
 const src=clip(source,box,0),out=new Uint8ClampedArray(src.data.length);
 const channels=[0,1,2].map(c=>Array.from({length:src.width*src.height},(_,i)=>src.data[i*4+c]));
 const bounds=channels.map(a=>{const b=[...a].sort((a,b)=>a-b);return {lo:b[Math.floor(b.length*.08)],hi:b[Math.floor(b.length*.86)]};});
 let c=0;for(let i=1;i<3;i++)if(bounds[i].hi-bounds[i].lo>bounds[c].hi-bounds[c].lo)c=i;
 const {lo,hi}=bounds[c];for(let i=0;i<channels[c].length;i++){const x=clamp((channels[c][i]-lo)/Math.max(16,hi-lo),0,1),v=255*Math.pow(x,1.15);out[i*4]=out[i*4+1]=out[i*4+2]=v;out[i*4+3]=255;}
 return {data:out,width:src.width,height:src.height};
}

// A translucent scrollbar changes the background color column by column.
// Estimate that local background from the cell itself; do not invent pixels
// behind an opaque overlay. The returned black/white image uses only observed ink.
export function normalizeColumnBackground(source:RGB,box:Box):RGB{
 const im=clip(source,box,0),out=new Uint8ClampedArray(im.data.length);
 const bg=Array.from({length:im.width},(_,x)=>[0,1,2].map(c=>{
  const vals=Array.from({length:Math.max(1,im.height-4)},(_,j)=>im.data[((j+2)*im.width+x)*4+c]).sort((a,b)=>a-b);
  return vals[Math.floor(vals.length*.85)]??255;
 }));
 for(let y=0;y<im.height;y++)for(let x=0;x<im.width;x++){
  const i=(y*im.width+x)*4,base=bg[x],max=Math.max(...base);
  let stroke=0,weight=0;
  for(let c=0;c<3;c++)if(base[c]>=Math.max(35,max*.55)){const w=base[c]/Math.max(1,max);stroke+=Math.max(0,(base[c]-im.data[i+c])/Math.max(35,base[c]))*w;weight+=w;}
  const v=255*(1-clamp((stroke/Math.max(weight,.01)-.035)*1.48,0,1));out[i]=out[i+1]=out[i+2]=v;out[i+3]=255;
 }
 return {data:out,width:im.width,height:im.height};
}
