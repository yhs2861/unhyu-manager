import {initializeApp} from 'firebase/app';
import {getAuth, GoogleAuthProvider, signInWithPopup, signInAnonymously, signOut, onAuthStateChanged, type User} from 'firebase/auth';
import {getFirestore, doc, collection, getDoc, setDoc, onSnapshot, serverTimestamp, query, where, orderBy, limit, getDocsFromServer, getDocFromServer, Bytes, runTransaction, writeBatch, updateDoc, deleteField, type Unsubscribe} from 'firebase/firestore';
import {generateAccessCode,accessCodeProof,normalizeStaffName,validStaffName} from './accessCode';
import {demoPlan,validate,dateKst,type Plan} from './model';
import {dayOffset} from './topGrid';
import {repairRemarks,type RemarkPatch} from './remarksRepair';
import {prepareCapture,assembleCapture,demoImage,validPublication,MAX_CHUNKS,noticeFor,assertManualEdit,nextUpdatedAt,type TopNotice,type ManualEditVersion,type TopPublication} from './topPublication';
export type Role='guest'|'pending'|'reader'|'admin';
export type Member={uid:string;email:string;name:string;role:'pending'|'reader'|'admin';access?:'code';registeredAt?:string};
export const DEMO=import.meta.env.VITE_PORT_DEMO==='1';
const config={apiKey:import.meta.env.VITE_PORT_FIREBASE_API_KEY,authDomain:import.meta.env.VITE_PORT_FIREBASE_AUTH_DOMAIN,projectId:import.meta.env.VITE_PORT_FIREBASE_PROJECT_ID,appId:import.meta.env.VITE_PORT_FIREBASE_APP_ID};
const app=!DEMO&&Object.values(config).every(Boolean)?initializeApp(config,'port-info'):null;
const auth=app?getAuth(app):null,db=app?getFirestore(app):null;
export const configured=!!app;
const key='unhyu-port-demo-plan-v1';
const roleKey='unhyu-port-demo-role-v1';
const demoCodeRole='unhyu-port-demo-code-reader-v1';
const demoInviteKey='unhyu-port-demo-invite-v1';
const event='port-plan-change';
const metaKey='unhyu-port-demo-top-meta-v1';
const approved=(role:Role)=>role==='admin'||role==='reader';
const seenKey=(uid:string)=>'unhyu-port-top-seen:'+uid;
export function accountKey(role:Role,uid?:string){return approved(role)?DEMO?'demo-'+role:uid??'':'';}
const topRef=()=>doc(db!,'portTop','latest');
const chunkRef=(i:number)=>doc(db!,'portTopImages','chunk-'+String(i).padStart(2,'0'));
export function watchTop(role:Role,cb:(meta:TopPublication|null)=>void,onError:()=>void=()=>{}):Unsubscribe{
 if(!approved(role)){cb(null);return()=>{};}
 if(DEMO){const load=()=>{try{const m=JSON.parse(localStorage.getItem(metaKey)||'null');cb(validPublication(m)?m:null);}catch{cb(null);}};load();window.addEventListener(event,load);window.addEventListener('storage',load);return()=>{window.removeEventListener(event,load);window.removeEventListener('storage',load);};}
 if(!db){cb(null);return()=>{};}
 return onSnapshot(topRef(),s=>{const m=s.data();cb(validPublication(m)?m:null);},()=>{cb(null);onError();});
}
type Seen={revision:string;updatedAt:string};
function localSeen(uid:string):Seen|null{try{return JSON.parse(localStorage.getItem(seenKey(uid))||'null');}catch{return null;}}
function storeSeen(uid:string,seen:Seen){const old=localSeen(uid);if(!old||old.updatedAt<=seen.updatedAt)try{localStorage.setItem(seenKey(uid),JSON.stringify(seen));}catch{}}
export function watchSeen(role:Role,uid:string,cb:(revision:string|null)=>void):Unsubscribe{
 if(!approved(role)||!uid){cb(null);return()=>{};}
 const load=()=>cb(localSeen(uid)?.revision??null);load();window.addEventListener(event,load);window.addEventListener('storage',load);
 const stop=!DEMO&&db?onSnapshot(doc(db,'portTopSeen',uid),s=>{const seen=s.data() as Seen|undefined;if(seen&&typeof seen.revision==='string'&&typeof seen.updatedAt==='string'){storeSeen(uid,seen);load();}},()=>{}):()=>{};
 return()=>{stop();window.removeEventListener(event,load);window.removeEventListener('storage',load);};
}
export async function markTopSeen(role:Role,uid:string,meta:TopNotice){
 if(!approved(role)||!uid)return;
 const seen={revision:meta.revision,updatedAt:meta.updatedAt};
 storeSeen(uid,seen);window.dispatchEvent(new Event(event));
 if(!DEMO&&db&&auth?.currentUser?.uid===uid){const ref=doc(db,'portTopSeen',uid);await runTransaction(db,async tx=>{const old=(await tx.get(ref)).data() as Seen|undefined;if(!old||old.updatedAt<=seen.updatedAt)tx.set(ref,seen);});}
}
export async function readTopCapture(role:Role,meta:TopPublication):Promise<Blob>{
 if(!approved(role))throw new Error('승인된 회원만 원본을 볼 수 있습니다.');
 if(DEMO){const image=await demoImage('read',meta.revision);if(!image)throw new Error('원본이 없습니다.');return image;}
 if(!db||!auth?.currentUser)throw new Error('로그인이 필요합니다.');
 const docs=await Promise.all(Array.from({length:meta.chunks},(_,i)=>getDocFromServer(chunkRef(i))));
 const parts=docs.map(d=>{const data=d.data();if(!data||!(data.bytes instanceof Bytes))throw new Error('원본 캡처를 불러오지 못했습니다.');return {revision:data.revision,bytes:data.bytes.toUint8Array()};});
 return assembleCapture(meta,parts);
}
export function watchRole(callback:(r:Role,u:User|null)=>void):Unsubscribe {
 if(DEMO){const update=()=>callback((sessionStorage.getItem(roleKey) as Role)||(localStorage.getItem(demoCodeRole)==='1'?'reader':'guest'),null);update();window.addEventListener(event,update);return()=>window.removeEventListener(event,update);}
 if(!auth||!db){callback('guest',null);return()=>{};}
 let stop:Unsubscribe|undefined;
 let generation=0;
 const out=onAuthStateChanged(auth,u=>{
  const current=++generation;stop?.();callback('guest',u);
  if(!u||!db)return;
  const ref=doc(db,u.isAnonymous?'portCodeMembers':'portMembers',u.uid);
  const subscribe=(migrate:boolean)=>{
   if(current!==generation)return;
   stop=onSnapshot(ref,snap=>{const role=snap.data()?.role;callback(u.isAnonymous?(role==='reader'?'reader':'guest'):role==='admin'||role==='reader'||role==='pending'?role:'pending',u);},async()=>{
    if(current!==generation)return;
    if(u.isAnonymous&&migrate){
     // Older preview grants included a proof. Rules allow removing only that
     // field even when the old document itself is not readable.
     try{await updateDoc(ref,{proof:deleteField()});}catch{}subscribe(false);return;
    }
    if(current===generation)callback(u.isAnonymous?'guest':'pending',u);
   });
  };
  subscribe(true);
 });
 return()=>{generation++;stop?.();out();};
}
export async function login(role:'admin'|'reader'='reader') {
 if(DEMO){localStorage.removeItem(demoCodeRole);sessionStorage.setItem(roleKey,role);window.dispatchEvent(new Event(event));return;}
 if(!auth||!db)throw new Error('공유 서비스가 아직 연결되지 않았습니다.');
 const {user}=await signInWithPopup(auth,new GoogleAuthProvider());
 if(!user.emailVerified||!user.email)throw new Error('확인된 이메일 계정이 필요합니다.');
 const ref=doc(db,'portMembers',user.uid);
 if(!(await getDoc(ref)).exists())await setDoc(ref,{uid:user.uid,email:user.email,name:user.displayName??'',role:'pending',requestedAt:serverTimestamp()});
}
type InviteState={proof:string;enabled:boolean;displayCode?:string};
function demoInvite():InviteState|null{try{return JSON.parse(localStorage.getItem(demoInviteKey)||'null');}catch{return null;}}
export async function createStaffCode(role:Role){
 if(role!=='admin')throw new Error('관리자만 접속코드를 발급할 수 있습니다.');
 const code=generateAccessCode(),proof=await accessCodeProof(code);
 if(DEMO){localStorage.setItem(demoInviteKey,JSON.stringify({proof,enabled:true,displayCode:code}));return code;}
 if(!db||!auth?.currentUser||auth.currentUser.isAnonymous)throw new Error('관리자 로그인이 필요합니다.');
 await setDoc(doc(db,'portInvite','current'),{proof,enabled:true,displayCode:code,updatedAt:serverTimestamp()});
 return code;
}
export async function readStaffCode(role:Role):Promise<{status:'active'|'disabled'|'legacy'|'missing';code?:string}>{
 if(role!=='admin')throw new Error('관리자만 현재 접속코드를 확인할 수 있습니다.');
 let invite:InviteState|null;
 if(DEMO)invite=demoInvite();
 else{
  if(!db||!auth?.currentUser||auth.currentUser.isAnonymous)throw new Error('관리자 로그인이 필요합니다.');
  invite=(await getDocFromServer(doc(db,'portInvite','current'))).data() as InviteState|undefined??null;
 }
 if(!invite)return {status:'missing'};
 if(!invite.enabled)return {status:'disabled'};
 if(!invite.displayCode)return {status:'legacy'};
 if(await accessCodeProof(invite.displayCode)!==invite.proof)throw new Error('현재 접속코드의 인증 정보가 일치하지 않습니다. 새 코드를 발급해 주세요.');
 return {status:'active',code:invite.displayCode};
}
export async function disableStaffCode(role:Role){
 if(role!=='admin')throw new Error('관리자만 접속코드를 중지할 수 있습니다.');
 if(DEMO){const old=demoInvite();if(old)localStorage.setItem(demoInviteKey,JSON.stringify({...old,enabled:false}));return;}
 if(!db||!auth?.currentUser||auth.currentUser.isAnonymous)throw new Error('관리자 로그인이 필요합니다.');
 const ref=doc(db,'portInvite','current');await runTransaction(db,async tx=>{const s=await tx.get(ref);if(s.exists())tx.update(ref,{enabled:false,updatedAt:serverTimestamp()});});
}
export async function enterStaffCode(raw:string,rawName:string){
 const name=normalizeStaffName(rawName);if(!validStaffName(name))throw new Error('이름을 입력해 주세요.');
 const proof=await accessCodeProof(raw);
 if(DEMO){const invite=demoInvite();if(!invite?.enabled||proof!==invite.proof)throw new Error('접속코드가 올바르지 않거나 사용이 중지되었습니다.');sessionStorage.removeItem(roleKey);localStorage.setItem(demoCodeRole,'1');saveDemoMembers([...loadDemoMembers(),{uid:'demo-'+crypto.randomUUID(),name,email:'코드 인증',role:'reader',access:'code',registeredAt:new Date().toISOString()}]);return;}
 if(!db||!auth)throw new Error('공유 서비스가 연결되지 않았습니다.');
 if(auth.currentUser&&!auth.currentUser.isAnonymous)throw new Error('Google 계정에서 로그아웃한 뒤 접속코드를 입력하세요.');
 let user=auth.currentUser;
 if(!user){try{user=(await signInAnonymously(auth)).user;}catch(e){if((e as {code?:string})?.code==='auth/operation-not-allowed')throw new Error('접속코드 서비스가 아직 설정되지 않았습니다. 관리자에게 문의하세요.');throw new Error('접속코드 연결에 실패했습니다. 인터넷 연결을 확인하세요.');}}
 const ref=doc(db,'portCodeMembers',user.uid);
 try{
  let existing;
  try{existing=await getDocFromServer(ref);}
  catch(e){if((e as {code?:string})?.code!=='permission-denied')throw e;try{await updateDoc(ref,{proof:deleteField()});}catch{}existing=await getDocFromServer(ref);}
  if(existing.data()?.role==='reader')return;
  if(existing.data()?.role==='revoked')throw new Error('조회 권한이 해제되었습니다. 관리자에게 문의하세요.');
  const batch=writeBatch(db);
  batch.set(doc(db,'portCodeClaims',user.uid),{proof,requestedAt:serverTimestamp()});
  batch.set(ref,{uid:user.uid,role:'reader',name,requestedAt:serverTimestamp()});
  await batch.commit();
 }catch(e){if((e as {code?:string})?.code==='permission-denied')throw new Error('접속코드가 올바르지 않거나 서비스가 아직 활성화되지 않았습니다.');throw e;}
}
export async function logout(){if(DEMO){sessionStorage.removeItem(roleKey);localStorage.removeItem(demoCodeRole);window.dispatchEvent(new Event(event));return;} if(auth)await signOut(auth);}
export function watchPlan(date:string,role:Role,cb:(p:Plan|null)=>void,onError:(s:string)=>void):Unsubscribe {
 if(role!=='reader'&&role!=='admin'){cb(null);return()=>{};}
 if(DEMO){const load=()=>{try{const data=JSON.parse(localStorage.getItem(key)||'{}');cb(data[date]??demoPlan(date));}catch{cb(demoPlan(date));}};load();window.addEventListener('storage',load);window.addEventListener(event,load);return()=>{window.removeEventListener('storage',load);window.removeEventListener(event,load);};}
 if(!db){cb(null);return()=>{};}
 return onSnapshot(doc(db,'portPlans',date),snap=>{const p=snap.data() as Plan|undefined;if(p&&validate(p)){onError('게시 자료 형식이 올바르지 않습니다.');cb(null);}else cb(p??null);},()=>onError('작업정보를 가져올 수 없습니다.'));
}
export function watchTopNotice(role:Role,meta:TopPublication,cb:(notice:TopNotice|null)=>void,onError:()=>void):Unsubscribe{
 if(!approved(role)){cb(null);return()=>{};}
 if(DEMO){const load=()=>{try{const data=JSON.parse(localStorage.getItem(key)||'{}') as Record<string,Plan>;cb(noticeFor(meta,Object.values(data)));}catch{cb(null);onError();}};load();window.addEventListener(event,load);window.addEventListener('storage',load);return()=>{window.removeEventListener(event,load);window.removeEventListener('storage',load);};}
 if(!db){cb(null);onError();return()=>{};}
 return onSnapshot(query(collection(db,'portPlans'),where('date','in',meta.days)),s=>{cb(noticeFor(meta,s.docs.flatMap(d=>{const p=d.data() as Plan;return d.id===p.date&&!validate(p)?[p]:[]})));},()=>{cb(null);onError();});
}
export async function publish(p:Plan,role:Role,expected:ManualEditVersion){
 if(role!=='admin')throw new Error('관리자만 게시할 수 있습니다.');
 const error=validate(p);if(error)throw new Error(error);
 if(p.sourceDate>dateKst())throw new Error('TOP 작성일은 오늘 또는 이전이어야 합니다.');
 if(DEMO){
  const data=JSON.parse(localStorage.getItem(key)||'{}') as Record<string,Plan>;
  const m=JSON.parse(localStorage.getItem(metaKey)||'null'),meta=validPublication(m)?m:null;
  // The demonstration default is not a persisted record.
  const existing=data[p.date]??(!meta&&expected.planUpdatedAt?{...p,updatedAt:expected.planUpdatedAt}:undefined);
  assertManualEdit(p,existing,meta,expected);
  data[p.date]={...p,updatedAt:nextUpdatedAt(existing?.updatedAt,meta?.updatedAt)};localStorage.setItem(key,JSON.stringify(data));window.dispatchEvent(new Event(event));return;
 }
 if(!db||!auth?.currentUser)throw new Error('공유 서비스가 연결되지 않았습니다.');
 const store=db;await runTransaction(store,async tx=>{
  const ref=doc(store,'portPlans',p.date),[snap,top]=await Promise.all([tx.get(ref),tx.get(topRef())]);
  const current=snap.data() as Plan|undefined,m=top.data(),meta=validPublication(m)?m:null;
  assertManualEdit(p,current,meta,expected);tx.set(ref,{...p,updatedAt:nextUpdatedAt(current?.updatedAt,meta?.updatedAt)});
 });
}
const demoMemberKey='unhyu-port-demo-members-v1';
const mockMembers:Member[]=[{uid:'mock-pending',name:'가상 가입 신청자',email:'pending@example.test',role:'pending'},{uid:'mock-reader',name:'가상 승인 직원',email:'reader@example.test',role:'reader'}];
function loadDemoMembers():Member[]{try{return JSON.parse(localStorage.getItem(demoMemberKey)||'null')??mockMembers;}catch{return mockMembers;}}
function saveDemoMembers(m:Member[]){localStorage.setItem(demoMemberKey,JSON.stringify(m));window.dispatchEvent(new Event(event));}
export function watchMembers(role:Role,cb:(m:Member[])=>void,onError:()=>void,serverOnly=false):Unsubscribe{
 if(role!=='admin'){cb([]);return()=>{};}
 if(DEMO){const load=()=>cb(loadDemoMembers());load();window.addEventListener(event,load);window.addEventListener('storage',load);return()=>{window.removeEventListener(event,load);window.removeEventListener('storage',load);};}
 if(!db){if(!serverOnly)cb([]);onError();return()=>{};}
 let google:Member[]=[],code:Member[]=[],googleReady=false,codeReady=false;
 const send=()=>{if(!serverOnly||googleReady&&codeReady)cb([...google,...code]);};
 const stopGoogle=onSnapshot(collection(db,'portMembers'),{includeMetadataChanges:serverOnly},s=>{
  googleReady=!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
  google=s.docs.map(d=>({...d.data(),uid:d.id} as Member)).filter(m=>m.role==='reader'||m.role==='pending');send();
 },()=>{google=[];googleReady=false;send();onError();});
 const stopCode=onSnapshot(collection(db,'portCodeMembers'),{includeMetadataChanges:serverOnly},s=>{
  codeReady=!s.metadata.fromCache&&!s.metadata.hasPendingWrites;
  code=s.docs.filter(d=>d.data().role==='reader').map(d=>({uid:d.id,role:'reader',name:typeof d.data().name==='string'&&d.data().name.trim()?d.data().name:'이름 미등록',email:'코드 인증',access:'code',registeredAt:d.data().requestedAt?.toDate?.()?.toISOString?.()}));send();
 },()=>{code=[];codeReady=false;send();onError();});
 return()=>{stopGoogle();stopCode();};
}
export async function approve(uid:string,role:Role){
 if(role!=='admin')throw new Error('관리자만 승인할 수 있습니다.');
 if(DEMO){saveDemoMembers(loadDemoMembers().map(m=>m.uid===uid&&m.role==='pending'?{...m,role:'reader'}:m));return;}
 if(!db||!auth?.currentUser)throw new Error('로그인이 필요합니다.');
 const ref=doc(db,'portMembers',uid);await runTransaction(db,async tx=>{const m=(await tx.get(ref)).data();if(m?.role!=='pending')throw new Error('가입 상태가 변경됐습니다. 목록을 다시 확인하세요.');tx.update(ref,{role:'reader'});});
}
export async function revokeMember(uid:string,role:Role,access?:'code'){
 if(role!=='admin'||!uid||uid===auth?.currentUser?.uid)throw new Error('관리자 자신의 권한을 해제할 수 없습니다.');
 if(DEMO){saveDemoMembers(loadDemoMembers().filter(m=>m.uid!==uid||m.role!=='reader'));return;}
 if(!db||!auth?.currentUser)throw new Error('로그인이 필요합니다.');
 const ref=doc(db,access==='code'?'portCodeMembers':'portMembers',uid);await runTransaction(db,async tx=>{const m=(await tx.get(ref)).data();if(m?.role!=='reader')throw new Error('승인 상태가 변경됐습니다. 목록을 다시 확인하세요.');if(access==='code')tx.update(ref,{role:'revoked'});else tx.delete(ref);});
}

