import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
const transpile=n=>ts.transpileModule(fs.readFileSync(new URL('../src/port/'+n+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText;
const gridURL='data:text/javascript;base64,'+Buffer.from(transpile('topGrid')).toString('base64');
const quantityURL='data:text/javascript;base64,'+Buffer.from(transpile('quantityEvidence')).toString('base64');
const nameURL='data:text/javascript;base64,'+Buffer.from(transpile('nameEvidence')).toString('base64');
const lowerURL='data:text/javascript;base64,'+Buffer.from(transpile('lowerEvidence')).toString('base64');
const m=await import('data:text/javascript;base64,'+Buffer.from(transpile('topMatch').replace("'./topGrid'","'"+gridURL+"'").replace("'./quantityEvidence'","'"+quantityURL+"'").replace("'./nameEvidence'","'"+nameURL+"'").replace("'./lowerEvidence'","'"+lowerURL+"'")).toString('base64'));
const cell=(column,berth,color,info={})=>({column,berth,box:{x:column*100+2,y:100,w:96,h:21},occupied:true,text:'',name:'',discharge:null,load:null,extra:false,confidence:0,leftColor:color,rightColor:color,...info});
const cyan=[198,247,254],yellow=[255,210,80],pink=[250,190,230],purple=[180,155,240];
const grid={box:{x:0,y:80,w:700,h:100},columns:7,cells:[cell(1,6,yellow,{name:'GLOVIS SUNRISE'}),cell(2,6,yellow),cell(1,7,pink,{name:'DONG A GLAUCOS'}),cell(2,7,pink),cell(3,7,pink),cell(2,4,cyan,{leftColor:undefined,name:'GRAND EAGLE'}),cell(3,4,cyan),cell(4,4,cyan),cell(5,4,purple)],sourceWidth:706};
const p=[{date:'2031-01-01',name:'GRAND EAGLE',berth:4,direction:'in',pob:'19:00'},{date:'2031-01-03',name:'GRAND EAGLE',berth:4,direction:'out',pob:'19:00'},{date:'2030-12-31',name:'GLOVIS SUNRISE',berth:6,direction:'in',pob:'11:30'},{date:'2030-12-31',name:'DONG-A GLAUCOS',berth:7,direction:'in',pob:'20:30'},{date:'2031-01-02',name:'DONG-A GLAUCOS',berth:7,direction:'out',pob:'22:00'}];
const r=m.matchTop(grid,'2030-12-30',p),day=r.filter(c=>c.column===2).sort((a,b)=>a.berth-b.berth);
assert.deepEqual(day.map(c=>c.resolvedName),['GRAND EAGLE','GLOVIS SUNRISE','DONG A GLAUCOS']);assert.equal(day[0].pilot,'19:00');assert.equal(day[0].berthTime,'');assert.equal(day[1].previousDayPlanned,true);assert.equal(r.find(c=>c.column===5).resolvedName,'');
assert.ok(day.every(c=>c.discharge===null&&c.load===null));
const lb=m.lowerVessels([{name:'GRAND EAGLE',eta:'01/1900',etb:'01/2030(04)',etd:'03/1800',confidence:95,usable:true}],'2030-12-30',['GRAND EAGLE']);assert.equal(lb[0].berthTime,'20:30');
assert.equal(m.lowerVessels([{name:'GRAND EAGLE',eta:'01/1900',etb:'01/2030(04)',etd:'03/1800',confidence:95,usable:false}],'2030-12-30',['GRAND EAGLE'])[0].berthTime,'');
assert.equal(m.matchTop(grid,'2030-12-30',p,lb).find(c=>c.column===2&&c.berth===4).berthTime,'20:30');
console.log('TOP 기재 선박명 기준 연속 색상 구간 연결, 도선/접안 및 미정 물량 분리, 다른 선박으로 색상 전환 검증 통과');

// A single recognized upper slot can still belong to a ship berthed before that slot.
const single={...grid,cells:[cell(2,6,yellow,{name:'GLOVIS SUNRISE',load:684,discharge:0})]};
const previous={name:'GLOVIS SUNRISE',raw:'GLOVIS SUNRISE',date:'2030-12-31',pilot:'',berthTime:'13:00',departureDate:'2031-01-02',departure:'11:00',berth:6,confidence:95};
const row=m.matchTop(single,'2030-12-30',[],[previous])[0];
assert.equal(row.previousDayPlanned,true);assert.equal(row.berthTime,'');assert.equal(row.load,684);
assert.equal(m.matchTop(single,'2030-12-30',[],[{...previous,date:'2031-01-01',berthTime:'22:00'}])[0].previousDayPlanned,false);
console.log('상단 첫 발견일보다 이전 TOP 접안 날짜도 연속 작업으로 인식');
