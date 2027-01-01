import changelogText from '../../../CHANGELOG.md?raw';
import { MarineGlyph } from '../../components/MarineIcons';
import AutoBackupPanel from '../../components/AutoBackupPanel';
import HarborHeader from '../../components/HarborHeader';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { APP_VERSION } from '../../appVersion';
import { getRecords } from '../../storage/LocalStorage';
import { BackupValidationError, restoreBackup, validateBackup, type BackupFile } from '../../storage/backup';
import { withDataWrite } from '../../storage/dataWrite';
import { getSettings, resetSettings, saveSettings } from '../../storage/SettingsStorage';
import { getSummaries } from '../../storage/SummaryStorage';
import type { AppSettings } from '../../types/settings';
import {
  getCurrentAnnualVacationLabel,
  getCurrentAnnualVacationRemaining,
} from '../../utils/annualVacation';
import { today } from '../../utils/date';
import { getUnhyuBalanceAtDate, setUnhyuBalanceAtDate } from '../../utils/unhyuBalance';
import {
  clearZeroOnFocus,
  createSettingsForm,
  mergeSettingsForm,
  settingsFormDirty,
  isValidUnhyuInput,
  SettingsEditError,
  restoreZeroOnBlur,
  type NumericSettingsKey,
} from '../../utils/settingsForm';

type SettingsField = {
  key: NumericSettingsKey;
  label: string;
  step: string;
  max?: string;
};

const settingsFields: SettingsField[] = [
  { key: 'firstHalfAnnual', label: '상반기 일휴', step: '1' },
  { key: 'secondHalfAnnual', label: '하반기 일휴', step: '1' },
  { key: 'specialVacation', label: '특휴', step: '1' },
  { key: 'checkupVacation', label: '검진 (0 또는 1)', step: '1', max: '1' },
  { key: 'birthdayMonth', label: '생일 월', step: '1', max: '12' },
  { key: 'birthdayDay', label: '생일 일', step: '1', max: '31' },
];

const workSettingFields = settingsFields.slice(0, 4);
const vacationSettingFields = settingsFields.slice(4);

// The same changelog used by the release source is displayed in the app.
const releaseNotes = changelogText.split(/^## Version /m).slice(1).map((entry) => {
  const [version, ...lines] = entry.trim().split(/\r?\n/);
  return { version: version.trim(), changes: lines.filter((line) => line.startsWith('- ')).map((line) => line.slice(2)) };
}).filter(release => APP_VERSION.includes('preview') || !release.version.includes('preview'));

