import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync('public/sw.js','utf8').replace('__BUILD_VERSION__','test-r2').replace('/*__BUILD_ASSETS__*/ []','["assets/index-TEST.js","assets/index-TEST.css"]');
const cacheMap=new Map(),events={},base='/unhyu-manager/';
const response=(body,init={})=>new Response(body,{status:200,headers:{'content-type':'text/plain'},...init});
let fetchOptions;let unavailable=false,brokenAsset=false,skip=false,claimed=false;
const key=r=>typeof r==='string'?r:new URL(r.url).pathname;
const caches={
 async open(name){if(!cacheMap.has(name))cacheMap.set(name,new Map());const m=cacheMap.get(name);return {put:async(r,v)=>m.set(key(r),v),match:async r=>m.get(key(r))};},
 keys:async()=>[...cacheMap.keys()],delete:async name=>cacheMap.delete(name)
};
const self={registration:{scope:'https://example.test'+base},location:{origin:'https://example.test'},addEventListener:(name,fn)=>events[name]=fn,skipWaiting:async()=>{skip=true;},clients:{claim:async()=>{claimed=true;}}};
vm.runInNewContext(src,{self,caches,URL,Response,fetch:async (r,options)=>{fetchOptions=options;if(unavailable)throw Error('offline');if(brokenAsset&&key(r).endsWith('.js'))return new Response('missing',{status:404});return response(key(r)===base?'APP SHELL':'asset');}});
const fireWait=(name)=>{let promise;events[name]({waitUntil:v=>{promise=v;}});return promise};
const fetchEvent=(pathname,destination,mode='cors')=>{let promise;events.fetch({request:{url:'https://example.test'+pathname,method:'GET',destination,mode},respondWith:v=>{promise=v;}});return promise};
const previous=await caches.open('unhyu-manager-test-r1');await previous.put(base,response('OLD COMPLETE SHELL'));brokenAsset=true;await assert.rejects(fireWait('install'));assert.equal(skip,false);assert(cacheMap.has('unhyu-manager-test-r1'));assert.equal(await (await previous.match(base)).text(),'OLD COMPLETE SHELL');
brokenAsset=false;await fireWait('install');assert.equal(skip,true);await fireWait('activate');assert.equal(claimed,true);assert(!cacheMap.has('unhyu-manager-test-r1'));
assert.equal(await (await fetchEvent(base,'document','navigate')).text(),'APP SHELL');assert.equal(fetchOptions.cache,'no-store');
unavailable=true;assert.equal(await (await fetchEvent(base,'document','navigate')).text(),'APP SHELL');
assert.equal(await (await fetchEvent(base+'assets/index-TEST.js','script')).text(),'asset');
assert.equal(fetchEvent(base+'port-data/weather.json',''),undefined);
assert.equal(fetchEvent('/outside',''),undefined);
console.log('Offline launch, required asset failure rollback, versioned cache, and mutable-feed bypass passed.');
