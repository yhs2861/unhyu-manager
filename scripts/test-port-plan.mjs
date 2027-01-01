import assert from 'node:assert/strict';
import ts from 'typescript';
import fs from 'node:fs';
const js=ts.transpileModule(fs.readFileSync(new URL('../src/port/model.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText;
const m=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const plan=m.demoPlan('2027-01-02');
assert.equal(m.validate(plan),null);
let totals=m.summarize(plan.ships);
assert.equal(totals.total,2840);assert.equal(totals.excluded.length,1);
assert.equal(totals.eligible.length,2);
const exact={...plan.ships[2],berthTime:'21:30'};
assert.equal(m.late(exact),false);
assert.equal(m.late({...exact,berthTime:'21:31'}),true);
assert.equal(m.late({...exact,arrived:true,berthTime:'22:40'}),true);
assert.equal(m.late({...exact,arrived:true,priorDay:true,berthTime:'22:40'}),false);
assert.equal(m.summarize([{...exact,arrived:true,priorDay:false,berthTime:''}]).unknown.length,1);
assert.equal(m.summarize([{...exact,berthTime:''}]).unknown.length,1);
assert.equal(m.summarize([{...exact,discharge:null}]).partial,true);
assert.equal(m.summarize([{...exact,extra:true}]).partial,true);
assert.notEqual(m.validate({...plan,ships:[{...plan.ships[0],load:-1}]}),null);
assert.notEqual(m.validate({...plan,ships:[plan.ships[0],plan.ships[0]]}),null);
assert.notEqual(m.validate({...plan,ships:[{...plan.ships[0],pilot:'25:00'}]}),null);
assert.equal(m.summarize([{...exact,machine:400,commercial:200}]).total,1700);
assert.equal(m.summarize([{...exact,discharge:null,load:null}]).totalUnknown,true);
assert.equal(m.summarize([{...exact,discharge:0,load:0}]).totalUnknown,false);
console.log('TOP 작업량, 21:30 경계, 미정/+α, 장비 중복 제외, 입력검증 통과');

// Regression: Jan 2 actual screenshot-shaped published records. No rescan,
// migration, pilot time substitution, or voyage totals are needed.
const date='2027-01-02', ship=(name,berth,v)=>({...m.blankShip(),name,berth,...v});
const sun=ship('GLOVIS SUN',4,{berthTime:'15:00',etbDate:date,etbTime:'15:00',discharge:390,load:0});
const eagle=ship('GRAND EAGLE',5,{berthTime:'07:30',discharge:null,load:null});
const sunrise=ship('GLOVIS SUNRISE',6,{etbDate:'2026-12-31',etbTime:'13:00',etdDate:'2027-01-03',etdTime:'11:00',discharge:0,load:684});
const glaucos=ship('DONG A GLAUCOS',7,{discharge:1128,load:2508,topRemarks:[{text:'991<G.Sunrise, HDS(H&H) 2',uncertain:false}]});
const rows=[sun,eagle,sunrise,glaucos],before=JSON.stringify(rows);
const jan2=m.summarize(rows,date);
assert.equal(jan2.eligible.length,4);assert.equal(jan2.total,4710);assert.equal(jan2.d,1518);assert.equal(jan2.l,3192);
assert.equal(jan2.partial,true);assert.equal(jan2.totalUnknown,false);assert.deepEqual(jan2.unknown.map(s=>s.name),['DONG A GLAUCOS']);
assert.equal(m.berthStatus(sunrise,date),'prior');
assert.equal(JSON.stringify(rows),before,'posted TOP data must not be rewritten');
const fromLower=ship('LOWER ONLY',4,{arrivalOnly:true,discharge:999,load:999,berthTime:'12:00'});
assert.equal(m.summarize([...rows,fromLower],date).total,4710);
for(const time of ['21:30','21:31','23:59']) {
 const x={...sun,berthTime:'',etbTime:time};
 assert.equal(m.summarize([x],date).total,time==='21:30'?390:0);
 assert.equal(m.summarize([{...x,etbDate:'2027-01-01'}],date).total,390);
}
assert.equal(m.summarize([{...glaucos,previousDayPlanned:true,berthTime:'23:00'}],date).total,3636);
assert.equal(m.summarize([{...glaucos,etbDate:'2027-01-03',etbTime:'23:00'}],date).total,3636);
assert.equal(m.summarize([{...glaucos,etbDate:'2027-01-03',etbTime:'23:00'}],date).unknown.length,1);
assert.equal(m.summarize([{...glaucos,load:null}],date).total,1128);
assert.equal(m.summarize([{...glaucos,pilot:'23:00'}],date).total,3636,'POB is not ETB');
assert.equal(m.summarize([glaucos],date).partial,false);
console.log('1/2 TOP 화면 회귀: 4척 4,710대 이상; 전날 접안·접안 미정 포함, 21:30 경계, 하단·도선시간 제외 검증 통과');