export function watchPlanDays(today:string,role:Role,cb:(dates:string[],latestSource?:string)=>void,onError:(s:string)=>void):Unsubscribe{
 if(role!=='reader'&&role!=='admin'){cb([]);return()=>{};}
 if(DEMO){const load=()=>{try{const v=JSON.parse(localStorage.getItem(key)||'{}');cb([...new Set([today,dateKst(1),...Object.keys(v).filter(d=>d>=today)])].sort(),Object.values(v as Record<string,Plan>).map(p=>p.sourceDate).sort().slice(-1)[0]);}catch{cb([today,dateKst(1)]);}};load();window.addEventListener(event,load);return()=>window.removeEventListener(event,load);}
 if(!db){cb([]);return()=>{};}
 return onSnapshot(query(collection(db,'portPlans'),where('date','>=',today),where('date','<=',dayOffset(today,6)),orderBy('date','asc'),limit(7)),snap=>{const plans=snap.docs.flatMap(d=>{const p=d.data() as Plan;return d.id===p.date&&!validate(p)?[p]:[];});const sources=plans.map(p=>p.sourceDate).sort();cb(plans.map(p=>p.date),sources[sources.length-1]);},()=>onError('게시 날짜 목록을 가져오지 못했습니다.'));
}
export async function publishPlans(plans:Plan[],role:Role,openedAt?:string,requireLatest=true,capture?:File,expectedTopRevision?:string|null){
 if(role!=='admin')throw new Error('관리자만 게시할 수 있습니다.');
 if(!plans.length||plans.length>(capture?7:45)||new Set(plans.map(p=>p.date)).size!==plans.length)throw new Error('게시할 날짜를 확인하세요.');
 for(const p of plans){const error=validate(p);if(error)throw new Error(p.date+' '+error);}
 if(requireLatest&&plans.some(p=>p.sourceDate>dateKst()))throw new Error("TOP 작성일은 오늘 또는 이전이어야 합니다.");
 const updatedAt=new Date().toISOString();
 const image=capture?await prepareCapture(capture,plans,updatedAt):null;
 const safe=plans.map(p=>({date:p.date,sourceDate:p.sourceDate,updatedAt,ships:p.ships}));
 function check(existing:Plan|undefined,p:Plan){
  if(existing&&existing.sourceDate>p.sourceDate)throw new Error(p.date+'에 이미 더 최신 TOP이 있습니다. 이전 자료는 게시할 수 없습니다.');
  if(existing&&openedAt&&existing.updatedAt>openedAt)throw new Error(p.date+' 자료가 편집 중 갱신되었습니다. 다시 열고 최신 자료를 확인하세요.');
 }
 if(DEMO){const data=JSON.parse(localStorage.getItem(key)||'{}') as Record<string,Plan>;if(requireLatest&&Object.values(data).some(p=>p.sourceDate>safe[0].sourceDate))throw new Error('더 최신 TOP이 이미 게시되어 있습니다.');for(const p of safe)check(data[p.date],p);if(image){const m=JSON.parse(localStorage.getItem(metaKey)||'null'),old=validPublication(m)?m:null;if(expectedTopRevision!==undefined&&(old?.revision??null)!==expectedTopRevision)throw new Error('인식 중 새 TOP이 게시되었습니다. 다시 열어 주세요.');if(old&&(old.sourceDate>image.meta.sourceDate||openedAt&&old.updatedAt>openedAt))throw new Error('새 TOP이 이미 게시되었습니다. 최신 원본을 확인하세요.');const stamp=nextUpdatedAt(old?.updatedAt,...safe.map(p=>data[p.date]?.updatedAt));image.meta.updatedAt=stamp;safe.forEach(p=>p.updatedAt=stamp);await demoImage('write',image.meta.revision,capture);localStorage.setItem(metaKey,JSON.stringify(image.meta));}for(const p of safe)data[p.date]=p;localStorage.setItem(key,JSON.stringify(data));window.dispatchEvent(new Event(event));return;}
 if(!db||!auth?.currentUser)throw new Error('공유 서비스가 연결되지 않았습니다.');
 const store=db;
 if(requireLatest){const latest=await getDocsFromServer(query(collection(store,'portPlans'),orderBy('sourceDate','desc'),limit(1)));const last=latest.docs[0]?.data() as Plan|undefined;if(last&&last.sourceDate>safe[0].sourceDate)throw new Error('더 최신 TOP이 이미 게시되어 있습니다. 이전 작성일 자료는 사용할 수 없습니다.');}
 // Read all dates inside the transaction first; do not partially overwrite an overlapping new plan.
 await runTransaction(store,async tx=>{
  const refs=safe.map(p=>doc(store,'portPlans',p.date));
  const [snaps,oldMeta]=await Promise.all([Promise.all(refs.map(ref=>tx.get(ref))),image?tx.get(topRef()):Promise.resolve(null)]);
  snaps.forEach((snap,i)=>check(snap.data() as Plan|undefined,safe[i]));
  if(image){
   const previous=oldMeta?.data();
   if(expectedTopRevision!==undefined&&(validPublication(previous)?previous.revision:null)!==expectedTopRevision)throw new Error('인식 중 새 TOP이 게시되었습니다. 다시 열어 주세요.');
   if(validPublication(previous)&&(previous.sourceDate>image.meta.sourceDate||openedAt&&previous.updatedAt>openedAt))throw new Error('새 TOP이 이미 게시되었습니다. 최신 원본을 다시 확인하세요.');
   const stamp=nextUpdatedAt(validPublication(previous)?previous.updatedAt:undefined,...snaps.map(v=>(v.data() as Plan|undefined)?.updatedAt));image.meta.updatedAt=stamp;safe.forEach(p=>p.updatedAt=stamp);
   image.parts.forEach((bytes,i)=>tx.set(chunkRef(i),{revision:image.meta.revision,bytes:Bytes.fromUint8Array(bytes)}));
   if(validPublication(previous))for(let i=image.parts.length;i<Math.min(previous.chunks,MAX_CHUNKS);i++)tx.delete(chunkRef(i));
   tx.set(topRef(),image.meta);
  }
  safe.forEach((p,i)=>tx.set(refs[i],p));
 });

}

