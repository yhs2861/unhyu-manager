import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {configured,DEMO,createStaffCode,readStaffCode,disableStaffCode,enterStaffCode,login,type Role} from './shared';
import {validAccessCode,validStaffName} from './accessCode';
import './staff-access.css';

export function StaffAccess(){
 const [code,setCode]=useState(''),[name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e:React.FormEvent){e.preventDefault();if(busy)return;setError('');setBusy(true);try{await enterStaffCode(code,name);setCode('');setName('');}catch(e){setError(e instanceof Error?e.message:'접속에 실패했습니다. 다시 시도하세요.');}finally{setBusy(false);}}
 async function adminLogin(){if(busy)return;setBusy(true);setError('');try{await login('admin');}catch(e){setError(e instanceof Error?e.message:'관리자 로그인에 실패했습니다.');}finally{setBusy(false);}}
 return <section className="port-card staff-access">
  <h2>동료 전용 항만정보</h2><p>이름과 관리자에게 받은 접속코드를 처음 한 번만 입력하면 이 기기에서 계속 볼 수 있어요.</p>
  <form onSubmit={submit}><label htmlFor="port-staff-name">이름 (필수)</label><input id="port-staff-name" type="text" autoComplete="name" placeholder="이름을 입력해 주세요" required value={name} maxLength={40} onChange={e=>{setName(e.target.value);setError('');}}/><label htmlFor="port-staff-code">직원 접속코드</label><input id="port-staff-code" aria-describedby="port-staff-code-help" type="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value={code} maxLength={64} onChange={e=>{setCode(e.target.value);setError('');}}/>
   <small id="port-staff-code-help" className="staff-code-help">직원 접속코드는 관리자 양희수에게 문의해 주세요.</small>
   <button className="port-primary" type="submit" disabled={busy||!(configured||DEMO)||!validAccessCode(code)||!validStaffName(name)}>{busy?'연결 중…':'접속하기'}</button>
  </form>
  {error&&<p className="staff-code-error" role="alert">{error}</p>}
  <small>입력한 이름은 관리자 직원 목록에만 표시됩니다. 근태·휴가 관리와 기상 정보는 코드 없이 사용할 수 있습니다.</small>
  <details><summary>관리자 로그인</summary><button className="port-secondary" type="button" disabled={busy||!(configured||DEMO)} onClick={()=>void adminLogin()}>{DEMO?'관리자 테스트':'Google 계정으로 관리자 로그인'}</button></details>
 </section>;
}
function ReissueDialog({cancel,confirm}:{cancel:()=>void;confirm:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=dialog.current;if(!el)return;el.showModal();return()=>{if(el.open)el.close();};},[]);
 return <dialog ref={dialog} className="staff-reissue-dialog" aria-labelledby="staff-reissue-title" aria-describedby="staff-reissue-description" data-no-tab-swipe onCancel={e=>{e.preventDefault();cancel();}}>
  <div className="staff-reissue-symbol" aria-hidden="true">!</div>
  <h2 id="staff-reissue-title">새 접속코드를 발급하시겠습니까?</h2>
  <p id="staff-reissue-description">새 코드를 발급하면 <strong>기존 접속코드는 더 이상 사용할 수 없습니다.</strong> 이미 인증된 직원의 이용 권한은 유지되며, 신규 직원에게는 새 코드를 안내해 주세요.</p>
  <div className="staff-reissue-buttons"><button className="port-secondary" type="button" autoFocus onClick={cancel}>취소</button><button className="staff-reissue-confirm" type="button" onClick={confirm}>새 코드 발급</button></div>
 </dialog>;
}
export function StaffCodeAdmin({role}:{role:Role}){
 const [code,setCode]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[confirmOpen,setConfirmOpen]=useState(false);
 const pending=useRef(false);
 const [copyNotice,setCopyNotice]=useState(false);
 const copyTimer=useRef<number>();
 useEffect(()=>()=>window.clearTimeout(copyTimer.current),[]);
 if(role!=='admin')return null;
 async function copyCode(){
  try{
   await navigator.clipboard.writeText(code);
   setMessage('접속코드 복사 완료');setCopyNotice(true);
   window.clearTimeout(copyTimer.current);
   copyTimer.current=window.setTimeout(()=>setCopyNotice(false),2200);
  }catch{setMessage('코드를 길게 눌러 복사해 주세요.');setCopyNotice(false);}
 }
 async function show(){if(pending.current)return;pending.current=true;setBusy(true);setMessage('');try{const current=await readStaffCode(role);setCode(current.code??'');if(current.status==='active')setMessage('현재 접속코드를 확인했습니다.');else if(current.status==='legacy')setMessage('기존 방식으로 발급한 코드는 다시 확인할 수 없습니다. 새 코드를 한 번 발급하면 이후 언제든 확인할 수 있습니다.');else if(current.status==='disabled')setMessage('신규 접속이 중지되었습니다. 새 코드를 발급하면 다시 접속할 수 있습니다.');else setMessage('아직 발급된 접속코드가 없습니다.');}catch(e){setCode('');setMessage(e instanceof Error?e.message:'현재 접속코드를 확인하지 못했습니다.');}finally{pending.current=false;setBusy(false);}}
 async function issue(){if(pending.current)return;setConfirmOpen(false);pending.current=true;setBusy(true);setMessage('');try{const next=await createStaffCode(role);setCode(next);setMessage('새 접속코드 발급 완료. 복사하여 직원에게 안내하세요.');}catch{setMessage('코드를 발급하지 못했습니다. Firebase 보안 규칙 설정을 확인해 주세요.');}finally{pending.current=false;setBusy(false);}}
 async function disable(){if(pending.current||!window.confirm('신규 코드 인증을 중지할까요? 이미 인증한 직원의 조회 권한은 유지됩니다.'))return;pending.current=true;setBusy(true);setMessage('');try{await disableStaffCode(role);setCode('');setMessage('신규 접속코드 인증을 중지했습니다.');}catch{setMessage('중지하지 못했습니다. 연결 상태를 확인해 주세요.');}finally{pending.current=false;setBusy(false);}}
 return <details className="port-member-list staff-code-admin" onToggle={e=>{if(!e.currentTarget.open){setCode('');setMessage('');}}}><summary>직원 접속코드 관리</summary>
  <p>코드를 받은 직원은 Google 로그인이나 개별 승인 없이 이 기기에서 조회할 수 있습니다. 권한을 해제한 직원이 기존 코드로 재인증하지 못하게 하려면 새 코드를 발급하세요. 코드 변경·신규 접속 중지는 이미 인증한 기기의 권한을 해제하지 않습니다.</p>
  <button className="port-primary" type="button" disabled={busy} onClick={()=>{if(code){setCode('');setMessage('');}else void show();}}>{code?'현재 접속코드 숨기기':'현재 접속코드 확인'}</button>
  {code&&<div className="staff-code-value"><b>현재 직원 접속코드</b><code>{code}</code><button className="port-primary" type="button" disabled={busy} onClick={()=>void copyCode()}>{copyNotice?'복사 완료 ✓':'접속코드 복사'}</button><small>관리자만 볼 수 있습니다. 직원 외에는 공유하지 마세요.</small></div>}
  <button className="port-secondary" type="button" disabled={busy} onClick={()=>setConfirmOpen(true)}>새 접속코드 발급</button>
  <button className="port-secondary" type="button" disabled={busy} onClick={()=>void disable()}>신규 접속 중지</button>
  {message&&<p role="status">{message}</p>}
  {copyNotice&&createPortal(<div className="staff-copy-toast" role="status"><b aria-hidden="true">✓</b> 접속코드가 복사되었습니다.</div>,document.body)}
  {confirmOpen&&<ReissueDialog cancel={()=>setConfirmOpen(false)} confirm={()=>void issue()}/>}
 </details>;
}
