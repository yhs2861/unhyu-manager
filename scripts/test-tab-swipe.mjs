import {build} from 'esbuild';
const r=await build({bundle:true,platform:'node',format:'esm',write:false,stdin:{resolveDir:process.cwd(),loader:'ts',contents:String.raw`
import assert from 'node:assert/strict';
import {swipeTabDestination as swipe,mainTabPaths} from './src/utils/tabSwipe';
for(let i=0;i<mainTabPaths.length-1;i++){
  assert.equal(swipe(mainTabPaths[i],{x:300,y:200},{x:150,y:205},180,393),mainTabPaths[i+1]);
  assert.equal(swipe(mainTabPaths[i+1],{x:100,y:200},{x:255,y:205},180,393),mainTabPaths[i]);
}
assert.equal(swipe('/',{x:100,y:200},{x:255,y:205},180,393),undefined);
assert.equal(swipe('/settings',{x:300,y:200},{x:150,y:205},180,393),undefined);
assert.equal(swipe('/input',{x:310,y:200},{x:260,y:202},180,393),undefined);
assert.equal(swipe('/input',{x:300,y:200},{x:150,y:400},180,393),undefined);
assert.equal(swipe('/input',{x:10,y:200},{x:180,y:205},180,393),undefined);
assert.equal(swipe('/input',{x:390,y:200},{x:220,y:205},180,393),undefined);
assert.equal(swipe('/port-ships',{x:300,y:200},{x:150,y:205},180,393),undefined);
assert.equal(swipe('/input',{x:300,y:200},{x:150,y:205},1500,393),undefined);
console.log('좌우 탭 이동, 끝 화면, 짧은·세로·가장자리·상세화면 스와이프 차단 검증 통과');
`}});
await import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