// Reuse the existing saved TOP; update ONLY notes/crops, never work quantities, dates or original revision.
export async function repairPublishedRemarks(role:Role,meta:TopPublication,patches:RemarkPatch[]){
 if(role!=='admin')throw new Error('관리자만 비고를 보강할 수 있습니다.');
 if(!validPublication(meta)||!patches.length)throw new Error('원본에서 일치하는 선박을 찾지 못했습니다.');
 const dates=meta.days.filter(d=>d>=dateKst());
 const updatedAt=new Date().toISOString();
 const apply=(p:Plan|undefined,d:string)=>{if(!p||p.date!==d||p.sourceDate!==meta.sourceDate||validate(p))return null;const result=repairRemarks(p,patches);const plan={...result.plan,updatedAt};if(validate(plan))throw new Error('보강한 비고 형식이 올바르지 않습니다.');return {...result,plan};};
 if(DEMO){const m=JSON.parse(localStorage.getItem(metaKey)||'null');if(!validPublication(m)||m.revision!==meta.revision)throw new Error('새 TOP이 게시되었습니다. 다시 열어 주세요.');const data=JSON.parse(localStorage.getItem(key)||'{}') as Record<string,Plan>;let updated=0,matched=0;for(const d of dates){const r=apply(data[d],d);if(r){matched+=r.matched;updated+=r.updated;if(r.updated)data[d]=r.plan;}}localStorage.setItem(key,JSON.stringify(data));window.dispatchEvent(new Event(event));return {updated,matched};}
 if(!db||!auth?.currentUser)throw new Error('로그인이 필요합니다.');
 const store=db;return runTransaction(store,async tx=>{const refs=dates.map(d=>doc(store,'portPlans',d));const [m,...snaps]=await Promise.all([tx.get(topRef()),...refs.map(ref=>tx.get(ref))]);const current=m.data();if(!validPublication(current)||current.revision!==meta.revision)throw new Error('새 TOP이 게시되었습니다. 다시 열어 주세요.');let updated=0,matched=0;snaps.forEach((snap,i)=>{const r=apply(snap.data() as Plan|undefined,dates[i]);if(r){matched+=r.matched;updated+=r.updated;if(r.updated)tx.set(refs[i],r.plan);}});return {updated,matched};});
}