function SettingsPage({ onShowReleaseNotice }: { onShowReleaseNotice?: () => void }) {
  const navigate = useNavigate();
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [editingDate] = useState(today);
  const [settings, setSettings] = useState<AppSettings>(() => getSettings());
  const [settingsForm, setSettingsForm] = useState(() => createSettingsForm(settings, editingDate));
  const openedSettings = useRef(settings);
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);
  const messageTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(messageTimer.current), []);
  const adjustmentRef = useRef<HTMLDetailsElement>(null);
  const [adjustmentBalance, setAdjustmentBalance] = useState(() => getUnhyuBalanceAtDate(settings, getRecords(), editingDate));
  const [adjustmentInput, setAdjustmentInput] = useState(() => String(adjustmentBalance));
  let previewSettings = getSettings();
  try { previewSettings = mergeSettingsForm(settingsForm, settings, openedSettings.current, previewSettings, editingDate); } catch { /* An invalid or conflicting draft is not a new balance. */ }
  const swipeDirty = settingsFormDirty(settingsForm, settings, openedSettings.current, editingDate) ||
    adjustmentInput !== String(adjustmentBalance);

  const showMessage = (nextMessage: string, isError = false) => {
    window.clearTimeout(messageTimer.current);
    setMessage(nextMessage);
    setMessageIsError(isError);
    messageTimer.current = window.setTimeout(() => setMessage(''), isError ? 6500 : 2200);
  };

  const showSavedMessage = () => {
    showMessage('저장되었습니다.');
  };

  const handleChange = (key: NumericSettingsKey, value: string) => {
    setSettingsForm((previousSettings) => ({
      ...previousSettings,
      [key]: value,
    }));
  };

  const installSavedSettings = (saved: AppSettings) => {
    openedSettings.current = saved;
    setSettings(saved);
    setSettingsForm(createSettingsForm(saved, editingDate));
    const balance = getUnhyuBalanceAtDate(saved, getRecords(), editingDate);
    setAdjustmentBalance(balance);
    setAdjustmentInput(String(balance));
  };

  // Re-read and merge only this user's edits while holding the data-write lock.
  const saveOrdinarySettings = (isSetupCompleted: boolean) => withDataWrite(() => {
    if (today() !== editingDate) throw new SettingsEditError('날짜가 바뀌었습니다. 설정 화면을 다시 열어 주세요.');
    const latest = getSettings();
    return saveSettings({
      ...mergeSettingsForm(settingsForm, settings, openedSettings.current, latest, editingDate),
      isSetupCompleted,
    });
  });

  const handleSave = async () => {
    try {
      const savedSettings = await saveOrdinarySettings(true);
      installSavedSettings(savedSettings);
      showSavedMessage();
    } catch (error) { showMessage(error instanceof SettingsEditError ? error.message : '저장하지 못했습니다. 다시 확인해 주세요.', true); }
  };

  const refreshAdjustment = () => {
    const latest = getSettings();
    const balance = getUnhyuBalanceAtDate(latest, getRecords(), editingDate);
    setAdjustmentBalance(balance);
    setAdjustmentInput(String(balance));
    setSettings(previous => ({...previous, carryOverUnhyu:latest.carryOverUnhyu, currentUnhyu:latest.currentUnhyu}));
  };

  const handleApplyAdjustment = async () => {
    const target = Number(adjustmentInput.trim());
    if (!isValidUnhyuInput(adjustmentInput)) {
      showMessage('운휴를 0.5일 단위로 입력해 주세요.', true); return;
    }
    if (target === adjustmentBalance) { showMessage('변경된 운휴가 없습니다.'); return; }
    if (!window.confirm(`현재 운휴를 ${adjustmentBalance}일에서 ${target}일로 조정하시겠습니까? 기존 근태 기록은 유지됩니다.`)) return;
    try {
      const saved = await withDataWrite(() => {
        const latest = getSettings(), records = getRecords();
        if (today() !== editingDate || getUnhyuBalanceAtDate(latest, records, editingDate) !== adjustmentBalance) return null;
        return saveSettings(setUnhyuBalanceAtDate(latest, records, editingDate, target, 'adjustment'));
      });
      if (!saved) { refreshAdjustment(); showMessage('잔여량이 변경됐습니다. 다시 확인해 주세요.', true); return; }
      setSettings(previous => ({...previous, carryOverUnhyu:saved.carryOverUnhyu, currentUnhyu:saved.currentUnhyu}));
      setSettingsForm(form => ({ ...form, carryOverUnhyu:String(saved.carryOverUnhyu), currentUnhyu:String(saved.currentUnhyu) }));
      setAdjustmentBalance(target); setAdjustmentInput(String(target));
      if (adjustmentRef.current) adjustmentRef.current.open = false;
      showMessage('운휴 잔여량을 조정했습니다.');
    } catch { showMessage('운휴를 조정하지 못했습니다.', true); }
  };

  const handleBirthdayBasisSelect = (value: string) => {
    setSettings((previousSettings) => ({
      ...previousSettings,
      birthdayCalendarType: value === 'solar' ? 'solar' : 'lunar',
      birthdayLeapMonth: value === 'solar' ? previousSettings.birthdayLeapMonth : value === 'lunar-leap',
    }));
  };

  const handleReset = async () => {
    const before = getSettings();
    const beforeRecords = JSON.stringify(getRecords());
    const shouldReset = window.confirm(
      '설정값을 초기화하면 운휴와 휴가 설정이 기본값으로 변경됩니다.\n근무 기록은 유지됩니다.\n정말 초기화하시겠습니까?',
    );

    if (!shouldReset) {
      return;
    }

    try {
      const defaultSettings = await withDataWrite(() => {
        if (today() !== editingDate || JSON.stringify(getSettings()) !== JSON.stringify(before) ||
            JSON.stringify(getRecords()) !== beforeRecords) {
          throw new SettingsEditError('근태 또는 설정이 다른 화면에서 변경되었습니다. 다시 확인해 주세요.');
        }
        return resetSettings(true);
      });
      installSavedSettings(defaultSettings);
      showSavedMessage();
    } catch (error) {
      showMessage(error instanceof SettingsEditError ? error.message : '초기화하지 못했습니다. 다시 확인해 주세요.', true);
    }
  };

  const handleRestartSetup = async () => {
    try {
      await saveOrdinarySettings(false);
      navigate('/setup');
    } catch (error) { showMessage(error instanceof SettingsEditError ? error.message : '초기 설정을 열지 못했습니다.', true); }
  };

  const handleFocus = (key: NumericSettingsKey) => {
    setSettingsForm((previousSettings) => ({
      ...previousSettings,
      [key]: clearZeroOnFocus(previousSettings[key]),
    }));
  };

  const handleBlur = (key: NumericSettingsKey) => {
    setSettingsForm((previousSettings) => ({
      ...previousSettings,
      [key]: restoreZeroOnBlur(previousSettings[key]),
    }));
  };

  const handleBackup = () => {
    const backup: BackupFile = {
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      settings: getSettings(),
      records: getRecords(),
      summary: getSummaries(),
    };
    const backupJson = JSON.stringify(backup, null, 2);
    const blob = new Blob([backupJson], { type: 'application/json' });
    const downloadUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement('a');

    downloadLink.href = downloadUrl;
    downloadLink.download = `unhyu-manager-backup-${today()}.json`;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    URL.revokeObjectURL(downloadUrl);
    showMessage('백업 파일을 만들었습니다.');
  };

  const handleRestoreClick = () => {
    restoreInputRef.current?.click();
  };

  const handleRestoreFile = async (file: File) => {
    try {
      const backup = validateBackup(JSON.parse(await file.text()));

      const shouldRestore = window.confirm(
        '기존 데이터가 모두 백업 파일 내용으로 교체됩니다. 복원하시겠습니까?',
      );

      if (!shouldRestore) {
        return;
      }

      const restoredSettings = await withDataWrite(() => restoreBackup(backup),{restoreBackup:true});
      installSavedSettings(restoredSettings);
      showMessage('복원이 완료되었습니다.');
      window.setTimeout(() => {
        navigate('/');
      }, 700);
    } catch (error) {
      showMessage(error instanceof BackupValidationError ? error.message
        : error instanceof SyntaxError ? '올바른 백업 파일이 아닙니다. 기존 데이터는 변경하지 않았습니다.'
        : '백업을 복원하지 못했습니다. 저장 공간과 기존 기록을 확인해 주세요.', true);
    }
  };

  return (
    <main className="app-shell settings-page" data-swipe-dirty={swipeDirty}>
      <HarborHeader title="설정" subtitle="앱 기본값 및 데이터 관리" />

      <section className="settings-card" aria-label="근무 설정 입력">
        <div className="settings-card-heading">
          <span className="section-icon-badge settings-work" aria-hidden="true"><MarineGlyph symbol="⚙️"/></span>
          <div>
            <h2>근무 설정</h2>
            <p>휴가 잔여일 · 검진 대상 1 / 비대상 0</p>
          </div>
          <div className="settings-annual-pill" aria-label="현재 기간 일휴">
            <small>{getCurrentAnnualVacationLabel(editingDate)}</small>
            <strong>일휴 {getCurrentAnnualVacationRemaining(previewSettings, editingDate)}일</strong>
          </div>
        </div>
        <div className="settings-panel compact-settings-fields ordinary-leave-fields">
          {workSettingFields.map((field) => (
            <label className="settings-field" key={field.key}>
              <span>{field.key === 'checkupVacation' ? '검진' : field.label}</span>
              <input
                aria-label={field.label}
                inputMode="decimal"
                max={field.max}
                min="0"
                step={field.step}
                type="number"
                value={settingsForm[field.key]}
                onBlur={() => handleBlur(field.key)}
                onChange={(event) => handleChange(field.key, event.target.value)}
                onFocus={() => handleFocus(field.key)}
              />
            </label>
          ))}
        </div>
      </section>

      <section className="settings-card birthday-settings-card" aria-label="생일휴가 설정">
        <div className="settings-card-heading">
          <span className="section-icon-badge settings-vacation" aria-hidden="true"><MarineGlyph symbol="🎂"/></span>
          <h2>생일휴가 설정</h2>
        </div>
        <div className="birthday-settings-row">
          <label className="birthday-inline-field birthday-basis">
            <span className="sr-only">생일 기준</span>
            <select
              aria-label="생일 기준"
              value={settings.birthdayCalendarType === 'solar' ? 'solar' : settings.birthdayLeapMonth ? 'lunar-leap' : 'lunar'}
              onChange={(event) => handleBirthdayBasisSelect(event.target.value)}
            >
              <option value="solar">양력</option>
              <option value="lunar">음력</option>
              <option value="lunar-leap">음력 윤달</option>
            </select>
          </label>
          {vacationSettingFields.map((field) => (
            <label className="birthday-inline-field" key={field.key}>
              <input
                aria-label={field.label}
                inputMode="numeric"
                max={field.max}
                min="0"
                step={field.step}
                type="number"
                value={settingsForm[field.key]}
                onBlur={() => handleBlur(field.key)}
                onChange={(event) => handleChange(field.key, event.target.value)}
                onFocus={() => handleFocus(field.key)}
              />
              <span>{field.key === 'birthdayMonth' ? '월' : '일'}</span>
            </label>
          ))}
        </div>
      </section>

      <button className="settings-save-button compact-settings-save" type="button" onClick={handleSave}>
        설정 저장
      </button>

      <section className="data-management-card" aria-label="데이터 관리">
        <div className="settings-card-heading">
          <span className="section-icon-badge data" aria-hidden="true"><MarineGlyph symbol="💾"/></span>
          <div>
            <h2>데이터 및 설정 관리</h2>
            <p>백업 · 복원 · 초기 설정</p>
          </div>
        </div>
        <AutoBackupPanel onRestored={()=>navigate('/',{replace:true})}/>
        <div className="data-management-actions">
          <button type="button" onClick={handleBackup}>
            파일 백업
          </button>
          <button type="button" onClick={handleRestoreClick}>
            파일 복원
          </button>
          <button className="settings-setup-button" type="button" onClick={handleRestartSetup}>
            초기 설정 다시 하기
          </button>
          <button className="settings-reset-button" type="button" onClick={handleReset}>
            설정 초기화
          </button>
        </div>
        <details className="unhyu-adjustment" ref={adjustmentRef} onToggle={(event) => { if(event.currentTarget.open) refreshAdjustment(); }}>
          <summary><span>운휴 조정</span><small>필요할 때만 사용</small><span aria-hidden="true">⌄</span></summary>
          <div className="unhyu-adjustment-inner">
            <p>회사 잔여일과 다를 때만 현재 보유 운휴를 수정하세요. 기존 근태 기록은 변경하지 않습니다.</p>
            <div className="unhyu-breakdown"><span>시작 운휴 <b>{settings.carryOverUnhyu}일</b></span><span>변동 운휴 <b>{settings.currentUnhyu}일</b></span></div>
            <label className="birthday-inline-field adjustment-field">
              <span>현재 보유 운휴</span>
              <input aria-label="현재 보유 운휴 조정" type="number" inputMode="decimal" step="0.5" value={adjustmentInput}
                onChange={(event) => setAdjustmentInput(event.target.value)}/>
              <span>일</span>
            </label>
            <button className="settings-setup-button adjustment-apply" type="button" onClick={handleApplyAdjustment}>운휴 조정 적용</button>
          </div>
        </details>
        <input
          ref={restoreInputRef}
          accept="application/json,.json"
          className="visually-hidden-input"
          type="file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';

            if (file) {
              void handleRestoreFile(file);
            }
          }}
        />
      </section>

      {message ? (
        <div className="settings-message-overlay" role={messageIsError ? 'alert' : 'status'}>
          <div className="settings-message-popup">
            <span className="settings-message-icon" aria-hidden="true">
              {messageIsError ? '!' : '✓'}
            </span>
            <span>{message}</span>
          </div>
        </div>
      ) : null}

      <section className="app-info-card compact-app-info" aria-label="앱 정보">
        <details className="release-notes">
          <summary className="compact-app-heading">
            <span className="section-icon-badge info" aria-hidden="true"><MarineGlyph symbol="ℹ️"/></span>
            <div>
              <strong>운휴매니저</strong>
              <p>버전별 업데이트 내역</p>
              <p>Developer by <b>양희수</b></p>
            </div>
            <span className="compact-version">v{APP_VERSION}</span>
            <span className="release-chevron" aria-hidden="true">⌄</span>
          </summary>
          <div className="release-notes-list">
            {onShowReleaseNotice && <button className="settings-setup-button" type="button" onClick={onShowReleaseNotice}>3.0.0 업데이트 안내 다시 보기</button>}
            {releaseNotes.map((release) => (
              <details key={release.version} className="release-entry" open={release.version === APP_VERSION ? true : undefined}>
                <summary>
                  <span>v{release.version}</span>
                  {release.version === APP_VERSION ? <b>현재 버전</b> : release.version.includes('preview') ? <small>테스트판</small> : <small>운영판</small>}
                </summary>
                <ul>{release.changes.map((change, index) => <li key={index}>{change}</li>)}</ul>
              </details>
            ))}
          </div>
        </details>
      </section>
    </main>
  );
}

export default SettingsPage;
