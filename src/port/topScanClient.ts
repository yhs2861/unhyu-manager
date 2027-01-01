import type {TopGrid} from './topGrid';
import type {LowerRaw} from './topMatch';
export type ScanResult={grid:TopGrid;lowerRows:LowerRaw[]};
export const cancelled=()=>new DOMException('인식을 취소했습니다.','AbortError');
export function throwIfCancelled(signal?:AbortSignal){if(signal?.aborted)throw cancelled();}
// Transfer the original RGBA buffer, rather than copying a large photograph.
// A failed, cancelled, or completed job can always be terminated by its caller.
export function runTopScanWorker(pixels:Uint8ClampedArray,width:number,height:number,grid:TopGrid,prior:LowerRaw[],progress:(n:number)=>void,signal?:AbortSignal,createWorker=()=>new Worker(new URL('./topScan.worker.ts',import.meta.url),{type:'module'}),idleMs=180000):Promise<ScanResult>{
 throwIfCancelled(signal);
 return new Promise((resolve,reject)=>{
  let worker:Worker;try{worker=createWorker();}catch(e){reject(new Error('이 기기에서 백그라운드 인식을 시작하지 못했습니다.'));return;}
  let done=false,idle:ReturnType<typeof setTimeout>|undefined,total:ReturnType<typeof setTimeout>|undefined,last=-1;
  const cleanup=()=>{if(idle)clearTimeout(idle);if(total)clearTimeout(total);signal?.removeEventListener('abort',abort);worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;worker.terminate();};
  const finish=(error?:unknown,result?:ScanResult)=>{if(done)return;done=true;cleanup();if(error)reject(error);else resolve(result!);};
  const abort=()=>finish(cancelled());
  const resetIdle=()=>{if(idle)clearTimeout(idle);idle=setTimeout(()=>finish(new Error('인식이 오래 멈춰 자동 중단했습니다. 기존 게시 자료는 그대로입니다. 다시 시도할 수 있습니다.')),idleMs);};
  worker.onmessage=e=>{if(done)return;const m=e.data;
   if(m?.type==='started'){resetIdle();return;}
   if(m?.type==='progress'&&Number.isFinite(m.value)&&m.value>last){last=m.value;resetIdle();progress(Math.max(0,Math.min(99,m.value)));return;}
   if(m?.type==='result'&&m.grid&&Array.isArray(m.lowerRows)){finish(undefined,{grid:m.grid,lowerRows:m.lowerRows});return;}
   if(m?.type==='error'){finish(new Error(typeof m.message==='string'?m.message:'표 인식 오류'));return;}
  };
  worker.onerror=()=>finish(new Error('백그라운드 인식이 중단됐습니다. 기존 게시 자료는 변경되지 않았습니다.'));
  worker.onmessageerror=()=>finish(new Error('인식 결과를 받지 못했습니다.'));
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted){abort();return;}
  resetIdle();total=setTimeout(()=>finish(new Error('인식 제한 시간을 초과했습니다. 기존 게시 자료는 그대로입니다.')),20*60*1000);
  try{
   const buffer=pixels.byteOffset===0&&pixels.byteLength===pixels.buffer.byteLength?pixels.buffer:pixels.slice().buffer;
   worker.postMessage({pixels:buffer,width,height,grid,prior},[buffer as ArrayBuffer]);
  }catch(e){finish(e);}
 });
}
