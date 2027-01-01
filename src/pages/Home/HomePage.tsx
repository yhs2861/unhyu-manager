import { PortHomeCards } from '../../port/PortInfo';
import { HarborScene, MarineIcon, Waves } from '../../components/MarineIcons';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getRecords } from '../../storage/LocalStorage';
import { getSettings } from '../../storage/SettingsStorage';
import type { CarWork, ProductWork } from '../../types/work';
import {
  getCurrentAnnualVacationLabel,
  getCurrentAnnualVacationRemaining,
} from '../../utils/annualVacation';
import {
  getBirthdayVacationRemaining,
  isBirthdayVacationMonth,
} from '../../utils/birthdayVacation';
import { formatDateWithWeekday, monthKey, today } from '../../utils/date';
import { getSpecialVacationRemaining } from '../../utils/specialVacation';
import { getMonthOpeningUnhyu, getUnhyuBalanceAtDate } from '../../utils/unhyuBalance';
import { getActualUnhyuChange } from '../../utils/vacationUsage';
import { getRecordAbsenceUnits } from '../../utils/absence';

const productWorkLabels: Record<ProductWork, string> = {
  none: '없음',
  day: '주간',
  night: '야간',
  dayNight: '주간+야간',
};

const carWorkLabels: Record<CarWork, string> = {
  none: '없음',
  product: '제품',
  day: '주간',
  overtime: '연장',
};

function formatSignedNumber(value: number) {
  const formattedValue = Number.isInteger(value) ? `${value}` : value.toFixed(1);

  return value > 0 ? `+${formattedValue}` : formattedValue;
}

function formatDayValue(value: number) {
  const formattedValue = Number.isInteger(value) ? `${value}` : value.toFixed(1);

  return `${formattedValue}일`;
}

function formatSignedDayValue(value: number) {
  return `${formatSignedNumber(value)}일`;
}

function getUnhyuToneClassName(value: number) {
  if (value > 0) {
    return 'positive';
  }

  if (value < 0) {
    return 'negative';
  }

  return 'neutral';
}

