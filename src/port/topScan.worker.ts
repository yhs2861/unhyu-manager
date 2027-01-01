import {scanTopTables} from './scanTop';
import {releaseNeural} from './neuralOcr';
import type {TopGrid} from './topGrid';
import type {LowerRaw} from './topMatch';

type Request={pixels:ArrayBuffer;width:number;height:number;grid:TopGrid;prior:LowerRaw[]};
const scope=self as unknown as {onmessage:((e:MessageEvent<Request>)=>void)|null;postMessage:(v:unknown)=>void;close:()=>void};
scope.onmessage=async(e)=>{
 const {pixels,width,height,grid,prior}=e.data;
 scope.postMessage({type:'started'});
 try{
  const result=await scanTopTables({data:new Uint8ClampedArray(pixels),width,height},grid,n=>scope.postMessage({type:'progress',value:n}),prior);
  scope.postMessage({type:'result',grid:result.grid,lowerRows:result.lowerRows});
 }catch(error){scope.postMessage({type:'error',message:error instanceof Error?error.message:'표 인식 실패'});}
 finally{await releaseNeural();scope.close();}
};
