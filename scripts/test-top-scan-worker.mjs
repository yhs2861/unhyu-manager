import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/port/topScanClient.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ES2020}}).outputText;
const {runTopScanWorker}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const grid={cells:[],columns:7,box:{x:0,y:0,w:16,h:16},header:{x:0,y:0,w:16,h:2},sourceWidth:16};
class FakeWorker{
 onmessage=null;onerror=null;onmessageerror=null;
 stopped=false;sent=null;
 postMessage(message,transfer){this.sent=structuredClone(message,{transfer});}
 terminate(){this.stopped=true;}
 emit(message){this.onmessage?.({data:message});}
}
const pixels=()=>new Uint8ClampedArray(16*16*4);
let w=new FakeWorker(),p=pixels(),xs=[];
let end=runTopScanWorker(p,16,16,grid,[],n=>xs.push(n),undefined,()=>w,1000);
assert.equal(p.byteLength,0,'pixel transfer does not duplicate input');
w.emit({type:'started'});w.emit({type:'progress',value:34});w.emit({type:'progress',value:20});w.emit({type:'result',grid,lowerRows:[]});
assert.deepEqual(await end,{grid,lowerRows:[]});assert.deepEqual(xs,[34]);assert.equal(w.stopped,true);assert.equal(w.onmessage,null);
w=new FakeWorker();const controller=new AbortController();
end=runTopScanWorker(pixels(),16,16,grid,[],()=>{},controller.signal,()=>w,1000);
controller.abort();await assert.rejects(end,{name:'AbortError'});assert.equal(w.stopped,true);
w=new FakeWorker();end=runTopScanWorker(pixels(),16,16,grid,[],()=>{},undefined,()=>w,15);await assert.rejects(end,/자동 중단/);assert.equal(w.stopped,true);
w=new FakeWorker();end=runTopScanWorker(pixels(),16,16,grid,[],()=>{},undefined,()=>w,1000);w.onerror({});await assert.rejects(end,/중단/);assert.equal(w.stopped,true);
console.log('사진 원본 버퍼 전송, Worker 진행률·즉시 취소·정지 시간초과·오류 종료 검증 통과');
