import { useEffect, useRef, useState } from 'react';
import { MarineIcon, type Name } from './MarineIcons';
import { RELEASE_NOTICE_VERSION, suppressReleaseNotice, releaseSwipeStep, RELEASE_NOTICE_STEPS } from '../utils/releaseAnnouncement';
import './release-announcement.css';

function Example({children, label}: {children: React.ReactNode; label:string}) {
  return <figure className="release-visual" aria-label={label}>
    <div className="release-example-label">화면 예시 · 가상 자료</div>
    {children}
  </figure>;
}
function ExampleBar({icon, title, children}: {icon:Name; title:string;children: React.ReactNode}) {
  return <div className="release-example-bar">
    <span className="release-example-icon"><MarineIcon name={icon}/></span>
    <div><b>{title}</b>{children}</div>
  </div>;
}
function HomeExample() {
  return <Example label="새로운 홈 화면과 NEW 작업표 알림 예시">
    <div className="release-home-head"><div><small>GWANGYANG PORT</small><strong>운휴매니저</strong></div><img alt="" src={import.meta.env.BASE_URL+'branding/harbor-sticker-v2.webp'}/></div>
    <div className="release-balance-example"><div><small>현재 운휴</small><strong>6.5<small>일</small></strong></div><div className="release-leaves-example"><span>일휴 <b>6일</b></span><span>특휴 <b>1일</b></span><span>검진 <b>1일</b></span><span>생휴 <b>1일</b></span></div><svg className="release-swipe-gesture" viewBox="0 0 200 92" role="img" aria-label="손가락으로 좌우 스와이프"><g fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M25 23h150M25 23l11-10M25 23l11 10M175 23l-11-10M175 23l-11 10"/><path d="M92 52V24a6 6 0 0 1 12 0v23a6 6 0 0 1 12 0v4a6 6 0 0 1 12 0v4a6 6 0 0 1 12 0v12c0 13-8 21-21 21h-12c-6 0-11-3-15-8L74 58a6 6 0 0 1 9-8l9 9Z" fill="#f5fafa"/></g></svg></div>
    <div className="release-example-bar release-input-example"><span className="release-example-icon"><MarineIcon name="input"/></span><div><b>오늘 입력</b><span>입력 필요</span></div><span className="release-example-action">입력하기</span></div>
    <div className="release-example-nav"><span><MarineIcon name="home"/>홈</span><span><MarineIcon name="input"/>입력</span><span><MarineIcon name="calendar"/>달력</span><span><MarineIcon name="statistics"/>통계</span><span><MarineIcon name="settings"/>설정</span></div>
  </Example>;
}
function ShipExample() {
  return <Example label="선박 작업 정보 예시">
    <div className="release-date-row"><b>오늘</b><span>내일</span><span>01/03</span><span>01/04</span><span>01/05 →</span></div>
    <div className="release-ship-example"><b>EXAMPLE VESSEL</b><small>4번 선석 · 예정</small><div className="release-quantities"><span>양하<b>450</b></span><span>선적<b>750</b></span><span>합계<b>1,200</b></span></div><span>TOP 접안 08:30 · 이안 18:00</span><div className="release-pilot-example">확인 필요 · 도선사회 입항 도선 09:00</div><span className="release-ais-example">📍 선박 AIS 위치 보기 ↗</span></div>

  </Example>;
}
function TopImageExample() {
  return <Example label="새 작업표 알림과 TOP 이미지 예시">
    <div className="release-example-bar"><span className="release-example-icon"><MarineIcon name="ship"/></span><div><b>선박·작업 정보</b><span>오늘 1척</span></div><span className="release-example-new">NEW<small>방금 업데이트</small></span></div>
    <div className="release-original-example"><div><b>TOP 이미지</b><small>1. 1. 10:42 업데이트</small></div><span>전체화면 보기</span></div>
    <p className="release-original-tip"><span aria-hidden="true">ⓘ</span> 자동 인식된 정보는 참고용입니다. 정확한 작업 일정과 물량은 TOP 이미지를 확인해 주세요.</p>
    <div className="release-mini-top" aria-label="가상 TOP 작업표 이미지 확대 예시"><div>Terminal Operation Plan</div><table><thead><tr><th>선석</th><th>오늘</th><th>내일</th></tr></thead><tbody><tr><th>4</th><td colSpan={2}>EXAMPLE VESSEL</td></tr><tr><th>5</th><td></td><td>예정</td></tr><tr><th>6</th><td>작업 예정</td><td></td></tr><tr><th>7</th><td></td><td></td></tr></tbody></table><span>두 손가락으로 확대 · 축소</span></div>
  </Example>;
}
function WeatherExample() {
  return <Example label="광양항 기상과 시간별 예보 예시">
    <div className="release-weather-example"><MarineIcon name="weather"/><div><small>광양항 기상</small><strong>-2.0°C</strong><span>체감(추정) -7.1°C</span></div><div className="release-wind-example"><small>풍향·풍속</small><b>북서 4.7m/s</b></div></div>
    <div className="release-date-row"><b>오늘</b><span>내일</span><span>01/03</span><span>01/04</span><span>→</span></div>
    <div className="release-hour-row">{['09시','12시','15시','18시','21시'].map((time,i)=><div key={time}><b>{time}</b><MarineIcon name={i>2?'night-cloud':'weather'}/><span>{[-2,0,1,-1,-3][i]}°</span></div>)}</div>
    <div className="release-mini-chart"><b>풍속 (m/s)</b><svg viewBox="0 0 280 48" aria-hidden="true"><path d="M6 12H274M6 36H274" stroke="#c6dce6" strokeDasharray="4 4"/><path d="M10 28 75 20 140 9 205 25 270 34" fill="none" stroke="#078780" strokeWidth="3"/>{[[10,28],[75,20],[140,9],[205,25],[270,34]].map(([cx,cy])=><circle key={cx} cx={cx} cy={cy} r="3.5" fill="#fff" stroke="#078780" strokeWidth="2"/>)}</svg></div>
  </Example>;
}
function WorkExample() {
  return <Example label="근무 입력과 검진 휴가 선택 예시">
    <ExampleBar icon="anchor" title="제품부두"><div className="release-work-row"><span>없음</span><b>주간</b><span>야간</span><span>주·야간</span></div></ExampleBar>
    <ExampleBar icon="car" title="자동차부두"><div className="release-work-row"><b>없음</b><span>주간</span><span>연장</span><span>제품</span></div></ExampleBar>
    <div className="release-work-example"><b>휴가 처리</b><div className="release-work-row"><span>운휴</span><span>일휴</span><span>특휴</span><b>검진</b><span>생휴</span></div></div>
    <div className="release-example-bar"><div><b>기존 기록은 그대로</b><span>근무 기록 · 휴가 잔여 · 입력 내역</span></div><span className="release-example-icon"><MarineIcon name="check"/></span></div>
  </Example>;
}

