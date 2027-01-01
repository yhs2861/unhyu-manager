import {createWorker,PSM} from 'tesseract.js';
export async function recognizeTop(file:File, progress:(n:number)=>void) {
 // Browser-side OCR: image is not sent to a server. First use downloads OCR assets.
 if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw new Error('20MB 이하 이미지 파일을 선택하세요.');
 const src=await createImageBitmap(file);
 const canvas=document.createElement('canvas');
 const portrait=src.height/src.width>1.7;
 const top=portrait?Math.floor(src.height*.105):0; const height=portrait?Math.floor(src.height*.13):src.height;
 const scale=Math.min(4,2800/src.width);canvas.width=Math.round(src.width*scale);canvas.height=Math.round(height*scale);
 const ctx=canvas.getContext('2d');if(!ctx)throw new Error('이미지를 읽지 못했습니다.');
 ctx.drawImage(src,0,top,src.width,height,0,0,canvas.width,canvas.height);src.close();
 const base=new URL(import.meta.env.BASE_URL,location.href); const asset=(name:string)=>new URL('ocr/'+name,base).href;
 const worker=await createWorker('eng',1,{workerPath:asset('worker.min.js'),corePath:asset('tesseract-core-lstm.wasm.js'),langPath:asset(''),workerBlobURL:false,logger:m=>{if(m.status==='recognizing text')progress(Math.round(m.progress*100));}});
 try{await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});const r=await worker.recognize(canvas);return {text:r.data.text,confidence:r.data.confidence};}
 finally{await worker.terminate();}
}
// A cautious hint only: OCR can mix adjacent date columns. Never set work amounts or publish automatically.
export function vesselHints(raw:string):string[]{
 const hints=new Set<string>();
 for(const line of raw.split(/\r?\n/)){
  const m=line.match(/\b(?:GLOVIS|GLOV[Ss]|RCC|VIOLET|GRAND|DONG[- ]A|TRIUMPH|LEO|ARGUS|MODERN|MORNING|LAPIS|HORIZON|SIEM|PARANA)\b[ A-Za-z-]{2,34}/i);
  if(m){const val=m[0].replace(/\s+/g,' ').trim().toUpperCase();if(val.length<45)hints.add(val);}
 }
 return [...hints].slice(0,20);
}

