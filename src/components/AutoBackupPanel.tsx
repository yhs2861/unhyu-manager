import {useEffect,useState} from 'react';
import {automaticBackupError,AUTO_BACKUP_EVENT,capturePrimary,readAutomaticBackup,type AutomaticBackup} from '../storage/automaticBackup';
import {restoreBackup} from '../storage/backup';
import {withDataWrite} from '../storage/dataWrite';
import './auto-backup.css';

export default function AutoBackupPanel({onRestored,onlyIfExists=false}:{onRestored:()=>void;onlyIfExists?:boolean}){
  const [snapshot,setSnapshot]=useState<AutomaticBackup|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  useEffect(()=>{
    let active=true,seq=0;
    const load=async()=>{const current=++seq;try{const value=await readAutomaticBackup();if(active&&current===seq){setSnapshot(value);setError(automaticBackupError());}}catch{if(active&&current===seq)setError('자동 백업을 열 수 없습니다.');}finally{if(active&&current===seq)setLoading(false);}};
    void load();window.addEventListener(AUTO_BACKUP_EVENT,load);window.addEventListener('focus',load);
    return()=>{active=false;window.removeEventListener(AUTO_BACKUP_EVENT,load);window.removeEventListener('focus',load);};
  },[]);
  const restore=async()=>{
    if(!snapshot||busy)return;
    const before=capturePrimary().fingerprint,stamp=snapshot.savedAt;
    if(!window.confirm('이 기기의 자동 백업으로 복원하시겠습니까? 현재 근무 기록과 설정이 복원 시점의 내용으로 교체됩니다.'))return;
    setBusy(true);setMessage('');
    try{
      const latest=await readAutomaticBackup();
      if(!latest||latest.savedAt!==stamp)throw new Error('자동 백업이 변경됐습니다. 다시 확인해 주세요.');
      await withDataWrite(()=>{if(capturePrimary().fingerprint!==before)throw new Error('기존 기록이 다른 화면에서 변경됐습니다. 다시 확인해 주세요.');return restoreBackup(latest.backup);},{restoreBackup:true});
      setMessage('자동 백업 복원 완료');onRestored();
    }catch(e){setMessage(e instanceof Error?e.message:'자동 백업 복원 실패. 기존 기록은 유지됩니다.');}
    finally{setBusy(false);}
  };
  const download=()=>{
    if(!snapshot)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot.backup,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='unhyu-manager-auto-backup.json';document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
    setMessage('백업 파일 내보내기를 요청했습니다. 파일 앱에 저장됐는지 확인해 주세요.');
  };
  if(onlyIfExists&&!snapshot)return null;
  return <section className="auto-backup-panel" aria-label="기기 자동 백업">
    <div className="auto-backup-heading"><b>기기 자동 백업</b><span className={snapshot&&!snapshot.protected&&!error?'auto-backup-ok':'auto-backup-warn'}>{snapshot?.protected?'백업 보호 중':error?'확인 필요':loading?'확인 중':snapshot?'최신 백업 있음':'준비 중'}</span></div>
    {snapshot?<p className="auto-backup-date">최근 백업 {new Date(snapshot.savedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} · 근무 기록 {snapshot.backup.records.length}건</p>:<p>기록이나 설정을 저장하면 이 기기에 최신 백업 1개를 자동으로 보관합니다.</p>}
    {snapshot?.protected&&<p role="alert" className="auto-backup-warning">기존 백업을 보호하고 있습니다. 기록 상태를 확인한 뒤 필요하면 복원하세요.</p>}
    {error&&<p role="alert" className="auto-backup-warning">{error}</p>}
    <p className="auto-backup-hint">새 저장 시 기존 자동 백업을 덮어씁니다. 앱 안의 기기 백업으로, 기기 고장이나 사이트 데이터 삭제 시 함께 사라질 수 있습니다.</p>
    {snapshot&&<div className="auto-backup-actions"><button type="button" disabled={busy} onClick={()=>void restore()}>자동 백업 복원</button><button type="button" disabled={busy} onClick={download}>백업 파일 내보내기</button></div>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
