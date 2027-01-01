import { APP_VERSION } from '../appVersion';
import { RECORDS_STORAGE_KEY } from './LocalStorage';
import { SETTINGS_STORAGE_KEY } from './SettingsStorage';
import { SUMMARIES_STORAGE_KEY } from './SummaryStorage';
import { validateBackup, type BackupFile } from './backup';

export const AUTO_BACKUP_EVENT = 'unhyu-manager-auto-backup-updated';
export const AUTO_BACKUP_DB = 'unhyu-manager-local-backup-v1';
const STORE = 'snapshots';
const SLOT = 'latest';
export type PrimarySnapshot = { fingerprint:string; backup:BackupFile|null; recordsMissing:boolean; settingsMissing:boolean };
export type AutomaticBackup = { id:'latest'; savedAt:string; backup:BackupFile; protected:boolean };
type Mode = 'initialize'|'commit'|'restore';

export function capturePrimary():PrimarySnapshot {
  try {
    const records=localStorage.getItem(RECORDS_STORAGE_KEY),settings=localStorage.getItem(SETTINGS_STORAGE_KEY),summary=localStorage.getItem(SUMMARIES_STORAGE_KEY);
    const fingerprint=JSON.stringify([records,settings,summary]);
    if(settings===null)return {fingerprint,backup:null,recordsMissing:records===null,settingsMissing:true};
    try {
      const backup=validateBackup({version:APP_VERSION,settings:JSON.parse(settings),records:records===null?[]:JSON.parse(records),summary:summary===null?[]:JSON.parse(summary)});
      return {fingerprint,backup,recordsMissing:records===null,settingsMissing:false};
    } catch {return {fingerprint,backup:null,recordsMissing:records===null,settingsMissing:false};}
  } catch {return {fingerprint:'unavailable',backup:null,recordsMissing:true,settingsMissing:true};}
}

export function decideAutomaticBackup(previous:AutomaticBackup|null,before:PrimarySnapshot,after:PrimarySnapshot,mode:Mode,now:string):AutomaticBackup|null{
  // A damaged/missing primary must never replace the last known-good snapshot.
  // Once protected, an explicit restore is the only operation that clears it.
  if(mode!=='restore'&&previous){
    const suspicious = (s:PrimarySnapshot)=>!s.backup||s.settingsMissing||(s.recordsMissing&&previous.backup.records.length>0);
    if(previous.protected||suspicious(before)||suspicious(after)||(mode==='initialize'&&!!after.backup&&after.backup.records.length<previous.backup.records.length)){
      return previous.protected?previous:{...previous,protected:true};
    }
    if(mode==='initialize'||before.fingerprint===after.fingerprint)return previous;
  }
  if(!after.backup||!after.backup.settings.isSetupCompleted)return previous;
  if(mode==='commit'&&before.fingerprint===after.fingerprint)return previous;
  return {id:SLOT,savedAt:now,backup:{...after.backup,exportedAt:now},protected:false};
}

function validateStored(value:unknown):AutomaticBackup|null{
  if(!value||typeof value!=='object')return null;
  const v=value as AutomaticBackup;
  if(v.id!==SLOT||!Number.isFinite(Date.parse(v.savedAt))||typeof v.protected!=='boolean')throw new Error('자동 백업 정보가 올바르지 않습니다.');
  return {...v,backup:validateBackup(v.backup)};
}

let stateError='';
export function automaticBackupError(){return stateError;}
function notify(error=''){
  stateError=error;
  if(typeof window!=='undefined')window.dispatchEvent(new Event(AUTO_BACKUP_EVENT));
}
async function open():Promise<IDBDatabase>{
  if(typeof indexedDB==='undefined')throw new Error('이 브라우저는 자동 백업을 지원하지 않습니다.');
  return new Promise((resolve,reject)=>{
    let done=false;
    const req=indexedDB.open(AUTO_BACKUP_DB,1);
    const timer=setTimeout(()=>{done=true;reject(new Error('자동 백업 저장소 연결 지연'));},2500);
    const fail=(error:unknown)=>{if(done)return;done=true;clearTimeout(timer);reject(error);};
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'id'});};
    req.onerror=()=>fail(req.error??new Error('자동 백업 저장소 연결 실패'));
    req.onblocked=()=>fail(new Error('다른 화면에서 자동 백업 저장소를 사용 중입니다.'));
    req.onsuccess=()=>{if(done){req.result.close();return;}done=true;clearTimeout(timer);req.result.onversionchange=()=>req.result.close();resolve(req.result);};
  });
}
async function readOrUpdate(transform?:(old:AutomaticBackup|null)=>AutomaticBackup|null):Promise<AutomaticBackup|null>{
  const db=await open();
  return new Promise((resolve,reject)=>{
    let output:AutomaticBackup|null=null,done=false;
    const tx=db.transaction(STORE,transform?'readwrite':'readonly');
    const timer=setTimeout(()=>{if(done)return;done=true;try{tx.abort();}catch{}db.close();reject(new Error('자동 백업 저장 지연'));},2500);
    const finish=(error?:unknown)=>{if(done)return;done=true;clearTimeout(timer);db.close();if(error)reject(error);else resolve(output);};
    tx.oncomplete=()=>finish();
    tx.onerror=()=>finish(tx.error??new Error('자동 백업 저장 실패'));
    tx.onabort=()=>finish(tx.error??new Error('자동 백업 저장 취소'));
    const store=tx.objectStore(STORE),req=store.get(SLOT);
    req.onsuccess=()=>{
      try{
        const old=validateStored(req.result);
        output=transform?transform(old):old;
        if(transform&&output&&output!==old)store.put(output);
      }catch(e){try{tx.abort();}catch{}finish(e);}
    };
    req.onerror=()=>finish(req.error??new Error('자동 백업 조회 실패'));
  });
}
export function readAutomaticBackup(){return readOrUpdate();}
export async function initializeAutomaticBackup(){
  const task=async()=>{const before=capturePrimary();try{await readOrUpdate(old=>capturePrimary().fingerprint===before.fingerprint?decideAutomaticBackup(old,before,before,'initialize',new Date().toISOString()):old);notify();}catch{notify('자동 백업을 확인하지 못했습니다. 기존 근태 기록은 유지됩니다.');}};
  if(typeof navigator!=='undefined'&&navigator.locks)return navigator.locks.request('unhyu-manager-data-write',task);
  return task();
}
export async function refreshAutomaticBackup(before:PrimarySnapshot,restore=false){
  try {
    const after=capturePrimary();
    if(!restore&&before.fingerprint===after.fingerprint)return;
    await readOrUpdate(old=>capturePrimary().fingerprint===after.fingerprint?decideAutomaticBackup(old,before,after,restore?'restore':'commit',new Date().toISOString()):old);
    notify();
  } catch {notify('자동 백업을 갱신하지 못했습니다. 기존 근태 기록은 유지됩니다.');}
}