import {gridGeometry,parseTopCell,inferFirstDate,type TopGrid,type Box} from './topGrid';
import type {LowerRaw} from './topMatch';
import {runTopScanWorker,throwIfCancelled,cancelled} from './topScanClient';
export async function recognizeTopGrid(file:File,progress:(n:number)=>void,anchor:string,signal?:AbortSignal):Promise<{grid:TopGrid|null;preview:string;cellImages:Record<string,string>;text:string;confidence:number;firstDate:string;lowerRows:LowerRaw[]}> {
 if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw new Error('20MB 이하 이미지 파일을 선택하세요.');
 throwIfCancelled(signal);
 const bitmap=await createImageBitmap(file);if(signal?.aborted){bitmap.close();throw cancelled();}
 const src=document.createElement('canvas');src.width=bitmap.width;src.height=bitmap.height;
 const ctx=src.getContext('2d',{willReadFrequently:true});if(!ctx){bitmap.close();throw new Error('이미지를 읽지 못했습니다.');}
 ctx.drawImage(bitmap,0,0);bitmap.close();
 const pixels=ctx.getImageData(0,0,src.width,src.height);throwIfCancelled(signal);
 const sourceWidth=src.width,sourceHeight=src.height;
 const grid=gridGeometry(pixels.data,src.width,src.height);
 if(!grid){const old=await recognizeTop(file,progress);return {grid:null,preview:'',cellImages:{},firstDate:'',lowerRows:[],...old};}
 function crop(b:Box,scale:number){const c=document.createElement('canvas');c.width=Math.round(b.w*scale);c.height=Math.round(b.h*scale);c.getContext('2d')!.drawImage(src,b.x,b.y,b.w,b.h,0,0,c.width,c.height);return c;}
 const preview=crop(grid.box,Math.min(3,1800/grid.box.w)).toDataURL('image/png');
 const cellImages:Record<string,string>={};
 for(const c of grid.cells.filter(c=>c.occupied)){
  const next=grid.cells.find(n=>n.berth===c.berth+1),prev=grid.cells.find(n=>n.berth===c.berth-1);
  const end=next?next.box.y-1:prev?c.box.y+(c.box.y-prev.box.y)-1:c.box.y+c.box.h;
  const box={...c.box,h:Math.max(c.box.h,Math.min(src.height,end)-c.box.y)};
  const canvas=crop(box,Math.min(3,360/box.w));let jpg=canvas.toDataURL('image/jpeg',.88);
  if(jpg.length>22000)jpg=canvas.toDataURL('image/jpeg',.65);
  if(jpg.length>22000){canvas.width=Math.min(200,canvas.width);canvas.height=Math.round(box.h*canvas.width/box.w);canvas.getContext('2d')!.drawImage(src,box.x,box.y,box.w,box.h,0,0,canvas.width,canvas.height);jpg=canvas.toDataURL('image/jpeg',.65);}
  if(jpg.length<=22000)cellImages[c.column+':'+c.berth+':'+c.box.x]=jpg;
  canvas.width=1;canvas.height=1;
 }
 const base=new URL(import.meta.env.BASE_URL,location.href),asset=(name:string)=>new URL('ocr/'+name,base).href;
 const creating=createWorker('eng',1,{workerPath:asset('worker.min.js'),corePath:asset('tesseract-core-lstm.wasm.js'),langPath:asset(''),workerBlobURL:false});
 // If cancelled during model startup, terminate as soon as the worker is ready.
 const worker=await raceAbort(creating,signal,()=>{void creating.then(w=>w.terminate()).catch(()=>{});});
 let resultText='',confidence=0,firstDate='';const lowerRows:LowerRaw[]=[];
 const abortWorker=()=>{void worker.terminate().catch(()=>{});};
 signal?.addEventListener('abort',abortWorker,{once:true});
 try{
  throwIfCancelled(signal);
  // One scan of the whole date grid, retaining physical coordinates. Never OCR the lower voyage table.
  await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
  const scale=Math.min(6,3000/grid.box.w),c=crop(grid.box,scale);
  const r=await raceAbort(worker.recognize(c,{}, {text:true,blocks:true}),signal,abortWorker);c.width=1;c.height=1;
  resultText=r.data.text;confidence=r.data.confidence;
  const words=(r.data.blocks??[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words)));
  for(const cell of grid.cells.filter(c=>c.occupied)){
   const hits=words.filter(word=>{const x=(word.bbox.x0+word.bbox.x1)/2/scale+grid.box.x,y=(word.bbox.y0+word.bbox.y1)/2/scale+grid.box.y;return x>=cell.box.x&&x<=cell.box.x+cell.box.w&&y>=cell.box.y&&y<=cell.box.y+cell.box.h;});
   const sorted=hits.sort((a,b)=>a.bbox.y0-b.bbox.y0||a.bbox.x0-b.bbox.x0);
   const lines:{y:number;words:typeof sorted}[]=[];
   for(const word of sorted){const y=(word.bbox.y0+word.bbox.y1)/2;let l=lines.find(l=>Math.abs(l.y-y)<Math.max(5,(word.bbox.y1-word.bbox.y0)*.5));if(!l){l={y,words:[]};lines.push(l);}l.words.push(word);}
   const text=lines.sort((a,b)=>a.y-b.y).map(l=>l.words.sort((a,b)=>a.bbox.x0-b.bbox.x0).map(w=>w.text).join(' ')).join('\n');
   const conf=hits.length?Math.min(...hits.map(w=>w.confidence)):0;
   const usable=cell.box.h>=45;
   Object.assign(cell,parseTopCell(text,conf,usable));
  }
  const headers=Array.from({length:grid.columns},(_,column)=>{
   const cells=grid.cells.filter(c=>c.column===column),left=Math.min(...cells.map(c=>c.box.x)),right=Math.max(...cells.map(c=>c.box.x+c.box.w));
   const text=words.filter(word=>{const x=(word.bbox.x0+word.bbox.x1)/2/scale+grid.box.x,y=(word.bbox.y0+word.bbox.y1)/2/scale+grid.box.y;return x>=left&&x<=right&&y>=grid.header.y&&y<=grid.header.y+grid.header.h;}).sort((a,b)=>a.bbox.x0-b.bbox.x0).map(w=>w.text).join(' ');
   return {column,text};
  });
  firstDate=inferFirstDate(headers,anchor);
 }finally{signal?.removeEventListener('abort',abortWorker);await worker.terminate().catch(()=>{});src.width=1;src.height=1;}
 throwIfCancelled(signal);progress(0);
 try{
  // OCR inference and pixel transforms run in a dedicated worker. Transfer
  // ownership of the original photo buffer to keep memory bounded on iOS.
  const result=await runTopScanWorker(pixels.data,sourceWidth,sourceHeight,grid,lowerRows,progress,signal);
  progress(100);
  return {grid:result.grid,preview,cellImages,text:resultText,confidence,firstDate,lowerRows:result.lowerRows};
 }catch(e){if(signal?.aborted||e instanceof Error&&e.name==='AbortError')throw cancelled();throw new Error('자동 표 인식을 완료하지 못했습니다. 기존 게시 내용은 변경되지 않았습니다. '+(e instanceof Error?e.message:''));}
}
function raceAbort<T>(promise:Promise<T>,signal?:AbortSignal,onAbort?:()=>void):Promise<T>{
 if(!signal)return promise;
 return new Promise<T>((resolve,reject)=>{
  let done=false;
  const finish=(fn:()=>void)=>{if(done)return;done=true;signal.removeEventListener('abort',abort);fn();};
  const abort=()=>finish(()=>{onAbort?.();reject(cancelled());});
  signal.addEventListener('abort',abort,{once:true});
  promise.then(v=>finish(()=>resolve(v)),e=>finish(()=>reject(e)));
  if(signal.aborted)abort();
 });
}