function HomePage() {
  const navigate = useNavigate();
  const records = getRecords();
  const settings = getSettings();
  const [todayDate, setTodayDate] = useState(today);
  useEffect(() => {
    let timer: number;
    const refreshDate = () => {
      window.clearTimeout(timer);
      setTodayDate(today());
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 20);
      timer = window.setTimeout(refreshDate, midnight.getTime() - Date.now());
    };
    refreshDate();
    window.addEventListener('focus', refreshDate);
    document.addEventListener('visibilitychange', refreshDate);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refreshDate);
      document.removeEventListener('visibilitychange', refreshDate);
    };
  }, []);
  const currentMonth = monthKey(todayDate);
  const todayRecord = records.find((record) => record.date === todayDate);
  const monthlyRecords = records.filter((record) => monthKey(record.date) === currentMonth);
  const totalUnhyu = getUnhyuBalanceAtDate(settings, records, todayDate);
  const monthOpeningUnhyu = getMonthOpeningUnhyu(settings, records, currentMonth);
  const productTotal = monthlyRecords.reduce((total, record) => total + record.productPoint, 0);
  const carTotal = monthlyRecords.reduce((total, record) => total + record.carPoint, 0);
  const absenceCount = monthlyRecords.reduce(
    (total, record) => total + getRecordAbsenceUnits(record),
    0,
  );
  const netUnhyu = monthlyRecords.reduce(
    (total, record) => total + getActualUnhyuChange(record),
    0,
  );
  const annualVacation = getCurrentAnnualVacationRemaining(settings, todayDate);
  const isBirthdayMonth = isBirthdayVacationMonth(settings, todayDate);
  const birthdayVacationRemaining = getBirthdayVacationRemaining(settings, records, todayDate);
  const birthdayVacationStatus = isBirthdayMonth
    ? birthdayVacationRemaining > 0
      ? '사용 가능'
      : '사용 완료'
    : '해당 없음';
  const todayRecordSummary = todayRecord
    ? `제품: ${productWorkLabels[todayRecord.productWork]} · 자동차: ${
        carWorkLabels[todayRecord.carWork]
      }${getRecordAbsenceUnits(todayRecord) > 0 ? ` · 결근 ${getRecordAbsenceUnits(todayRecord)}` : ''}`
    : '';
  const netUnhyuTone = getUnhyuToneClassName(netUnhyu);

  return (
    <main className="app-shell home-page harbor-home">
      <header className="harbor-header">
        <div className="harbor-heading">
          <p>GWANGYANG PORT</p>
          <h1>운휴매니저</h1>
          <time dateTime={todayDate}>{formatDateWithWeekday(todayDate)}</time>
        </div>
        <HarborScene />
      </header>
      <section className="harbor-balance" aria-label="휴가 현황">
        <div className="balance-primary">
          <button type="button" className={`balance-main balance-${getUnhyuToneClassName(totalUnhyu)}`} onClick={() => navigate('/statistics')}>
            <span>현재 운휴</span>
            <strong>{formatDayValue(totalUnhyu).slice(0,-1)}<small>일</small></strong>
            <span className="carry-over">이월 {formatSignedDayValue(monthOpeningUnhyu)} 포함</span>
          </button>
          <button type="button" className="balance-leaves" onClick={() => navigate('/settings')} aria-label="휴가 설정 및 잔여량">
            <span className="leave-annual"><span>일휴<small>{getCurrentAnnualVacationLabel(todayDate).startsWith('1월') ? '상반기' : '하반기'}</small></span><b>{formatDayValue(annualVacation)}</b></span>
            <span className="leave-special"><span>특휴</span><b>{formatDayValue(getSpecialVacationRemaining(settings, todayDate))}</b></span>
            <span className="leave-checkup"><span>검진</span><b>{formatDayValue(settings.checkupVacation ?? 0)}</b></span>
            <span className={`leave-birthday ${isBirthdayMonth && birthdayVacationRemaining>0 ? "available" : ""}`}><span>생휴</span><b className="birthday-value">{isBirthdayMonth ? formatDayValue(birthdayVacationRemaining) : '해당 없음'}</b></span>
          </button>
        </div>
        <Waves />
        <span className="sr-only">생휴 {birthdayVacationStatus}</span>
      </section>

      <button className={`harbor-today harbor-surface ${todayRecord?'record-complete':'record-missing'}`} type="button" onClick={() => navigate(`/input?date=${todayDate}`)}>
        <span className="harbor-small-icon"><MarineIcon name={todayRecord?'check':'input'}/></span>
        <span className="harbor-today-label"><span className="today-kicker">오늘 입력</span><b className="today-state">{todayRecord ? '입력 완료' : '입력 필요'}</b><small>{todayRecord ? todayRecordSummary : '오늘 입력이 없습니다.'}</small></span>
        <span className="harbor-action">{todayRecord ? '수정' : '입력하기'}</span>
      </button>

      <PortHomeCards />

      <button className="harbor-month harbor-surface" type="button" onClick={() => navigate('/statistics')}>
        <span className="harbor-month-title"><b>이번 달 요약</b><small>{currentMonth}</small><MarineIcon name="chevron"/></span>
        <dl className="harbor-metrics">
          <div className="metric-product"><dt>제품부두</dt><dd>{formatDayValue(productTotal)}</dd></div>
          <div className="metric-car"><dt>자동차부두</dt><dd>{formatDayValue(carTotal)}</dd></div>
          <div className={`metric-absence ${absenceCount>0?"has-absence":""}`}><dt>결근</dt><dd>{absenceCount}회</dd></div>
          <div className={netUnhyuTone}><dt>순 운휴</dt><dd>{formatSignedDayValue(netUnhyu)}</dd></div>
        </dl>
      </button>
    </main>
  );
}

export default HomePage;
