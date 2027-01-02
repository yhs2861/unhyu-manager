import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {accountKey,watchMembers,watchRole,type Member,type Role} from './shared';
import {previewFor,previewSnapshot,subscribePreview} from './employeePreview';
import {acknowledgeStaffAlerts,memberAlertId,reconcileStaffAlerts,staffAlertKey} from './staffAlerts';

function StaffAlertForAdmin({uid,hidden}:{uid:string;hidden:boolean}){
 const key=staffAlertKey(uid);
 const fallback=useRef<string[]|null>(null),roster=useRef<Member[]|null>(null);
 const [unread,setUnread]=useState<Member[]>([]);
 function load(){
  try {const raw=localStorage.getItem(key);if(raw!==null){const v=JSON.parse(raw);if(Array.isArray(v)&&v.every(x=>typeof x==='string'))return v as string[];}}catch{}
  return fallback.current;
 }
 function save(ids:string[]){
  fallback.current=ids;
  try{if(localStorage.getItem(key)!==JSON.stringify(ids))localStorage.setItem(key,JSON.stringify(ids));}catch{}
 }
 function refresh(members:Member[]){
  roster.current=members;
  const result=reconcileStaffAlerts(load(),members);
  save(result.seen);
  setUnread(result.unread);
 }
 useEffect(()=>{
  const stop=watchMembers('admin',refresh,()=>{roster.current=null;setUnread([]);},true);
  const onStorage=(e:StorageEvent)=>{if(e.key===key&&roster.current)refresh(roster.current);};
  window.addEventListener('storage',onStorage);
  return()=>{stop();window.removeEventListener('storage',onStorage);};
 },[key]);
 function confirm(){
  if(!roster.current)return;
  save(acknowledgeStaffAlerts(load()??[],unread));
  refresh(roster.current);
 }
 if(hidden||!unread.length)return null;
 return <aside className="staff-grant-alert" aria-label="새 조회 허용 직원 알림"><div role="status">
  <b>🔔 새 조회 허용 직원 {unread.length}건</b>
  <ul>{unread.map(m=><li key={memberAlertId(m)}>{m.name||'이름 없음'}</li>)}</ul>
  <small>직원이 항만정보 조회 권한을 받았습니다.</small>
 </div><button type="button" onClick={confirm}>확인</button></aside>;
}
export default function StaffAlerts({hidden}:{hidden:boolean}){
 const [account,setAccount]=useState<{role:Role;uid:string}>({role:'guest',uid:''});
 useEffect(()=>watchRole((role,user)=>setAccount({role,uid:accountKey(role,user?.uid)})),[]);
 useSyncExternalStore(subscribePreview,previewSnapshot,()=>null);
 if(account.role!=='admin'||!account.uid)return null;
 return <StaffAlertForAdmin key={account.uid} uid={account.uid} hidden={hidden||!!previewFor(account.uid,account.role)}/>;
}
