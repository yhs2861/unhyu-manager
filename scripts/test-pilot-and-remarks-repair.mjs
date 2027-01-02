import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
const memo=new Map();const url=n=>{if(memo.has(n))return memo.get(n);const code=ts.transpileModule(fs.readFileSync(new URL('../src/port/'+n+'.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext}}).outputText.replace(/from ['"]\.\/([a-zA-Z0-9]+)['"]/g,(_,d)=>`from '${url(d)}'`);const v='data:text/javascript;base64,'+Buffer.from(code).toString('base64');memo.set(n,v);return v;};
const {matchCallTimes,formatCallTime}=await import(url('pilotMatch'));const {repairRemarks}=await import(url('remarksRepair'));const {blankShip,validate,summarize}=await import(url('model'));
const ship={...blankShip(),name:'GRAND EAGLE',berth:4,previousDayPlanned:true,etbDate:'2031-01-02',etbTime:'02:30',etdDate:'2031-01-03',etdTime:'18:00',load:1260,discharge:380};const row=(date,direction,pob,name='GRAND EAGLE',berth=4)=>({date,direction,pob,name,berth});
const feed=[row('2031-01-02','in','01:00'),row('2031-01-03','out','19:00'),row('2031-01-03','in','12:00','GLOVIS SUN'),row('2031-01-03','in','12:00','GRAND EAGLE',5)];
let m=matchCallTimes(ship,'2031-01-03',feed);assert.equal(formatCallTime(m.officialIn),'1/2 01:00');assert.equal(formatCallTime(m.berth),'1/2 02:30');assert.equal(formatCallTime(m.officialOut),'1/3 19:00');assert.equal(formatCallTime(m.leave),'1/3 18:00');
assert.equal(matchCallTimes(ship,'2031-01-04',feed.filter(r=>r.berth===4)).officialIn,null);assert.equal(matchCallTimes({...ship,etbTime:''},'2031-01-03',feed).berth,null);assert.equal(matchCallTimes(ship,'2031-01-03',[...feed,row('2031-01-02','in','03:00')]).officialIn,null);assert.equal(matchCallTimes(ship,'2031-01-03',feed.filter(r=>r.berth===5)).officialBerth,5);
// Conflicting TOP berth/time: official source wins, both timestamps stay distinct.
const changed=matchCallTimes({...ship,pilot:'07:30'},'2031-01-03',[row('2031-01-02','in','01:15','GRAND EAGLE',5),row('2031-01-03','out','20:00','GRAND EAGLE',5)]);assert.equal(changed.officialBerth,5);assert.equal(changed.berthConflict,true);assert.equal(formatCallTime(changed.displayPilot),'1/2 01:15');assert.equal(formatCallTime(changed.berth),'1/2 02:30');assert.equal(formatCallTime(changed.officialOut),'1/3 20:00');
const pending=matchCallTimes({...ship,pilot:'07:30'},'2031-01-03',[row('2031-01-02','in',null)]);assert.equal(formatCallTime(pending.displayPilot),'1/2 시간 미정');
const delayed=matchCallTimes(ship,'2031-01-03',[row('2031-01-04','in','09:00','GRAND EAGLE',5)]);assert.equal(delayed.delayed,true);assert.equal(formatCallTime(delayed.displayPilot),'1/4 09:00');assert.equal(delayed.timeConflict,true);
assert.equal(matchCallTimes(ship,'2031-01-03',[row('2031-01-03','in','09:00','OTHER SHIP',4)]).officialBerth,null);
// Synthetic feed with a date discrepancy: use the source date.
assert.equal(formatCallTime(matchCallTimes(ship,'2031-01-03',[row('2031-01-01','in','22:00'),row('2031-01-03','out','19:00')]).officialIn),'1/1 22:00');
// TOP first and a single official warning: a synthetic discrepancy.
const {compareTopSchedule}=await import(url('topComparison'));
const captured={...ship,berth:4,etbDate:'2031-01-01',etbTime:'20:30',etdDate:'2031-01-03',etdTime:'18:00',pilot:'22:00'};
const cmp=compareTopSchedule(captured,'2031-01-01',[row('2031-01-01','in','22:00'),row('2031-01-03','out','19:00')]);assert.equal(formatCallTime(cmp.berth),'1/1 20:30');assert.equal(formatCallTime(cmp.leave),'1/3 18:00');assert.equal(cmp.incomingDifference,false);assert.ok(cmp.reasons.includes('TOP 이안 예정과 차이'));assert.equal(formatCallTime(cmp.officialIn),'1/1 22:00');assert.equal(formatCallTime(cmp.officialOut),'1/3 19:00');
const good=compareTopSchedule(captured,'2031-01-01',[row('2031-01-01','in','19:00'),row('2031-01-03','out','17:30')]);assert.equal(good.reasons.length,0);
const differentBerth=compareTopSchedule(captured,'2031-01-01',[row('2031-01-01','in','22:00','GRAND EAGLE',5)]);assert.equal(differentBerth.officialBerth,5);assert.ok(differentBerth.reasons.includes('선석 차이'));assert.equal(captured.berth,4);
assert.equal(compareTopSchedule(captured,'2031-01-01',[]).reasons.length,0);
const etaCmp=compareTopSchedule({...captured,etaDate:'2031-01-01',etaTime:'19:00'},'2031-01-01',[row('2031-01-01','in','19:30')]);assert.equal(formatCallTime(etaCmp.eta),'1/1 19:00');assert.ok(etaCmp.reasons.includes('TOP 도선 예정과 차이'));
const d='2031-01-04',am={...blankShip(),name:'RCC AMSTERDAM',berth:5,load:1767,discharge:0,previousDayPlanned:true},sun={...blankShip(),name:'GLOVIS SUNRISE',berth:6,load:750,discharge:0,previousDayPlanned:true};const plan={date:d,sourceDate:'2030-12-31',updatedAt:new Date().toISOString(),ships:[am,sun]};const patch=(name,berth,text,date=d)=>({date,name,berth,topRemarks:[{text,uncertain:false}]});
const patches=[patch('RCC AMSTERDAM',5,'620<G.Eagle, 32<G.Link, 155<T.Ace'),patch('GLOVIS SUNRISE',6,'282<D.A.Glaucos-2, 74<G.Sun'),patch('RCC AMSTERDAM',4,'wrong berth'),patch('GLOVIS SUNRISE',6,'wrong day','2031-01-05')];const repaired=repairRemarks(plan,patches);assert.equal(repaired.updated,2);assert.equal(repaired.matched,2);assert.equal(validate(repaired.plan),null);assert.equal(summarize(repaired.plan.ships).total,summarize(plan.ships).total);assert.equal(repaired.plan.ships[0].topRemarks[0].text,patches[0].topRemarks[0].text);assert.equal(repairRemarks(repaired.plan,patches).updated,0);assert.equal(repairRemarks(plan,[patches[0],patches[0]]).matched,0);assert.equal(repaired.plan.ships[1].load,750);assert.equal(plan.ships[0].topRemarks,undefined);assert.equal(repairRemarks({...plan,ships:[{...am,sourceHint:'관리자 수정',topRemarks:[{text:'수정 완료',uncertain:false}]}]},patches).updated,0);
const a5={...plan,date:'2031-01-05',ships:[{...blankShip(),name:'RCC ANTWERP',berth:5,load:3522,discharge:779}]};assert.equal(repairRemarks(a5,[patch('RCC ANTWERP',5,'Japan 328','2031-01-05')]).plan.ships[0].topRemarks[0].text,'Japan 328');
console.log('날짜가 넘어가는 GRAND EAGLE 입항·접안·출항·이안 독립 표시, 다른 선박/선석·불명확·종료 항차 배제, 기존 TOP 날짜별 연결비고만 보강 및 기존 작업량 보존 검증 통과');

const {vesselLocation,validIMO}=await import(url('vesselLocation'));
for(const [name,imo] of Object.entries({'GRAND EAGLE':'9267663','GLOVIS SUNRISE':'9702405','DONG-A GLAUCOS-2nd':'9441867','GLOVIS SPLENDOR':'9702431','GLOVIS CHORUS':'9158604','LEO SPIRIT':'9620695','GLOVIS CONDOR-1st':'9414876','GLOVIS LINK-1st':'1044364','RCC AMSTERDAM':'9660798','GLOVIS SUN':'9749568','GLOVIS CENTURY':'9590589','RCC ANTWERP':'9441623','RCC COMPASS':'9441611','TRIUMPH ACE':'9209506'})){assert.ok(validIMO(imo));assert.equal(vesselLocation(name).imo,imo);assert.equal(vesselLocation(name).url,'https://www.vesselfinder.com/?imo='+imo);}
assert.ok(vesselLocation('GLOVIS LINK').alternative.includes('1044364'));assert.equal(vesselLocation('GLOVIS SUNRISE','9267663').imo,'9702405');assert.equal(vesselLocation('UNKNOWN SHIP','1234567').verified,false);assert.equal(vesselLocation('UNKNOWN SHIP').imo,'');assert.equal(vesselLocation('UNKNOWN SHIP').url,'https://www.vesselfinder.com/vessels');console.log('공개 선박 식별번호 예시 자동 연결, 항차 접미사·동명 주의·새 선박 직접 검색 및 유효 IMO 검증 통과');

const ep=await import(url('employeePreview'));assert.equal(ep.previewSnapshot(),null);ep.beginPreview('a','reader');assert.equal(ep.previewSnapshot(),null);ep.beginPreview('a','admin');assert.deepEqual(ep.previewFor('a','admin'),{account:'a',seen:null});assert.equal(ep.previewFor('a','reader'),null);assert.equal(ep.previewFor('b','admin'),null);ep.seenPreview('b','admin','r1');assert.equal(ep.previewFor('a','admin').seen,null);ep.seenPreview('a','admin','r1');assert.equal(ep.previewFor('a','admin').seen,'r1');ep.endPreview('b');assert.equal(ep.previewFor('a','admin').seen,'r1');ep.endPreview('a');assert.equal(ep.previewSnapshot(),null);ep.beginPreview('a','admin');assert.equal(ep.previewFor('a','admin').seen,null);ep.endPreview('a');console.log('직원 미리보기 관리자 전용/계정 격리/새 확인 기록/종료 초기화 검증 통과');

// Synthetic legacy evidence hint; no company schedule or quantities included.

const conflictHint='TOP 상·하단 선박 이름 대조 · 하단 접안 선석 상이(상단 7번 / 하단 5번 판독, 확인 필요) · 하단 TOP 접안 12/31 22:40 · 이안 1/2 22:10 · AI 수량 교차 확인';
const saved40={...blankShip(),name:'DONG A GLAUCOS-2ND',berth:7,sourceHint:conflictHint,discharge:1152,load:2400,etbDate:'',etbTime:'',etdDate:'',etdTime:''};
const official40=[row('2030-12-31','in','20:10','DONG-A GLAUCOS',7),row('2031-01-02','out','22:10','DONG-A GLAUCOS',7)];
const fixed=compareTopSchedule(saved40,'2031-01-02',official40);
assert.equal(formatCallTime(fixed.berth),'12/31 22:40');assert.equal(formatCallTime(fixed.leave),'1/2 22:10');assert.equal(fixed.officialBerth,7);assert.deepEqual(fixed.reasons,[]);
const {hasTopLowerBerthMismatch,shipStatusLabel,berthStatus,recoveredTopTimes}=await import(url('model'));
assert.equal(hasTopLowerBerthMismatch(saved40),true);
assert.equal(berthStatus(saved40,'2031-01-02'),'prior');assert.equal(summarize([saved40],'2031-01-02').total,3552);assert.equal(saved40.etbDate,'');
assert.ok(compareTopSchedule(saved40,'2031-01-02',[row('2031-01-02','out','23:00','DONG-A GLAUCOS',7)]).reasons.includes('TOP 이안 예정과 차이'));
assert.equal(recoveredTopTimes({...saved40,sourceHint:'관리자 수정'},'2031-01-02'),null);
assert.equal(recoveredTopTimes(saved40,'2031-01-04'),null);
assert.equal(recoveredTopTimes({...saved40,berth:6},'2031-01-02'),null);
assert.equal(formatCallTime(compareTopSchedule({...saved40,berthTime:'08:30'},'2031-01-02',[]).berth),'1/2 08:30');
const sameDay={...saved40,sourceHint:conflictHint.replace('12/31 22:40','1/2 22:40')};
assert.equal(summarize([sameDay],'2031-01-02').total,3552);
const validLate={...sameDay,sourceHint:sameDay.sourceHint.replace('이안 1/2 22:10','이안 1/3 02:00')};assert.equal(summarize([validLate],'2031-01-02').total,0);
console.log('Synthetic legacy schedule: recovered TOP ETB/ETD, same official schedule hides redundant box, distinct berth warning, unchanged original/quantity, manual and invalid-date guards.');

const example={...blankShip(),name:'GLOVIS SUN-2ND',berth:4,etaDate:'2031-01-02',etaTime:'06:00',etbDate:'2031-01-02',etbTime:'08:00',etdDate:'2031-01-03',etdTime:'18:00',discharge:390,load:0};
const officialSix=row('2031-01-02','in','06:00','GLOVIS SUN',4),officialSeven=row('2031-01-02','in','07:00','GLOVIS SUN',4);
const mismatchExample=compareTopSchedule(example,'2031-01-02',[officialSeven]);
assert.equal(formatCallTime(mismatchExample.eta),'1/2 06:00');assert.equal(formatCallTime(mismatchExample.officialIn),'1/2 07:00');assert.deepEqual(mismatchExample.reasons,['TOP 도선 예정과 차이']);
assert.deepEqual(compareTopSchedule(example,'2031-01-02',[officialSix]).reasons,[]);
assert.equal(example.etaTime,'06:00');
const unread={...example,etaDate:'',etaTime:''};assert.equal(compareTopSchedule(unread,'2031-01-02',[officialSeven]).eta,null);
console.log('TOP 06:00 stays primary, pilot 07:00 in discrepancy only; matching 06:00 hides warning, unknown TOP never copied.');

const now=Date.parse('2031-01-02T10:06:00+09:00');
assert.deepEqual(shipStatusLabel(saved40,'2031-01-02',now),{text:'접안 중(TOP 기준)',tone:'done'});
assert.notEqual(shipStatusLabel(saved40,'2031-01-02',Date.parse('2031-01-02T23:00:00+09:00')).text,'접안 중(TOP 기준)');
assert.notEqual(shipStatusLabel({...saved40,sourceHint:'',etbDate:'',etdDate:''},'2031-01-02',now).text,'접안 중(TOP 기준)');
assert.equal(shipStatusLabel(example,'2031-01-02',Date.parse('2031-01-02T05:00:00+09:00')).text,'예정');
assert.equal(shipStatusLabel(example,'2031-01-02',now).text,'접안 중(TOP 기준)');
assert.equal(shipStatusLabel({...example,berthTime:''},'2031-01-03',now).text,'계속 작업 예정'); // upcoming date: no assertion of actual arrival
const otherBerth=compareTopSchedule(saved40,'2031-01-02',[row('2031-01-02','out','22:10','DONG-A GLAUCOS',6)]);assert.ok(otherBerth.reasons.includes('선석 차이'));

// Equal/missing/ambiguous ETA or POB is not a discrepancy. Only a real
// TOP/official difference renders the corresponding field, not the other ones.
const outSame=row('2031-01-03','out','18:00','GLOVIS SUN',4);
const onlyEta=compareTopSchedule(example,'2031-01-02',[officialSeven,outSame]);
assert.deepEqual([onlyEta.incomingDifference,onlyEta.outgoingDifference,onlyEta.berthDifference],[true,false,false]);
const berthOnly=compareTopSchedule(example,'2031-01-02',[{...officialSix,berth:5},{...outSame,berth:5}]);
assert.deepEqual(berthOnly.reasons,['선석 차이']);
assert.deepEqual([berthOnly.incomingDifference,berthOnly.outgoingDifference,berthOnly.berthDifference],[false,false,true]);
const both=compareTopSchedule(example,'2031-01-02',[{...officialSeven,berth:5},{...outSame,berth:5}]);
assert.deepEqual(both.reasons,['선석 차이','TOP 도선 예정과 차이']);
assert.deepEqual(compareTopSchedule({...example,etaDate:'',etaTime:'',etbDate:'',etbTime:'',etdDate:'',etdTime:''},'2031-01-02',[officialSeven,outSame]).reasons,[]);
assert.deepEqual(compareTopSchedule(example,'2031-01-02',[{...officialSix,pob:null},{...outSame,pob:null}]).reasons,[]);
assert.deepEqual(compareTopSchedule(example,'2031-01-02',[officialSix,officialSeven]).reasons,[]);
assert.deepEqual(compareTopSchedule({...example,etaDate:'',etaTime:''},'2031-01-02',[{...officialSeven,pob:'09:00'}]).reasons,[]);
assert.deepEqual(compareTopSchedule(example,'2031-01-02',[officialSix,{...outSame,pob:'19:00'}]).reasons,['TOP 이안 예정과 차이']);
const delayedKnown=compareTopSchedule(example,'2031-01-02',[{...officialSix,date:'2031-01-03'}]);assert.deepEqual(delayedKnown.reasons,['TOP 도선 예정과 차이']);
const etaOnly=compareTopSchedule({...example,etbDate:'',etbTime:'',etdDate:'',etdTime:''},'2031-01-02',[officialSeven]);assert.equal(etaOnly.eta.time,'06:00');assert.equal(etaOnly.berth,null);assert.deepEqual(etaOnly.reasons,['TOP 도선 예정과 차이']);
console.log('TOP priority, field-specific official discrepancies, missing/ambiguous data and independent ETA verified.');
