import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {useNavigate} from 'react-router-dom';
import {MarineIcon} from '../components/MarineIcons';
import {blankShip,dateKst,display,count,berthStatus,summarize,validate,demoPlan,hasTopLowerBerthMismatch,shipStatusLabel,type Plan,type Ship} from './model';
import {DEMO,configured,watchRole,watchPlan,login,logout,publish,watchMembers,approve,revokeMember,watchTopNotice,watchPlanDays,publishPlans,watchTop,watchSeen,markTopSeen,readTopCapture,repairPublishedRemarks,accountKey,type Role,type Member} from './shared';
import type {User} from 'firebase/auth';
import './port.css';
import {selectFreshWeather,selectForecastDays,weatherIcon,weatherFreshness,type Weather} from './weather';
import {dayOffset,validDay,type TopGrid} from './topGrid';
import {fetchPilot,fetchPilotDetailed,type PilotResult,type PilotFeed} from './pilot';
import {matchTop,draftShip,lowerVessels,type LowerRaw} from './topMatch';
import {displayVoyageName,sameVoyage} from './nameEvidence';
import {OriginalViewer} from './OriginalViewer';
import {StaffAccess,StaffCodeAdmin} from './StaffAccess';
import {mergeRemarks} from './topRemarks';
import {formatCallTime} from './pilotMatch';
import {compareTopSchedule} from './topComparison';
import {vesselLocation} from './vesselLocation';
import {beginPreview,endPreview,seenPreview,previewFor,previewSnapshot,subscribePreview} from './employeePreview';
import type {RemarkPatch} from './remarksRepair';
import {isUnread,updateLabel,upcomingDays,MAX_IMAGE_BYTES,type TopNotice,type ManualEditVersion,type TopPublication} from './topPublication';
function usePort(date:string){
 const [role,setRole]=useState<Role>('guest'),[user,setUser]=useState<User|null>(null),[plan,setPlan]=useState<Plan|null>(null),[error,setError]=useState('');
 useEffect(()=>watchRole((r,u)=>{setRole(r);setUser(u);}),[]);
 useEffect(()=>{setPlan(null);return watchPlan(date,role,p=>{setPlan(p);setError('');},setError);},[date,role]);
 return {role,user,plan:(role==='admin'||role==='reader')&&plan?.date===date?plan:null,error};
}
function useTopPublication(role:Role,user:User|null){
 const uid=accountKey(role,user?.uid),[meta,setMeta]=useState<TopPublication|null>(null),[seen,setSeen]=useState<string|null>(null),[unavailable,setUnavailable]=useState(false),[latest,setLatest]=useState<TopNotice|null>(null);
 useEffect(()=>{setMeta(null);setUnavailable(false);return watchTop(role,setMeta,()=>setUnavailable(true));},[role,uid]);
 useEffect(()=>{setSeen(null);return watchSeen(role,uid,setSeen);},[role,uid]);
 useEffect(()=>{setLatest(null);if(!meta)return;return watchTopNotice(role,meta,setLatest,()=>setUnavailable(true));},[role,uid,meta?.revision]);
 return {meta,latest,seen,uid,unavailable};
}
function useEmployeePreview(role:Role,uid:string){
 useSyncExternalStore(subscribePreview,previewSnapshot,()=>null);return previewFor(uid,role);
}
function PreviewBanner({uid}:{uid:string}){const navigate=useNavigate();return <div className="port-preview-banner"><div><b>직원 화면 미리보기</b><small>실제 권한·확인 기록은 변경하지 않아요.</small></div><button type="button" onClick={()=>{endPreview(uid);navigate('/');}}>관리자 화면으로</button></div>;}
function OriginalCapture({role,meta}:{role:Role;meta:TopPublication}){
 const [url,setUrl]=useState(''),[open,setOpen]=useState(false),[loading,setLoading]=useState(false),[err,setErr]=useState('');
 const generation=useRef(0);
 const close=useCallback(()=>setOpen(false),[]);
 useEffect(()=>{generation.current++;setOpen(false);setLoading(false);setErr('');setUrl('');return()=>{generation.current++;};},[meta.revision,role]);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 async function show(){
  setOpen(true);if(url||loading)return;
  const n=++generation.current;setLoading(true);setErr('');
  try{const b=await readTopCapture(role,meta);if(n===generation.current)setUrl(URL.createObjectURL(b));}
  catch(e){if(n===generation.current)setErr(e instanceof Error?e.message:'원본을 불러오지 못했습니다.');}
  finally{if(n===generation.current)setLoading(false);}
 }
 return <><section className="port-card top-original"><div className="top-original-heading"><div><b>TOP 이미지</b><small>{updateLabel(meta.updatedAt)} 업데이트</small></div><button className="port-secondary" type="button" aria-expanded={open} onClick={()=>void show()}>전체화면 보기</button></div>
 {open&&<OriginalViewer url={url} loading={loading} error={err} close={close} retry={()=>void show()} label={updateLabel(meta.updatedAt)+' 업데이트'}/>}
 </section><p className="top-ocr-note"><span aria-hidden="true">ⓘ</span><span>자동 인식된 정보는 참고용입니다. 정확한 작업 일정과 물량은 TOP 이미지를 확인해 주세요.</span></p></>;
}
function ShipRemarks({ship:s}:{ship:Ship}){
 const notes=mergeRemarks(s.topRemarks??[],s.name);
 if(!notes.length&&!s.topCellImage)return null;
 return <section className="ship-remarks" aria-label="상단 작업표 비고">
 {notes.length>0&&<><b>TOP 비고</b><ul>{notes.map((r,i)=><li key={i}>{r.text}{r.uncertain&&<small> · 판독 확인 필요</small>}</li>)}</ul></>}
 {s.topCellImage&&<details><summary>해당 칸 원문 보기</summary><img src={s.topCellImage} alt={s.name+' 상단 작업표 원본 칸'}/></details>}
 </section>;
}
export function PortHomeCards(){
 const navigate=useNavigate();const date=dateKst();const {rows:weatherRows,now:weatherNow,failed:weatherFailed}=useWeatherFeed();const weather=selectFreshWeather(weatherRows,date,weatherNow),weatherStatus=weatherFreshness(weatherRows,weatherNow,weatherFailed);const {plan,role,user}=usePort(date);const {meta,latest,seen,uid}=useTopPublication(role,user);const viewer=useEmployeePreview(role,uid);const effectiveSeen=viewer?viewer.seen:seen;const visiblePlan=meta&&!meta.days.includes(date)?null:plan??(DEMO?demoPlan(date):null);const summary=visiblePlan?summarize(visiblePlan.ships,date):null;
 return <section className="port-home" aria-label="광양항 정보">
  <div className="port-home-heading"><b>오늘의 항만정보</b>
    {!viewer&&role==='admin'&&<button type="button" className="port-preview-start port-preview-inline" aria-label="직원 화면 미리보기" onClick={()=>beginPreview(uid,role)}>직원 미리보기</button>}
    {DEMO?<small>체험판 · 예시 자료</small>:import.meta.env.VITE_PORT_LIVE_TEST==='1'?<small>비공개 연결 테스트</small>:null}
  </div>
  {viewer&&<PreviewBanner uid={uid}/>}
  <button type="button" className="port-home-card ship-home-card" onClick={()=>navigate('/port-ships')}><span className="port-icon"><MarineIcon name="ship"/></span><div><b>선박·작업 정보</b>{summary?<span className="port-home-data"><strong>{summary.totalUnknown||!summary.eligible.length&&summary.arrivals.length?'미정':<>{summary.total.toLocaleString('ko-KR')}<small>대{summary.partial?' 이상':''}</small></>}</strong><span>오늘 {summary.eligible.length}척</span></span>:<small>{role==='pending'?'관리자 승인 대기':'최대 7일 선박 일정 확인'}</small>}</div>{(role==='admin'||role==='reader')&&isUnread(latest,effectiveSeen)&&latest&&<span className="top-new-badge"><b>NEW</b><small>{updateLabel(latest.updatedAt)}</small><small>업데이트</small></span>}<span className="port-card-chevron"><MarineIcon name="chevron"/></span></button>
  <button type="button" className="port-home-card weather-home-card" onClick={()=>navigate('/port-weather')}><span className="port-icon weather"><MarineIcon name={weather?weatherIcon(weather.condition,date,new Date(weather.validAt).toLocaleTimeString("ko-KR",{timeZone:"Asia/Seoul",hour:"2-digit",hour12:false})):"weather"}/></span><div><b>광양항 기상</b>{weather?<span className="port-home-data"><strong>{weather.temp}<small>°C</small></strong><span>{weather.direction}{weather.direction==='정온'?'':'풍'} {weather.wind}m/s</span></span>:<small>풍속 · 강수 · 시간대별 예보</small>}{!DEMO&&(weatherStatus.issue==='delayed'||weatherStatus.issue==='unavailable')&&<small className="port-feed-delay">기상 자료 {weatherStatus.issue==='delayed'?'지연':'연결 확인 필요'}</small>}</div><span className="port-card-chevron"><MarineIcon name="chevron"/></span></button>
 </section>;
}
function Heading({title,action}:{title:string;action?:{label:string;ariaLabel:string;onClick:()=>void;active?:boolean}}){const nav=useNavigate();return <header className={"port-heading"+(action?' port-heading-with-action':'')}><button type="button" aria-label="홈으로" onClick={()=>nav('/')}><MarineIcon name="back"/></button><h1>{title}</h1>{action&&<button type="button" className="port-heading-action" aria-label={action.ariaLabel} aria-pressed={!!action.active} onClick={action.onClick}>{action.label}</button>}</header>;}
function Days({offset,setOffset}:{offset:number;setOffset:(v:number)=>void}){return <div className="port-tabs" aria-label="날짜 선택"><button type="button" aria-pressed={offset===0} onClick={()=>setOffset(0)}>오늘</button><button type="button" aria-pressed={offset===1} onClick={()=>setOffset(1)}>내일</button></div>;}
function TopSchedule({ship,date,pilotFeed}:{ship:Ship;date:string;pilotFeed?:PilotFeed|null}){
 const c=compareTopSchedule(ship,date,pilotFeed?.rows??[]);
 return <section className="top-schedule"><p className="ship-times" aria-label="TOP 캡처 일정">{c.eta&&<>TOP 도선 예정 {formatCallTime(c.eta)} · </>}TOP 접안 {formatCallTime(c.berth)} · TOP 이안 {formatCallTime(c.leave)}</p>
 {c.reasons.length>0&&<aside className="top-pilot-check" aria-label="일정 확인 필요"><strong>확인 필요</strong><small>{c.reasons.join(' · ')}</small><div className="top-pilot-times"><b>도선사회 도선예보{c.berthDifference&&c.officialBerth!==null?' · '+c.officialBerth+'번 선석':''}</b>{c.incomingDifference&&c.officialIn&&<span>입항 도선 <b>{formatCallTime(c.officialIn)}</b></span>}{c.outgoingDifference&&c.officialOut&&<span>출항 도선 <b>{formatCallTime(c.officialOut)}</b></span>}</div></aside>}</section>;
}
function VesselLocation({ship:s}:{ship:Ship}){
 if(s.name.startsWith('선박명 미확인'))return <span className="port-muted">선박명 확인 후 위치 검색 가능</span>;
 const v=vesselLocation(s.name,s.imo);
 return <div className="ship-location">{v.imo?<><a className="map-link" target="_blank" rel="noopener noreferrer" href={v.url}>📍 선박 AIS 위치 보기 ↗</a>{v.alternative&&<a className="map-link" target="_blank" rel="noopener noreferrer" href={v.alternative}>다른 AIS 검색 ↗</a>}<small>IMO {v.imo} · {v.verified?'선박명 자동 연결':'입력한 식별번호'} · 마지막 AIS 수신 기준</small></>:<><a className="map-link" target="_blank" rel="noopener noreferrer" href={v.url}>📍 선박명으로 AIS 검색 ↗</a><small>새 선박 · {s.name} 검색</small></>}</div>;
}
function ShipDisplayName({name}:{name:string}){return <b className="ship-name">{displayVoyageName(name)}</b>;}
function ShipCard({ship:s,date,pilotFeed}:{ship:Ship;date?:string;pilotFeed?:PilotFeed|null}){
 const status=shipStatusLabel(s,date??dateKst()),after=status.tone==='late'&&berthStatus(s,date??dateKst())==='late';
 if(s.arrivalOnly)return null;
 return <article className={`port-card ship-card ${after?"late-ship":s.arrived?"berthed-ship":"expected-ship"}`}><div className="ship-title"><span className="port-icon"><MarineIcon name="ship"/></span><div><ShipDisplayName name={s.name}/><div className="ship-tags"><span>{s.berth?s.berth+'번 선석':'선석 미정'}</span><span className={status.tone==='late'?'late-tag':status.tone==='done'?'done-tag':''}>{status.text}</span></div></div></div>
 <div className="ship-points"><div className="ship-discharge"><small>양하</small><b>{display(s.discharge)}</b></div><div className="ship-load"><small>선적</small><b>{display(s.load)}{s.extra?'+α':''}</b></div><div className="ship-count"><small>합계</small><b>{s.discharge===null||s.load===null?'미정':display(s.discharge+s.load)+(s.extra?'+α':'')}</b></div></div>
 <ShipRemarks ship={s}/>
 <TopSchedule ship={s} date={date??dateKst()} pilotFeed={pilotFeed}/>{s.sourceHint&&!hasTopLowerBerthMismatch(s)&&!s.sourceHint.includes('공식 도선예보와 선석·날짜 대조')&&<p className={s.sourceHint.includes('선석 상이')?'port-demo':'port-muted'}>{s.sourceHint}</p>}
 <VesselLocation ship={s}/>
 </article>;
}
function ShipFields({rows,change,remove,cells}:{rows:Ship[];change:(i:number,update:Partial<Ship>)=>void;remove:(i:number)=>void;cells?:Record<string,string>}){
 return <> {rows.map((s,i)=><fieldset className="port-editor" key={s.id}><legend>선박 {i+1} · {s.berth?s.berth+'번 선석':'선석 미정'}</legend>{cells?.[s.id]&&<img className="top-cell-preview" src={cells[s.id]} alt={s.berth+"번 선석 당일 원본"}/>}<label>선박명<input value={s.name} onChange={e=>change(i,{name:e.target.value})}/></label>
 <div className="port-editor-grid"><label>선석<select value={s.berth} onChange={e=>change(i,{berth:+e.target.value})}>{[4,5,6,7].map(n=><option key={n} value={n}>{n||'미정'}</option>)}</select></label><label>IMO (선택)<input inputMode="numeric" value={s.imo} onChange={e=>change(i,{imo:e.target.value})}/></label>
 <label>도선<input type="time" value={s.pilot} onChange={e=>change(i,{pilot:e.target.value})}/></label><label>접안<input type="time" value={s.berthTime} onChange={e=>change(i,{berthTime:e.target.value})}/></label><label>이안<input type="time" value={s.departure} onChange={e=>change(i,{departure:e.target.value})}/></label><label className="port-check"><input type="checkbox" checked={s.arrived} onChange={e=>change(i,{arrived:e.target.checked,priorDay:e.target.checked?s.priorDay:false})}/>이미 접안 중</label><label className="port-check"><input type="checkbox" checked={!!s.priorDay} onChange={e=>change(i,{priorDay:e.target.checked,arrived:e.target.checked?true:s.arrived})}/>전날 이전 접안</label><label className="port-check"><input type="checkbox" checked={!!s.previousDayPlanned} onChange={e=>change(i,{previousDayPlanned:e.target.checked})}/>전날 접안 예정(미확정)</label>
 {([['discharge','당일 양하'],['load','당일 선적']] as const).map(([k,label])=><label key={k}>{label}<input type="number" min="0" max="100000" inputMode="numeric" placeholder="미정" value={s[k]??''} onChange={e=>change(i,{[k]:count(e.target.value)})}/></label>)}

 </div><label>TOP 비고 (줄마다 하나)<textarea rows={3} value={(s.topRemarks??[]).map(r=>r.text).join("\n")} onChange={e=>change(i,{topRemarks:e.target.value.split("\n").filter(Boolean).slice(0,8).map(text=>({text:text.slice(0,160),uncertain:false}))})}/></label><label className="port-check"><input type="checkbox" checked={s.extra} onChange={e=>change(i,{extra:e.target.checked})}/>추가 물량(+α)</label>
 <button className="port-secondary" type="button" onClick={()=>{remove(i);}}>선박 삭제</button></fieldset>)}
</>;
}
function BatchTopPanel({date,role,meta,onClose}:{date:string;role:Role;meta:TopPublication|null;onClose:()=>void}){
 const [sourceDate,setSourceDate]=useState(dateKst()),[first,setFirst]=useState(''),[grid,setGrid]=useState<TopGrid|null>(null),[preview,setPreview]=useState(''),[cropByRow,setCropByRow]=useState<Record<string,string>>({}),[images,setImages]=useState<Record<string,string>>({}),[drafts,setDrafts]=useState<Record<string,Ship[]>>({}),[sel,setSel]=useState(date),[progress,setProgress]=useState(''),[message,setMessage]=useState(''),[raw,setRaw]=useState(''),[fileURL,setFileURL]=useState(''),[pilotFeed,setPilotFeed]=useState<PilotFeed|null>(null),[lowerRows,setLowerRows]=useState<LowerRaw[]>([]),[editing,setEditing]=useState(false),[onlyIssues,setOnlyIssues]=useState(false);
 const captureRef=useRef<File|null>(null);const uploadRevision=useRef<string|null>(null);
 const mounted=useRef(true),openedAt=useRef(new Date().toISOString()),scanRef=useRef<AbortController|null>(null);
 const [scanPercent,setScanPercent]=useState<number|null>(null),[scanStarted,setScanStarted]=useState<number|null>(null),[elapsed,setElapsed]=useState(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;scanRef.current?.abort();}},[]);
 useEffect(()=>()=>{if(fileURL)URL.revokeObjectURL(fileURL);},[fileURL]);
 useEffect(()=>{if(scanStarted===null)return;const timer=setInterval(()=>setElapsed(Math.floor((Date.now()-scanStarted)/1000)),1000);return()=>clearInterval(timer)},[scanStarted]);
 function cancelScan(){
  const active=scanRef.current;if(!active)return;active.abort();scanRef.current=null;setProgress('');setScanPercent(null);setScanStarted(null);setMessage('인식을 취소했습니다. 기존 게시 자료는 그대로입니다. 다시 사진을 선택할 수 있습니다.');
 }
 function makeDraftsFrom(g:TopGrid,f:string,img:Record<string,string>,feed:PilotFeed|null,lower:LowerRaw[]){
  if(!validDay(f)){setMessage('표의 가장 왼쪽 날짜를 확인해 주세요.');return;}
  const next:Record<string,Ship[]>={},crops:Record<string,string>={};
  const roster=lowerVessels(lower,f,feed?.rows.map(p=>p.name)??[]);const matched=matchTop(g,f,feed?.rows??[],roster);
  for(let i=0;i<Math.min(7,g.columns);i++){
   const d=dayOffset(f,i);if(!upcomingDays([d]).length)continue;next[d]=[];
   for(const c of matched.filter(c=>c.column===i)){
    const duplicate=next[d].find(s=>sameVoyage(s.name,c.resolvedName)&&c.resolvedName&&s.berth===c.berth);
    if(duplicate){duplicate.sourceHint='동일 선박 복수 구간 · 당일 작업수량 확인 필요';duplicate.discharge=null;duplicate.load=null;continue;}
    const sh=draftShip(c,blankShip(),next[d].length+1);const tile=img[c.column+':'+c.berth+':'+c.box.x];if(tile)sh.topCellImage=tile;delete sh.voyageDischarge;delete sh.voyageLoad;delete sh.voyageExtra;delete sh.voyageTba;delete sh.lastPortDate;delete sh.lastPortTime;delete sh.rCount;sh.unclassified=null;sh.equipmentScope='unknown';next[d].push(sh);crops[sh.id]=img[c.column+':'+c.berth+':'+c.box.x];
   }
  }
  if(!Object.keys(next).length){setMessage('오늘 이후 일정이 없습니다. 날짜를 확인하세요.');return;}
  setDrafts(next);setCropByRow(crops);setSel(next[date]?date:Object.keys(next)[0]);setEditing(false);setMessage('상단 작업표 '+Object.keys(next).length+'일 일정을 자동 정리했습니다. 하단 입항 예정 목록은 제외했습니다.');
 }
 async function upload(file:File){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<=0||file.size>MAX_IMAGE_BYTES){captureRef.current=null;setDrafts({});setGrid(null);setPreview('');setFileURL('');setRaw('');setMessage('원본 보관을 위해 5MB 이하 JPEG·PNG·WebP 사진을 선택하세요.');return;}captureRef.current=file;uploadRevision.current=meta?.revision??null;
  scanRef.current?.abort();const controller=new AbortController();scanRef.current=controller;setScanStarted(Date.now());setElapsed(0);setScanPercent(0);
  openedAt.current=new Date().toISOString();setMessage('');setProgress('TOP 인식 준비 중…');setGrid(null);setPreview('');setDrafts({});setFirst('');setImages({});setCropByRow({});setRaw('');setFileURL(URL.createObjectURL(file));setEditing(false);setOnlyIssues(false);
  const active=()=>mounted.current&&scanRef.current===controller&&!controller.signal.aborted;
  try{
   const {recognizeTopGrid}=await import('./ocr');
   const [r,feed]=await Promise.all([recognizeTopGrid(file,n=>{if(active()){setScanPercent(n);setProgress(n===100?'자동 일정 정리 중…':n===0?'백그라운드 인식 준비 중…':'TOP 작업표 인식 '+n+'% …');}},sourceDate,controller.signal),fetchPilot()]);
   if(!active())return;
   setGrid(r.grid);setPreview(r.preview);setImages(r.cellImages);setRaw(r.text);setLowerRows(r.lowerRows);setPilotFeed(feed);
   if(!r.grid){setMessage('이 캡처에서 날짜별 작업표를 확실하게 읽지 못했습니다. 표 상단 날짜와 작업표가 보이는 더 선명한 캡처를 올려주세요.');return;}
   setFirst(r.firstDate);if(r.firstDate&&dayOffset(r.firstDate,1)<=dateKst())setSourceDate(dayOffset(r.firstDate,1));
   if(r.firstDate)makeDraftsFrom(r.grid,r.firstDate,r.cellImages,feed,r.lowerRows);else setMessage('가장 왼쪽 날짜를 한 번만 선택하면 자동으로 전체 일정을 정리합니다.');
  }catch(e){if(active())setMessage(e instanceof Error?e.message:'표를 읽지 못했습니다.');}
  finally{if(scanRef.current===controller){scanRef.current=null;if(mounted.current){setProgress('');setScanPercent(null);setScanStarted(null);}}}
 }
 function setDayRows(rows:Ship[]){setDrafts(v=>({...v,[sel]:rows}));}
 const dates=Object.keys(drafts).sort(),rows=drafts[sel]??[],all=Object.values(drafts).flat();
 const unresolved=(s:Ship,d=sel)=>compareTopSchedule(s,d,pilotFeed?.rows??[]).reasons.length>0||s.name.startsWith('선박명 미확인')||!!s.sourceHint?.includes('OCR 후보')||berthStatus(s,d)==='unknown'||((s.discharge===null||s.load===null)&&!s.sourceHint?.includes('TOP 원문 TBA'));
 const issues=Object.entries(drafts).reduce((n,[d,list])=>n+list.filter(s=>unresolved(s,d)).length,0),unknownNames=all.filter(s=>s.name.startsWith('선박명 미확인')).length,known=all.length-unknownNames;
 async function saveAll(){
  if(!dates.length||!captureRef.current)return;
  if(!window.confirm('최신 TOP 캡처와 상단 작업표를 승인된 동료에게 게시할까요? 이전 일정과 원본은 최신 자료로 교체됩니다.'))return;
  setProgress('전체 일정 한 번에 게시 중…');setMessage('');
  try{await publishPlans(dates.map(d=>({date:d,sourceDate,updatedAt:new Date().toISOString(),ships:drafts[d]})),role,openedAt.current,true,captureRef.current,uploadRevision.current);captureRef.current=null;setDrafts({});setGrid(null);openedAt.current=new Date().toISOString();setMessage(dates.length+'일 일정과 원본 게시 완료');}
  catch(e){setMessage(e instanceof Error?e.message:'게시 실패');}
  finally{setProgress('');}
 }
 return <section className="port-card port-admin top-batch"><h2>TOP 자동 일정 정리</h2><p>상단 작업표의 최대 7일 일정만 정리합니다. 최신 원본은 게시 시 승인된 회원에게만 공유됩니다. 모르는 값은 미정입니다.</p>
 <label>TOP 작성일 (표 상단 날짜 확인)<input type="date" value={sourceDate} onChange={e=>setSourceDate(e.target.value)}/></label>
 <label>TOP 캡처 선택<input type="file" accept="image/*" disabled={!!progress} onChange={e=>{const f=e.target.files?.[0];e.currentTarget.value='';if(f)void upload(f);}}/></label>
 {scanStarted!==null?<div className="top-scan-status" role="status" aria-live="polite"><strong>{progress}</strong><progress max={100} value={scanPercent??0}/><small>{Math.floor(elapsed/60)}분 {elapsed%60}초 경과 · 백그라운드에서 인식 중입니다. 화면을 그대로 두셔도 됩니다.</small><button type="button" className="port-secondary" onClick={cancelScan}>인식 취소</button></div>:progress&&<p role="status">{progress}</p>}
 {grid&&!progress&&<><p className="port-muted">{pilotFeed?'공식 도선예보 연결 · '+new Date(pilotFeed.updatedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'공식 도선예보가 없거나 오래되어 TOP만 사용합니다.'}</p>
 <details className="top-source-details" open={!dates.length}><summary>원본 날짜 범위 확인 / 변경</summary>
 {preview&&<div className="top-grid-preview" aria-label="인식한 전체 날짜 표"><img src={preview} alt="TOP 날짜·선석별 작업표 원본"/></div>}
 <label>표에서 가장 왼쪽 날짜<input type="date" value={first} onChange={e=>setFirst(e.target.value)}/></label>
 <p className="port-muted">인식 해상도 {grid.sourceWidth}×{grid.sourceHeight??'–'} (업로드 원본)</p>
 {validDay(first)&&<p className="port-muted">표 범위 {first} ~ {dayOffset(first,grid.columns-1)}</p>}
 <button type="button" className="port-secondary" disabled={!validDay(first)} onClick={()=>makeDraftsFrom(grid,first,images,pilotFeed,lowerRows)}>날짜 범위 다시 적용</button></details></>}
 {!grid&&fileURL&&!progress&&<img className="port-image-preview" src={fileURL} alt="TOP 원본"/>}
 {dates.length>0&&<><section className="top-auto-summary"><strong>{dates.length}일 일정 자동 생성</strong><span>자동 식별 선박 {known}건 · 미확인 이름 {unknownNames}건</span><small>확인할 항목이 있는 일정 {issues}건 · 상단 작업표만 표시</small></section>
 <div className="forecast-date-jumps" aria-label="날짜별 초안">{dates.map(d=><button type="button" key={d} aria-pressed={d===sel} onClick={()=>{setSel(d);setEditing(false);}}>{d.slice(5)}</button>)}</div>
 <div className="top-review-heading"><b>{sel} · {rows.length}척 예정</b><button type="button" className="port-secondary" onClick={()=>setOnlyIssues(v=>!v)}>{onlyIssues?'전체 보기':'미확인만 보기'}</button></div>
 {!editing?<div className="top-auto-list">{rows.filter(s=>!onlyIssues||unresolved(s)).map(s=><article key={s.id} className="top-auto-row"><div><ShipDisplayName name={s.name}/><small>{s.berth?s.berth+'번 선석':'선석 미정'} · {s.previousDayPlanned?'전날 접안 예정(미확정)':'예정'}</small></div><div><span>양하 {display(s.discharge)} · 선적 {display(s.load)} {s.extra?'+α':''}</span></div><TopSchedule ship={s} date={sel} pilotFeed={pilotFeed}/><ShipRemarks ship={s}/><small className={unresolved(s)?'top-alert':'top-verified'}>{hasTopLowerBerthMismatch(s)?'TOP 상단 선석 기준':s.sourceHint||'원본 확인'}{unresolved(s)?' · 미정 포함':''}</small></article>)}
 {!rows.length&&<p className="port-muted">표에 표시된 작업선박 없음</p>}</div>:<><ShipFields rows={rows} cells={cropByRow} change={(i,update)=>setDayRows(rows.map((s,j)=>i===j?{...s,...update,sourceHint:'관리자 수정'}:s))} remove={i=>setDayRows(rows.filter((_,j)=>i!==j))}/><button type="button" className="port-secondary" onClick={()=>setDayRows([...rows,blankShip()])}>＋ 선박 추가</button></>}
 <button type="button" className="port-secondary" onClick={()=>setEditing(v=>!v)}>{editing?'수정 완료':'필요한 부분만 수정'}</button>
 <button type="button" className="port-primary" disabled={!!progress||!validDay(sourceDate)} onClick={()=>void saveAll()}>전체 {dates.length}일 일정 게시 (미정 포함)</button></>}

 {raw&&<details className="port-ocr"><summary>인식 원문 확인</summary><pre>{raw}</pre></details>}
 {message&&<p role="status" className="port-message">{message}</p>}
 <button type="button" className="port-secondary" onClick={()=>{cancelScan();onClose();}}>닫기</button></section>;
}
function RepairRemarks({role,meta}:{role:Role;meta:TopPublication}){
 const [progress,setProgress]=useState(''),[message,setMessage]=useState('');const controller=useRef<AbortController|null>(null);
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function repair(){
  if(progress||!window.confirm('기존 TOP 원본에서 날짜·선석·선박명이 일치하는 상단 비고만 보강합니다. 기존 일정과 물량은 변경하지 않습니다. 진행할까요?'))return;
  const c=new AbortController();controller.current=c;setProgress('저장된 원본 불러오는 중…');setMessage('');
  try{const blob=await readTopCapture(role,meta);if(c.signal.aborted)return;const file=new File([blob],'TOP-original.'+(meta.mime==='image/png'?'png':meta.mime==='image/webp'?'webp':'jpg'),{type:meta.mime});const {recognizeTopGrid}=await import('./ocr');
   const [r,feed]=await Promise.all([recognizeTopGrid(file,n=>{if(!c.signal.aborted)setProgress('상단 비고 재인식 '+n+'% …');},meta.sourceDate,c.signal),fetchPilot()]);if(c.signal.aborted)return;
   if(!r.grid||!validDay(r.firstDate))throw new Error('표 날짜를 정확히 인식하지 못해 기존 자료를 변경하지 않았습니다.');
   const roster=lowerVessels(r.lowerRows,r.firstDate,feed?.rows.map(p=>p.name)??[]);const matched=matchTop(r.grid,r.firstDate,feed?.rows??[],roster);
   const patches:RemarkPatch[]=matched.flatMap(cell=>{const d=dayOffset(r.firstDate,cell.column);if(!meta.days.includes(d)||!cell.resolvedName)return [];const img=r.cellImages[cell.column+':'+cell.berth+':'+cell.box.x];return [{date:d,name:cell.resolvedName,berth:cell.berth,topRemarks:cell.remarks??[],...(img?{topCellImage:img}:{})}];});
   if(c.signal.aborted)return;setProgress('일치한 상단 비고만 저장 중…');const result=await repairPublishedRemarks(role,meta,patches);setMessage('비고 보강 완료 · '+result.matched+'척 일치 · '+result.updated+'건 보강. 기존 작업량·날짜는 유지했습니다.');
  }catch(e){if(!c.signal.aborted)setMessage(e instanceof Error?e.message:'비고 보강 실패');}finally{if(controller.current===c){controller.current=null;setProgress('');}}
 }
 return <><button className="port-secondary" type="button" disabled={!!progress} onClick={()=>void repair()}>저장된 TOP 비고 다시 인식</button>{progress&&<p role="status">{progress} {!progress.includes('저장 중')&&<button type="button" className="port-secondary" onClick={()=>{controller.current?.abort();controller.current=null;setProgress('');setMessage('보강을 취소했습니다.');}}>취소</button>}</p>}{message&&<p role="status">{message}</p>}</>;
}
function AdminPanel({plan,date,role,meta,adminName,onLogout}:{plan:Plan|null;date:string;role:Role;meta:TopPublication|null;adminName:string;onLogout:()=>void}){
 const [batchOpened,setBatchOpened]=useState(false);
 const expected=useRef<ManualEditVersion>({planUpdatedAt:null,topRevision:null});
 const [memberBusy,setMemberBusy]=useState('');
 const [opened,setOpened]=useState(false),[rows,setRows]=useState<Ship[]>([]),[sourceDate,setSourceDate]=useState(date),[ocr,setOcr]=useState(''),[hints,setHints]=useState<string[]>([]),[progress,setProgress]=useState(''),[imageUrl,setImageUrl]=useState(''),[verified,setVerified]=useState(false),[message,setMessage]=useState(''),[members,setMembers]=useState<Member[]>([]);
 useEffect(()=>{setOpened(false);setOcr('');setHints([]);setVerified(false);setMessage('');},[date]);
 useEffect(()=>watchMembers(role,setMembers,()=>setMessage('직원 목록을 불러오지 못했습니다. 연결 상태를 확인해 주세요.')),[role]);
 useEffect(()=>()=>{if(imageUrl)URL.revokeObjectURL(imageUrl);},[imageUrl]);
 function change(i:number, update:Partial<Ship>){setRows(prev=>prev.map((s,j)=>i===j?{...s,...update,sourceHint:'관리자 수정'}:s));setVerified(false);}
 function open(){expected.current={planUpdatedAt:plan?.updatedAt??null,topRevision:meta?.revision??null};setRows(plan?.ships?.filter(s=>!s.arrivalOnly).map(s=>({...s}))??[]);setSourceDate(meta?.sourceDate??plan?.sourceDate??dateKst());setOpened(true);setMessage('');setVerified(false);}
 async function upload(file:File){setMessage('');setVerified(false);setImageUrl(URL.createObjectURL(file));setOcr('');setHints([]);setProgress('이미지 인식 준비 중…');
  try{const {recognizeTop,vesselHints}=await import('./ocr');const result=await recognizeTop(file,n=>setProgress(`이미지 인식 ${n}%`));setOcr(result.text);setHints(vesselHints(result.text));setMessage(`인식 완료 (신뢰도 ${Math.round(result.confidence)}%). 날짜별 칸을 원본과 대조하여 입력하세요.`);}catch(e){setMessage(e instanceof Error?e.message:'이미지 인식을 완료할 수 없습니다. 직접 입력하세요.');}finally{setProgress('');}
 }
 async function save(){if(!verified){setMessage('원본과 날짜별 작업량 확인 체크가 필요합니다.');return;}
 const p={date,sourceDate,updatedAt:new Date().toISOString(),ships:rows};const err=validate(p);if(err){setMessage(err);return;}if(progress)return;setProgress('수정 내용 저장 중…');try{await publish(p,role,expected.current);setMessage('수정 게시 완료 · 동료에게 NEW 알림 표시');setOpened(false);setImageUrl('');setOcr('');setHints([]);}catch(e){setMessage(e instanceof Error?e.message:'게시 실패');}finally{setProgress('');}}
 async function changeMember(m:Member,action:'approve'|'revoke'){if(memberBusy)return;if(!window.confirm(action==='approve'?m.name+' 님의 항만정보 조회를 승인할까요?':m.name+'의 조회 권한을 해제할까요? 근태 기록에는 영향이 없습니다.'+(m.access==='code'?' 기존 코드가 유출된 경우 새 코드를 발급하세요.':'')))return;setMemberBusy(m.uid);try{if(action==='approve')await approve(m.uid,role);else await revokeMember(m.uid,role,m.access);setMessage(action==='approve'?'가입 승인 완료':'조회 권한 해제 완료');}catch(e){setMessage(e instanceof Error?e.message:'직원 권한 변경 실패');}finally{setMemberBusy('');}}
 if(batchOpened)return <BatchTopPanel date={date} role={role} meta={meta} onClose={()=>setBatchOpened(false)}/>;
 return <section className="port-card port-admin"><h2>관리자 전용</h2><p className="port-muted">캡처 인식은 기기에서 처리합니다. 원본은 전체 일정 게시 시 승인된 회원만 볼 수 있습니다.</p>
 {!opened?<><button className="port-primary" type="button" onClick={()=>setBatchOpened(true)}>＋ TOP 작업표 업로드</button>{meta&&<RepairRemarks key={meta.revision} role={role} meta={meta}/>}<button className="port-secondary" type="button" onClick={open}>선택한 날짜 직접 수정</button></>:<>
 <p className="port-muted">TOP 기준 날짜 {sourceDate} · 원본 작성일은 유지합니다.</p>
 <label className="upload-label">캡처 선택<input type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);}} disabled={!!progress}/></label>
 {imageUrl&&<img className="port-image-preview" src={imageUrl} alt="업로드한 TOP 캡처 원본"/>}
 {progress&&<p role="status">{progress}</p>}
 {!!hints.length&&<div><b>인식된 선박명 후보</b><p className="port-muted">원본과 해당 날짜를 확인 후 추가하세요.</p><div className="port-hints">{hints.map(name=><button type="button" key={name} onClick={()=>{setRows(v=>[...v,{...blankShip(),name}]);setVerified(false);}}>{name} ＋</button>)}</div></div>}
 {ocr&&<details className="port-ocr"><summary>인식 원문 확인</summary><pre>{ocr}</pre></details>}
 <p className="port-muted">작업일 {date}. 전체 항차 물량은 입력하지 말고 해당 날짜 칸만 확인하세요. 모르는 수량은 빈칸으로 남겨두세요.</p>
 <ShipFields rows={rows} change={change} remove={i=>{setRows(v=>v.filter((_,j)=>i!==j));setVerified(false);}}/>
 <button className="port-secondary" type="button" onClick={()=>{setRows(v=>[...v,blankShip()]);setVerified(false);}}>＋ 선박 추가</button>
 <label className="port-check"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/>원본과 날짜별 작업량을 확인했습니다.</label>
 <button className="port-primary" type="button" onClick={()=>void save()} disabled={!!progress||!verified}>{DEMO?'테스트 게시':'동료에게 게시'}</button><button className="port-secondary" type="button" onClick={()=>{setOpened(false);setImageUrl('');}}>취소</button>
 </>}
 {message&&<p role="status" className="port-message">{message}</p>}
 <StaffCodeAdmin role={role}/>
 <details className="port-member-list"><summary>동료 권한 관리 · 조회 허용 {members.filter(m=>m.role==='reader').length}건 · 대기 {members.filter(m=>m.role==='pending').length}명</summary>
 <h3>가입 승인 대기</h3>{members.filter(m=>m.role==='pending').map(m=><div className="port-member-row" key={m.uid}><div><b>{m.name||'이름 없음'}</b><small>{m.email}</small></div><button className="port-secondary" disabled={!!memberBusy} type="button" onClick={()=>void changeMember(m,'approve')}>승인</button></div>)}{!members.some(m=>m.role==='pending')&&<p className="port-muted">대기 중인 신청 없음</p>}
 <h3>조회 허용 직원</h3><p className="port-muted">코드 인증 이름은 직원이 직접 입력한 이름입니다. 같은 직원의 여러 기기는 각각 표시됩니다.</p>{members.filter(m=>m.role==='reader').map(m=><div className="port-member-row" key={m.uid}><div><b>{m.name||'이름 없음'}</b>{m.access==='code'?<><small>코드 인증 · 기기 {m.uid.slice(-6)}</small><small>인증일 {m.registeredAt?new Date(m.registeredAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):'미확인'}</small></>:<small>{m.email}</small>}</div><button className="port-secondary" disabled={!!memberBusy} type="button" onClick={()=>void changeMember(m,'revoke')}>권한 해제</button></div>)}{!members.some(m=>m.role==='reader')&&<p className="port-muted">승인된 직원 없음</p>}</details>
 <div className="port-login port-admin-account"><span>관리자 {adminName}</span><button type="button" onClick={onLogout}>로그아웃</button></div>
 </section>
}
export function PortShipsPage(){
 const [pilotStatus,setPilotStatus]=useState<PilotResult>({feed:null,lastUpdatedAt:null,issue:'unavailable'});useEffect(()=>{let active=true,n=0;const refresh=()=>{const req=++n;void fetchPilotDetailed().then(v=>{if(active&&req===n)setPilotStatus(old=>({...v,lastUpdatedAt:v.lastUpdatedAt??old.lastUpdatedAt}));});};refresh();const id=setInterval(refresh,300000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{active=false;clearInterval(id);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[]);const pilotFeed=pilotStatus.feed;
 const today=dateKst(),[date,setDate]=useState(today),{plan,role,error,user}=usePort(date),[notice,setNotice]=useState(''),[publishedDays,setPublishedDays]=useState<string[]>([]),[latestSource,setLatestSource]=useState('');
 useEffect(()=>watchPlanDays(today,role,(dates,source)=>{setPublishedDays(dates);setLatestSource(source??'');},setNotice),[today,role]);
 const {meta,latest,seen,uid,unavailable}=useTopPublication(role,user);
 const viewer=useEmployeePreview(role,uid);const displayedRole=viewer?'reader':role;
 const approved=role==='admin'||role==='reader';
 const days=meta?upcomingDays(meta.days,today):upcomingDays([today,dateKst(1),...publishedDays],today);
 useEffect(()=>{if(days.length&&!days.includes(date))setDate(days[0]);},[date,days.join(',')]);
 useEffect(()=>{if(!approved||!meta||!latest||!uid||!plan||error||!meta.days.includes(plan.date)||plan.sourceDate!==meta.sourceDate||Date.parse(plan.updatedAt)<Date.parse(meta.updatedAt))return;const check=()=>{if(document.visibilityState!=='visible')return;if(previewFor(uid,role)){seenPreview(uid,role,latest.revision);return;}if(isUnread(latest,seen))void markTopSeen(role,uid,latest).catch(()=>{});};check();document.addEventListener('visibilitychange',check);return()=>document.removeEventListener('visibilitychange',check);},[role,uid,meta?.revision,latest?.revision,seen,!!viewer,plan?.date,plan?.updatedAt,error]);
 const visiblePlan=approved&&(!meta||meta.days.includes(date))?plan:null;
 const summary=visiblePlan?summarize(visiblePlan.ships,date):null;
 const logged=role!=='guest';
 const previewAction=role==='admin'?{label:viewer?'미리보기 종료':'직원 미리보기',ariaLabel:viewer?'직원 화면 미리보기 종료':'직원 화면 미리보기',active:!!viewer,onClick:()=>{if(viewer)endPreview(uid);else beginPreview(uid,role);}}:undefined;
 return <main className="app-shell port-page"><Heading title="선박·작업 정보" action={previewAction}/>{DEMO?<p className="port-demo">테스트 화면 · 가상 자료 · 실제 서버 미연결</p>:import.meta.env.VITE_PORT_LIVE_TEST==='1'?<p className="port-demo">비공개 연결 테스트 · 실제 Firebase · 시험 자료만 사용</p>:null}<div className="port-ship-date-range forecast-date-jumps" aria-label="선박 일정 날짜 선택">{days.map(d=><button type="button" key={d} aria-pressed={d===date} onClick={()=>setDate(d)}>{dateLabel(d,today)}</button>)}</div><p className="port-date">{date} · CTN 4~7번 선석 {latestSource?'· 최신 TOP '+latestSource:''}</p>{visiblePlan&&latestSource&&visiblePlan.sourceDate<latestSource&&<p className="port-demo">이 날짜는 이전 TOP 자료입니다. 최신 자료 미반영.</p>}
 {!logged?<StaffAccess/>:role!=='admin'&&<div className="port-login"><span>{displayedRole==='pending'?'승인 대기':user?.isAnonymous?'접속코드 인증 완료':'동료'} {user?.displayName||''}</span><button type="button" onClick={()=>{endPreview(uid);void logout();}}>{user?.isAnonymous?'접속 해제':'로그아웃'}</button></div>}
 {logged&&role==='pending'&&<section className="port-card"><b>관리자 승인 대기</b><p>Google 로그인은 완료되었습니다. 기존 승인 방식으로 이용하거나 로그아웃 후 직원 접속코드를 입력하세요.</p>{import.meta.env.VITE_PORT_LIVE_TEST==='1'&&user&&<p className="port-muted">관리자 지정용 회원 ID: <button type="button" className="port-secondary" onClick={()=>navigator.clipboard.writeText(user.uid).then(()=>setNotice('회원 ID 복사 완료')).catch(()=>setNotice(user.uid))}>복사</button></p>}</section>}
 {approved&&<p className={pilotStatus.issue==='none'?'port-muted':'port-demo'}>{pilotFeed?'TOP 기준 · 도선사회 대조 '+updateLabel(pilotFeed.updatedAt)+(pilotStatus.issue==='partial'?' · 일부 날짜 조회 실패':''):'공식 도선예보 '+(pilotStatus.issue==='delayed'?'갱신 지연':'연결 확인 필요')+' · TOP 예정 자료 표시'+(pilotStatus.lastUpdatedAt?' · 마지막 자료 '+updateLabel(pilotStatus.lastUpdatedAt):'')}{pilotFeed&&!pilotFeed.checkedDates.includes(date)&&' · 이 날짜의 공식 예보 미확인'}</p>}
 {approved&&meta&&<OriginalCapture role={role} meta={meta}/>}
 {approved&&visiblePlan?.ships.some(s=>s.topRemarks===undefined)&&<p className="port-muted">이전 게시 자료에는 상단 비고가 저장되지 않았습니다.{displayedRole==='admin'?' 아래 관리자 메뉴에서 저장된 TOP 비고를 한 번에 보강할 수 있습니다.':' 관리자 보강 후 표시됩니다.'}</p>}
 {approved&&unavailable&&<p className="port-demo">최신 원본 또는 갱신 알림을 확인하지 못했습니다. 연결 상태를 확인해 주세요.</p>}
 {summary&&<><section className="port-card port-total"><small>당일 작업 예정 {summary.eligible.length}척</small><strong>{summary.totalUnknown||!summary.eligible.length&&summary.arrivals.length?'미정':summary.total.toLocaleString('ko-KR')+'대'+(summary.partial?' 이상':'')}</strong><span>양하 {summary.eligible.some(s=>s.discharge!==null)?summary.d.toLocaleString('ko-KR'):summary.partial?'미정':'0'} · 선적 {summary.eligible.some(s=>s.load!==null)?summary.l.toLocaleString('ko-KR'):summary.partial?'미정':'0'}{summary.partial?' · 미정/추가 포함':''}</span>{!!summary.unknown.length&&<small>접안 확인 필요 {summary.unknown.length}척 · TOP 당일 작업량 합계 포함</small>}<small>TOP {plan?.sourceDate} · 갱신 {new Date(plan!.updatedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</small></section>
 {summary.eligible.map(s=><ShipCard key={s.id} ship={s} date={date} pilotFeed={pilotFeed}/>)}
 {!!summary.excluded.length&&<><h2 className="port-subheading">21:30 이후 접안 · 당일 합계 제외</h2>{summary.excluded.map(s=><ShipCard key={s.id} ship={s} date={date} pilotFeed={pilotFeed}/>)}</>}


 </>}
 {approved&&!visiblePlan&&<p className="port-card">선택한 날짜의 작업표가 아직 게시되지 않았습니다.</p>}
 {displayedRole==='admin'&&<AdminPanel key={date} plan={visiblePlan} date={date} role={role} meta={meta} adminName={user?.displayName||''} onLogout={()=>{endPreview(uid);void logout();}}/>}
 <a className="port-source" href="http://www.yspilot.co.kr/forecast/status" target="_blank" rel="noreferrer">공식 여수항도선사회 도선예보 ↗</a>
 {(error||notice)&&<p role="alert">{error||notice}</p>}</main>;
}
function demoWeather(date:string):Weather{return {date,updatedAt:new Date().toISOString(),validAt:date+'T12:00:00+09:00',kind:'forecast',station:'광양 자동차부두 예시',temp:5,feels:2,wind:4.2,direction:'북서',gust:8,hours:[{time:'09시',temp:4,rain:0,wind:3},{time:'12시',temp:5,rain:0,wind:4.2},{time:'15시',temp:6,rain:0,wind:4.8},{time:'18시',temp:4,rain:0.5,wind:3.7},{time:'21시',temp:3,rain:0.5,wind:3.4}],alerts:[]};}
function useWeatherFeed(){
 const [rows,setRows]=useState<unknown>([]),[now,setNow]=useState(Date.now()),[failed,setFailed]=useState(false);
 useEffect(()=>{let active=true;let controller:AbortController|undefined;let seq=0;
  async function refresh(){
   const moment=Date.now(),id=++seq;if(active)setNow(moment);
   if(DEMO){setRows([0,1,2,3].map(i=>demoWeather(dateKst(i))));setFailed(false);return;}
   controller?.abort();const current=new AbortController();controller=current;
   const timer=setTimeout(()=>current.abort(),12000);
   try{const url=import.meta.env.VITE_PORT_WEATHER_URL||`${import.meta.env.BASE_URL}port-data/weather.json`;const r=await fetch(url+'?v='+Math.floor(moment/300000),{cache:'no-store',signal:current.signal});
    if(!r.ok)throw Error('날씨 조회 실패');const data:unknown=await r.json();if(!Array.isArray(data)||!data.length)throw Error('날씨 자료 없음');if(active&&id===seq){setRows(data);setFailed(false);}
   }catch{if(active&&id===seq){setFailed(true);setNow(Date.now());}}finally{clearTimeout(timer);}
  }
  void refresh();const interval=setInterval(()=>void refresh(),5*60*1000);
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{active=false;controller?.abort();clearInterval(interval);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 return {rows,now,failed};
}
function dateLabel(date:string,today:string){
 const diff=Math.round((Date.parse(date+'T00:00:00+09:00')-Date.parse(today+'T00:00:00+09:00'))/86400000);
 return (diff===0?'오늘':diff===1?'내일':diff===2?'모레':new Date(date+'T00:00:00+09:00').toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',weekday:'short'}))+' '+Number(date.slice(5,7))+'/'+Number(date.slice(8,10));
}
function ForecastTimeline({days,today}:{days:Weather[];today:string}){
 const scroller=useRef<HTMLDivElement>(null);
 const [active,setActive]=useState(today);
 const usable=days.filter(d=>d.hours.length>0);
 const columns=usable.flatMap(d=>d.hours.map(h=>({...h,date:d.date})));
 const rowWidth=76, max=Math.max(5,Math.ceil(Math.max(0,...columns.map(h=>h.wind))/5)*5);
 const chartHeight=100, y=(v:number)=>78-v/max*55;
 const x=(i:number)=>i*rowWidth+rowWidth/2;
 const dateOffsets=usable.map((d,i)=>usable.slice(0,i).reduce((sum,v)=>sum+v.hours.length*rowWidth,0));
 const dayKey=usable.map(d=>d.date).join(',');
 useEffect(()=>{setActive(today);if(scroller.current)scroller.current.scrollLeft=0},[today]);
 function go(i:number){scroller.current?.scrollTo({left:dateOffsets[i],behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});setActive(usable[i].date);}
 function onScroll(){const el=scroller.current;if(!el)return;const left=el.scrollLeft;const idx=left>0&&el.scrollWidth-el.clientWidth-left<8?usable.length-1:dateOffsets.reduce((a,offset,i)=>offset<=left+12?i:a,0);if(usable[idx])setActive(usable[idx].date);}
 if(!columns.length)return <section className="port-card">시간대별 예보 미제공</section>;
 const selected=usable.some(d=>d.date===active)?active:usable[0].date;
 return <section className="port-card forecast-panel" data-no-swipe="true">
 <div className="forecast-panel-title"><h2>단기예보</h2><small>옆으로 밀어서 전체 보기 →</small></div>
 <p className="forecast-range">{usable[0].date.slice(5).replace('-','/')} ~ {usable[usable.length-1].date.slice(5).replace('-','/')} · 기상청 제공 범위 전체</p>
 <div className="forecast-date-jumps" aria-label="예보 날짜 바로가기" key={dayKey}>{usable.map((d,i)=><button type="button" key={d.date} aria-pressed={d.date===selected} onClick={()=>go(i)}>{dateLabel(d.date,today)}</button>)}</div>
 <div className="forecast-table">
 <div className="forecast-labels" aria-hidden="true"><div>날짜</div><div>시간</div><div>날씨</div><div>기온</div><div>강수량<br/>mm</div><div>강수확률<br/>%</div><div>풍향</div><div>풍속<br/>m/s</div></div>
 <div className="forecast-scroll" ref={scroller} onScroll={onScroll} tabIndex={0} aria-label="전체 시간별 단기예보, 좌우로 스크롤">
 <div className="forecast-track" style={{width:columns.length*rowWidth}}>
 <div className="forecast-day-labels">{usable.map(d=><div key={d.date} style={{width:d.hours.length*rowWidth}}><span>{dateLabel(d.date,today)}</span></div>)}</div>
 <div className="forecast-columns">{columns.map((h,i)=><div className={'forecast-column'+(i===0||columns[i-1].date!==h.date?' day-start':'')} key={h.date+h.time} style={{width:rowWidth}}>
 <div>{h.time}</div>
 <div className="forecast-state"><MarineIcon name={weatherIcon(h.condition,h.date,h.time,h.rain??0)}/><small>{h.condition??'미제공'}</small></div>
 <div className="forecast-temp">{h.temp}°</div>
 <div className="forecast-rain" title={h.rainText??''}>{h.rain===null?h.rainText??'미정':h.rain}</div>
 <div>{h.pop==null?'—':h.pop+'%'}</div>
 <div>{h.direction??'—'}</div>
 </div>)}</div>
 <svg className="forecast-wind-chart" width={columns.length*rowWidth} height={chartHeight} viewBox={`0 0 ${columns.length*rowWidth} ${chartHeight}`} role="img" aria-label="시간별 풍속">
 {([0,max/2,max]).map(v=><line key={v} className="port-chart-axis" x1="0" x2={columns.length*rowWidth} y1={y(v)} y2={y(v)}/>)}
 <polyline className="port-chart-value" points={columns.map((h,i)=>x(i)+','+y(h.wind)).join(' ')}/>
 {columns.map((h,i)=><g key={h.date+h.time}><circle className="port-chart-point" cx={x(i)} cy={y(h.wind)} r="3.5"/><text x={x(i)} y={y(h.wind)-8} textAnchor="middle">{h.wind}</text></g>)}
 </svg>
 </div></div></div>
 <p className="forecast-caption">발표 시점에 따라 마지막 날짜와 시간 간격이 달라질 수 있어요.</p>
 </section>;
}
export function PortWeatherPage(){
 const {rows,now,failed}=useWeatherFeed(),today=dateKst(),weather=selectFreshWeather(rows,today,now),days=selectForecastDays(rows,today,now),status=weatherFreshness(rows,now,failed);
 const weatherTime=weather?new Date(weather.validAt).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false}):'';
 const issued=days.find(d=>d.forecastIssuedAt)?.forecastIssuedAt??days.find(d=>d.kind==='forecast')?.updatedAt;
 return <main className="app-shell port-page"><Heading title="광양항 기상"/>{DEMO&&<p className="port-demo">테스트 화면 · 예시 예보</p>}<p className="port-date">{today} · {weather?.station??'광양 자동차부두 기준'}</p>
 {weather?<section className="port-card weather-main"><span className="forecast-icon"><MarineIcon name={weatherIcon(weather.condition,today,weatherTime)}/></span><div><b>{weather.temp}°C</b><small>체감(추정) {weather.feels??'미제공'}{weather.feels!==null?'°C':''}</small><small>{weatherTime} {weather.kind==='observation'?'실황':'예보'}{weather.condition&&weather.condition!=='미제공'?' · '+weather.condition:''}</small></div><div className="wind-summary"><small>풍향·풍속</small><b>{weather.direction} {weather.wind}m/s</b><small>돌풍</small><b>{weather.gust===null?'미제공':weather.gust+'m/s'}</b></div></section>:<section className="port-card">최신 오늘 기상 자료를 기다리는 중입니다.</section>}
 {!DEMO&&(status.issue==='delayed'||status.issue==='unavailable')&&<p className="port-demo">기상 자료 {status.issue==='delayed'?'갱신 지연':'연결 확인 필요'} · {status.observationAt?'마지막 관측 '+updateLabel(status.observationAt):status.lastUpdatedAt?'마지막 자료 '+updateLabel(status.lastUpdatedAt):'최신 자료 미수신'}. 아래 예보는 유효한 자료만 표시합니다.</p>}
 <ForecastTimeline days={days} today={today}/>
 <section className="port-card"><b>기상특보</b><p>{weather?.alerts.length?weather.alerts.join(' · '):DEMO?'특보 없음 (예시)':'공식 특보 확인 필요'}</p><a className="port-source" href="https://www.weather.go.kr/w/special-report/overall.do" target="_blank" rel="noreferrer">공식 기상특보 확인 ↗</a></section>
 <p className="port-muted">{weather?.source??'기상청 단기예보 조회서비스'}{weather?.kind==='observation'?' · 관측 '+new Date(weather.updatedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):''}{issued?' · 예보 발표 '+new Date(issued).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):''}</p>
 <a className="port-source" href="https://www.weather.go.kr/w/index.do" target="_blank" rel="noreferrer">기상청 공식 날씨 ↗</a><p className="port-muted">5분마다 최신 자료 확인. 참고 예보이며 실제 작업 여부는 현장 지시를 따르세요.</p></main>;
}
