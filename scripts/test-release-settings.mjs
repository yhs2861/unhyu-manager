import { build } from 'esbuild';
const result = await build({
  bundle: true, format: 'esm', platform: 'node', target: 'node20', write: false,
  stdin: { resolveDir: process.cwd(), loader: 'ts', sourcefile: 'release-settings.test.ts',
    contents: String.raw`
import assert from 'node:assert/strict';
import { getSettings, saveSettings, resetSettings } from './src/storage/SettingsStorage';
import { createSettingsForm, mergeSettingsForm, settingsFormDirty, SettingsEditError, isValidUnhyuInput } from './src/utils/settingsForm';
import { applyRecordToSettings } from './src/utils/recordSettings';
import { getCurrentAnnualVacationRemaining as annual, getAnnualVacationBalances } from './src/utils/annualVacation';
import { getSpecialVacationRemaining as special } from './src/utils/specialVacation';
import { withDataWrite } from './src/storage/dataWrite';
import { getRecords, replaceRecords } from './src/storage/LocalStorage';
import { restoreBackup } from './src/storage/backup';
import { getUnhyuBalanceAtDate, setUnhyuBalanceAtDate } from './src/utils/unhyuBalance';
import type { DailyRecord } from './src/types/dailyRecord';
const data=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
Object.defineProperty(globalThis,'navigator',{value:{locks:{request:async (_key,fn)=>fn()}}});
const date='2027-01-01', july='2027-07-01';
const fixtures={...getSettings(),isSetupCompleted:true,checkupVacation:1,carryOverUnhyu:8,birthdayMonth:1,birthdayDay:31};
function record(date:string,kind:string):DailyRecord{return {id:date+kind,date,productWork:'day',carWork:'none',productPoint:1,carPoint:0,difference:-1,absence:false,vacationType:kind as any,vacationUsages:{[kind]:1},memo:'fixture',createdAt:'',updatedAt:''};}
const records=[record('2027-01-02','ilhyu'), record('2027-01-03','special'), record('2027-01-04','checkup')];
const open=()=>getSettings();
const readRaw=()=>data.get('unhyu-manager-settings');
const apply=async (opened,form=createSettingsForm(opened,date),basis=opened,setupCompleted=true,validateAll=false)=>withDataWrite(()=>{
  const latest=getSettings();
  return saveSettings({...mergeSettingsForm(form,basis,opened,latest,date,validateAll),isSetupCompleted:setupCompleted});
});
replaceRecords([]);saveSettings(fixtures);const screenA=open();
assert.equal(annual(screenA,date),6);assert.equal(special(screenA,date),1);
const unchanged=createSettingsForm(screenA,date);
let current=screenA;for(const r of records)current=applyRecordToSettings(current,r,1);
await withDataWrite(()=>{replaceRecords(records);saveSettings(current);});
assert.equal(annual(getSettings(),date),5);assert.equal(special(getSettings(),date),0);assert.equal(getSettings().checkupVacation,0);
assert.equal(settingsFormDirty(unchanged,screenA,screenA,date),false,'a concurrent deduction is not a form edit');
const saved=await apply(screenA,{...unchanged,birthdayMonth:'2',birthdayDay:'29'});
assert.equal(annual(saved,date),5);assert.equal(annual(saved,july),6);assert.equal(special(saved,date),0);assert.equal(saved.checkupVacation,0);assert.equal(saved.birthdayDay,29);assert.equal(getRecords().length,3);
console.log('일휴 6→5, 특휴 1→0, 검진 1→0 동시 차감 후 오래 열어둔 생일 설정 저장: 모든 차감 유지');
const beforeConflict=readRaw();
await assert.rejects(()=>apply(screenA,{...unchanged,firstHalfAnnual:'4'}),SettingsEditError);
assert.equal(readRaw(),beforeConflict,'conflicting edit must not write storage');
await assert.rejects(()=>apply(screenA,{...unchanged,specialVacation:'2'}),SettingsEditError);
assert.equal(readRaw(),beforeConflict);
await assert.rejects(()=>apply(screenA,{...unchanged,checkupVacation:'0',birthdayMonth:'3'}),SettingsEditError);
assert.equal(readRaw(),beforeConflict);
const screenB=open();const formB=createSettingsForm(screenB,date);
const corrected=await apply(screenB,{...formB,firstHalfAnnual:'4'});
assert.equal(annual(corrected,date),4);assert.equal(special(corrected,date),0);
console.log('동일 항목의 실제 수정 충돌은 저장 거부, 새로 열고 의도한 조정만 적용');
const stable=open(), form=createSettingsForm(stable,date);
for(const change of [
 {firstHalfAnnual:'-3'}, {firstHalfAnnual:'1.5'}, {firstHalfAnnual:'Infinity'}, {firstHalfAnnual:'9007199254740992'},
 {secondHalfAnnual:'-1'}, {specialVacation:'-1'}, {checkupVacation:'2'}, {birthdayMonth:'13'}, {birthdayDay:'-1'}, {birthdayDay:'31'}, {birthdayMonth:'0'}, {birthdayMonth:'2',birthdayDay:'30'},
]){
  const raw=readRaw();await assert.rejects(()=>apply(stable,{...form,...change}),SettingsEditError,JSON.stringify(change));assert.equal(readRaw(),raw);
}
await assert.rejects(()=>apply(stable,{...form,birthdayMonth:'4',birthdayDay:'31'}),SettingsEditError);
await assert.rejects(()=>apply(stable,{...form,birthdayMonth:'3',birthdayDay:'31'},{...stable,birthdayCalendarType:'lunar'}),SettingsEditError);
assert.equal(isValidUnhyuInput(''),false);assert.equal(isValidUnhyuInput('NaN'),false);assert.equal(isValidUnhyuInput('0.25'),false);assert.equal(isValidUnhyuInput('9007199254740992'),false);
assert.equal(isValidUnhyuInput('-0.5'),true);assert.equal(isValidUnhyuInput('8.5'),true);
const validLunar=await apply(stable,{...form,birthdayMonth:'2',birthdayDay:'30'},{...stable,birthdayCalendarType:'lunar',birthdayLeapMonth:true});
assert.equal(validLunar.birthdayDay,30);assert.equal(validLunar.birthdayLeapMonth,true);
console.log('음수/소수/비정상 일휴 및 검진·월일 범위 거부, 유효 양력 윤일·음력 30일·0.5 운휴 허용');
const empty=await apply(validLunar,{...createSettingsForm(validLunar,date),birthdayMonth:'0',birthdayDay:'0'},{...validLunar,birthdayCalendarType:'solar'});
assert.equal(empty.birthdayMonth,0);assert.equal(empty.birthdayDay,0);assert.equal(empty.birthdayLeapMonth,false);
const beforeRestart=open();await apply(beforeRestart,createSettingsForm(beforeRestart,date),beforeRestart,false);
const setup=open(), setupForm=createSettingsForm(setup,date);
let concurrent=applyRecordToSettings(setup,record('2027-01-05','ilhyu'),1);
saveSettings(concurrent);
const confirmed=await apply(setup,setupForm,setup,true,true);
assert.equal(annual(confirmed,date),3);assert.equal(confirmed.isSetupCompleted,true);
await assert.rejects(()=>apply(setup,setupForm,setup,true,true),SettingsEditError);
console.log('초기설정 다시하기 중 잔여량 차감 보존 및 다른 화면에서 초기설정 완료 시 오래된 저장 거부');
const beta=open(); const betaForm=createSettingsForm(beta,date);
const betaBalances=getAnnualVacationBalances(beta,date);
const invalid={...betaForm,firstHalfAnnual:'2',birthdayMonth:'2',birthdayDay:'31'};
assert.throws(()=>mergeSettingsForm(invalid,beta,beta,beta,date),SettingsEditError);
assert.deepEqual(getAnnualVacationBalances(beta,date),betaBalances,'failed merge did not alter shared balance map');
assert.equal(annual(beta,date),3);
const withFuture={...beta,annualVacationByYear:{...beta.annualVacationByYear,'2028':{firstHalfAnnual:3,secondHalfAnnual:2}}};
saveSettings(withFuture);
const restored=restoreBackup({version:'2.2.22',settings:withFuture,records:getRecords(),summary:[]});
assert.equal(annual(restored,'2028-01-01'),3);
assert.equal(getRecords().length,3);
const reset=resetSettings(true);
assert.equal(reset.isSetupCompleted,true);
assert.equal(annual(reset,'2028-01-01'),3);
assert.equal(getRecords().length,3);
console.log('유효한 과거 백업·기록 보존, 원자적 명시 초기화에서 다른 연도 잔여량 유지');
` },
});
await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