export default function ReleaseAnnouncement({onDismiss}: {onDismiss:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [saveError,setSaveError] = useState(false);
  const [step,setStep] = useState(0);
  const contentRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const touch = useRef<{x:number;y:number;time:number}|null>(null);
  const last = step === RELEASE_NOTICE_STEPS - 1;
  const move = (delta:number) => setStep(current=>Math.max(0,Math.min(RELEASE_NOTICE_STEPS-1,current+delta)));
  useEffect(()=>{if(contentRef.current)contentRef.current.scrollTop=0;if(step>0)headingRef.current?.focus({preventScroll:true});},[step]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = oldOverflow;
      if (previous?.isConnected) previous.focus({preventScroll:true});
    };
  }, []);
  const dismissForever = () => {
    if (suppressReleaseNotice()) onDismiss();
    else setSaveError(true);
  };
  return <dialog ref={ref} className="release-announcement" aria-labelledby="release-announcement-title" data-no-tab-swipe
    onCancel={event=>{event.preventDefault();onDismiss();}}>
    <header className="release-announcement-header">
      <div className="release-header-row"><span className="release-version-pill">MAJOR UPDATE · v{RELEASE_NOTICE_VERSION}</span><b className="release-step-count" aria-live="polite">{step+1} / {RELEASE_NOTICE_STEPS}</b></div>
      <h1 id="release-announcement-title" tabIndex={-1} autoFocus>운휴매니저가 새로워졌어요!</h1>
      <p>한 번의 업데이트로 더 편리해진 근태관리와 항만정보를 만나보세요.</p>
      <div className="release-step-progress" role="progressbar" aria-label="업데이트 안내 진행" aria-valuenow={step+1} aria-valuemin={1} aria-valuemax={RELEASE_NOTICE_STEPS}>{Array.from({length:RELEASE_NOTICE_STEPS},(_,i)=><i key={i} className={i<=step?'active':''}/>)}</div>
    </header>
    <div className="release-announcement-content" ref={contentRef} tabIndex={0} aria-label="이번 업데이트 상세 안내"
      onTouchStart={e=>{touch.current=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY,time:Date.now()}:null;}}
      onTouchCancel={()=>{touch.current=null;}}
      onTouchEnd={e=>{const start=touch.current;touch.current=null;if(!start||e.touches.length||!e.changedTouches.length)return;const point=e.changedTouches[0];const delta=releaseSwipeStep(point.clientX-start.x,point.clientY-start.y,Date.now()-start.time);if(delta)move(delta);}}
      onKeyDown={e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight'?1:-1);}}}>
      {step===0&&<section><h2 ref={headingRef} tabIndex={-1}><span>01</span>새롭게 바뀐 홈과 메뉴</h2><p>운휴·휴가 잔여, 오늘 입력 여부를 한눈에 확인하세요. 하단 메뉴 또는 좌우 스와이프로 화면을 이동할 수 있습니다.</p><HomeExample/></section>}
      {step===1&&<section><h2 ref={headingRef} tabIndex={-1}><span>02</span>선박·작업 정보</h2><p>최신 TOP 기준 최대 7일의 선석, 양하·선적, 연결 물량과 비고를 확인하세요. 도선예보와 다른 시간은 확인 필요로 표시하고, AIS 위치 링크도 제공합니다.</p><p className="release-notice-tip">직원은 최초 한 번 이름과 관리자에게 받은 접속코드를 입력하면 로그인·개별 승인 없이 이용할 수 있습니다.</p><p className="release-ocr-warning"><span aria-hidden="true">ⓘ</span><span>선박·작업 정보는 TOP 이미지를 자동으로 인식하여 제공됩니다. 일부 일정이나 물량에 인식 오류 또는 누락이 있을 수 있으니, 실제 작업 전에는 반드시 TOP 이미지를 확인해 주세요.</span></p><ShipExample/></section>}
      {step===2&&<section><h2 ref={headingRef} tabIndex={-1}><span>03</span>새 작업표 알림과 TOP 이미지</h2><p>작업표가 갱신되면 홈에 NEW와 업데이트 시간이 표시됩니다. 확인하면 알림이 사라집니다. TOP 이미지는 전체화면에서 두 손가락으로 확대해서 볼 수 있습니다.</p><TopImageExample/></section>}
      {step===3&&<section><h2 ref={headingRef} tabIndex={-1}><span>04</span>광양항 기상</h2><p>기상청 자료를 자동 갱신해 기온·체감온도·풍향·풍속·강수량을 제공합니다. 오른쪽으로 밀어 제공되는 단기예보 전체를 확인할 수 있습니다.</p><WeatherExample/></section>}
      {step===4&&<section><h2 ref={headingRef} tabIndex={-1}><span>05</span>더 편리해진 근태·휴가 관리</h2><p>종합검진 휴가를 별도 항목으로 추가했습니다. 근무시간 입력과 휴가 계산, 저장 및 복원 안정성을 개선했습니다. 기록을 저장하면 이 기기에 최신 자동 백업 1개도 갱신됩니다.</p><WorkExample/><p className="release-preserve"><MarineIcon name="check"/> 기존 근무 기록과 설정은 유지됩니다. 앱을 삭제하거나 데이터를 초기화할 필요가 없습니다.</p></section>}
    </div>
    <footer className="release-announcement-footer">
      {saveError&&<p role="alert">이 기기에 표시 설정을 저장하지 못했습니다. 확인으로 닫을 수 있습니다.</p>}
      {last?<><div className="release-final-top"><button className="release-back-link" type="button" onClick={()=>move(-1)}>← 이전</button><small>설정 → 업데이트 내역에서 다시 볼 수 있습니다.</small></div><div><button type="button" className="release-dismiss" onClick={dismissForever}>다시 보지 않기</button><button type="button" className="release-confirm" onClick={onDismiss}>확인</button></div></>:<><small>{step===1?'아래 화면 예시는 스크롤로 확인할 수 있어요.':'좌우로 밀거나 다음을 눌러 계속 확인하세요.'}</small><div><button type="button" className="release-dismiss" disabled={step===0} onClick={()=>move(-1)}>← 이전</button><button type="button" className="release-confirm" onClick={()=>move(1)}>다음 ({step+2}/{RELEASE_NOTICE_STEPS}) →</button></div></>}
    </footer>
  </dialog>;
}
