import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
const tr=n=>ts.transpileModule(fs.readFileSync(new URL('../src/port/'+n+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText;
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const lowerURL=url(tr('lowerEvidence')),nameURL=url(tr('nameEvidence')),qtyURL=url(tr('quantityEvidence')),gridURL=url(tr('topGrid'));
const m=await import(url(tr('topMatch').replace("'./topGrid'","'"+gridURL+"'").replace("'./quantityEvidence'","'"+qtyURL+"'").replace("'./nameEvidence'","'"+nameURL+"'").replace("'./lowerEvidence'","'"+lowerURL+"'")));
const l=await import(lowerURL),model=await import(url(tr('model')));
const readings=(...texts)=>texts.map((text,i)=>({text,confidence:.94,engine:'v5',variant:String(i)}));
assert.deepEqual(l.parseVoyage(readings('25/157','25/157','25157')),{discharge:25,load:157,extra:false});
assert.deepEqual(l.parseVoyage(readings('2099(L)','2099(L)','2099L')),{discharge:0,load:2099,extra:false});
assert.deepEqual(l.parseVoyage(readings('TBA','TBA')),{discharge:null,load:null,extra:false});
assert.deepEqual(l.parseTimeEvidence(readings('04/1500(04)','04/1500(04)'),true),{day:4,time:'15:00',berth:4});
assert.equal(l.parseTimeEvidence(readings('04/0500','04/0600')).day,4);
assert.equal(l.parseTimeEvidence(readings('04/0500','04/0600')).time,'');
const row=(name,day,d,l)=>({name,eta:'',etb:'',etd:'',usable:true,confidence:94,nameReadings:readings(name,name),etaReadings:readings(day+'/0500',day+'/0500'),quantityReadings:readings(d+'/'+l,d+'/'+l)});
const roster=m.lowerVessels([row('Glovis Link','04',123,456),row('Morning Laura','13',12,45),row('Glovis Solomon','24',2,45),row('Glovis Challenge','03',23,67)],'2030-12-30',[]);
assert.equal(roster[0].etaDate,'2031-01-04');assert.equal(roster[1].etaDate,'2031-01-13');assert.equal(roster[3].etaDate,'2031-02-03');
const arrival=m.draftArrival(roster[0],{...model.blankShip(),id:'arrival'});assert.equal(arrival.berth,0);assert.equal(arrival.voyageDischarge,123);assert.equal(arrival.discharge,null);
const work={...model.blankShip(),id:'work',name:'WORK TEST',berth:4,berthTime:'11:00',discharge:10,load:20};
const sum=model.summarize([arrival,work]);assert.equal(sum.total,30);assert.equal(sum.arrivals.length,1);assert.equal(sum.eligible.length,1);assert.equal(model.validate({date:'2031-01-04',sourceDate:'2030-12-31',updatedAt:'2030-12-31T12:00:00Z',ships:[arrival,work]}),null);
console.log('하단 ETA 날짜/시간 충돌·월경계, 항차 전체 수량과 일일 합계 분리, 선석 미정 검증 통과');

assert.deepEqual(l.parseTimeEvidence(readings('2/22:00(07)','2/22:00(07)'),true),{day:2,time:'22:00',berth:7});

// A clipped 1440px screenshot must scale the original 708px column offsets.
const {lowerGrid}=await import(url(tr('lowerGrid')));
const width=1440,height=1400,px=new Uint8ClampedArray(width*height*4).fill(255);
const hline=(y)=>{for(let x=0;x<width;x++){const i=(y*width+x)*4;px[i]=px[i+1]=px[i+2]=100;}};
const vline=(x)=>{for(let y=700;y<height;y++){const i=(y*width+x)*4;px[i]=px[i+1]=px[i+2]=100;}};
const upper={box:{x:0,y:426,w:1439,h:268},sourceWidth:width,columns:7,cells:[]};
for(const x of [43,132,236,307,374,474,549])vline(x);
for(const y of [792,880,980,1020,1072,1122,1171,1201,1227,1257,1368])hline(y);
const boxes=lowerGrid({data:px,width,height},upper);
assert.ok(boxes.length>5);assert.ok(boxes[0].name.x>=39&&boxes[0].name.x<=46);assert.ok(boxes[0].name.w>=80&&boxes[0].name.w<=93);assert.ok(boxes[0].eta.x>=301&&boxes[0].eta.x<=312);assert.ok(boxes[0].etb.x>=369&&boxes[0].etb.x<=380);
console.log('High-resolution clipped TOP name/ETA/ETB column geometry regression passed');
