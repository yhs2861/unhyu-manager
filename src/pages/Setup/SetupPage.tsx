import { MarineGlyph } from '../../components/MarineIcons';
import AutoBackupPanel from '../../components/AutoBackupPanel';
import HarborHeader from '../../components/HarborHeader';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getSettings, saveSettings } from '../../storage/SettingsStorage';
import { today } from '../../utils/date';
import { getRecords } from '../../storage/LocalStorage';
import { withDataWrite } from '../../storage/dataWrite';
import { getUnhyuBalanceAtDate, setUnhyuBalanceAtDate } from '../../utils/unhyuBalance';
import type { AppSettings } from '../../types/settings';
import {
  clearZeroOnFocus,
  createSettingsForm,
  mergeSettingsForm,
  isValidUnhyuInput,
  SettingsEditError,
  restoreZeroOnBlur,
  type NumericSettingsKey,
} from '../../utils/settingsForm';

type SetupField = {
  key: NumericSettingsKey;
  label: string;
  step: string;
  max?: string;
};

const setupFields: SetupField[] = [
  { key: 'firstHalfAnnual', label: '상반기 일휴', step: '1' },
  { key: 'secondHalfAnnual', label: '하반기 일휴', step: '1' },
  { key: 'specialVacation', label: '특휴', step: '1' },
  { key: 'checkupVacation', label: '검진 (0 또는 1)', step: '1', max: '1' },
  { key: 'birthdayMonth', label: '생일 월', step: '1', max: '12' },
  { key: 'birthdayDay', label: '생일 일', step: '1', max: '31' },
];

const setupSections = [
  {
    description: '상반기와 하반기 일휴 기준을 입력합니다.',
    fields: setupFields.slice(0, 2),
    icon: '📘',
    tone: 'annual',
    title: '일휴 설정',
  },
  {
    description: '특휴와 회사에서 부여된 검진 잔여일을 별도로 입력합니다.',
    fields: setupFields.slice(2, 4),
    icon: '💜',
    tone: 'special',
    title: '특별휴가',
  },
  {
    description: '생일휴가가 발생하는 월과 일을 입력합니다.',
    fields: setupFields.slice(4),
    icon: '🎂',
    tone: 'birthday',
    title: '생일 설정',
  },
];


function SetupPage() {
  const navigate = useNavigate();
  const [editingDate] = useState(today);
  const [baseSettings] = useState<AppSettings>(getSettings);
  const [settingsForm, setSettingsForm] = useState(() => createSettingsForm(baseSettings, editingDate));
  const [openingBalance] = useState(() => getUnhyuBalanceAtDate(baseSettings, getRecords(), editingDate));
  const [balanceInput, setBalanceInput] = useState(() => String(openingBalance));
  const [error, setError] = useState('');

  const handleChange = (key: NumericSettingsKey, value: string) => {
    setSettingsForm((previousSettings) => ({
      ...previousSettings,
      [key]: value,
    }));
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

  const handleSave = async () => {
    const total = Number(balanceInput.trim());
    if (!isValidUnhyuInput(balanceInput)) {
      setError('현재 보유 운휴를 0.5일 단위로 입력해 주세요.');
      return;
    }
    try {
      const saved = await withDataWrite(() => {
        const current = getSettings();
        const records = getRecords();
        if (today() !== editingDate) throw new SettingsEditError('날짜가 바뀌었습니다. 초기 설정 화면을 다시 열어 주세요.');
        const balanceEdited = total !== openingBalance;
        if (balanceEdited && getUnhyuBalanceAtDate(current, records, editingDate) !== openingBalance) {
          return false;
        }
        const next = mergeSettingsForm(settingsForm, baseSettings, baseSettings, current, editingDate, true);
        saveSettings({
          ...(balanceEdited ? setUnhyuBalanceAtDate(next, records, editingDate, total, 'opening') : next),
          isSetupCompleted: true,
        });
        return true;
      });
      if (!saved) {
        setError('운휴 잔여량이 다른 화면에서 변경됐습니다. 다시 열어 확인해 주세요.');
        return;
      }
      navigate('/', { replace: true });
    } catch (error) {
      setError(error instanceof SettingsEditError ? error.message : '저장하지 못했습니다. 다시 시도해 주세요.');
    }
  };

  return (
    <main className="app-shell setup-page">
      <HarborHeader title="초기 설정" subtitle="운휴매니저 시작하기" />
      <p className="harbor-intro">처음 한 번만 기본 휴가 정보를 입력하면 바로 사용할 수 있습니다.</p>
      <AutoBackupPanel onlyIfExists onRestored={()=>navigate('/',{replace:true})}/>

      <section className="setup-card setup-opening-unhyu" aria-label="운휴 설정">
        <div className="setup-card-heading">
          <span className="section-icon-badge setup-unhyu" aria-hidden="true"><MarineGlyph symbol="🌿"/></span>
          <div><h2>운휴 설정</h2><p>앱을 사용하기 시작할 때 회사에서 확인한 운휴 잔여일을 입력하세요.</p></div>
        </div>
        <label className="setup-field opening-unhyu-field">
          <span>현재 보유 운휴</span>
          <input aria-label="현재 보유 운휴" type="number" inputMode="decimal" step="0.5"
            value={balanceInput} onChange={(event) => setBalanceInput(event.target.value)}
            onFocus={() => setBalanceInput(clearZeroOnFocus(balanceInput))}
            onBlur={() => setBalanceInput(restoreZeroOnBlur(balanceInput))}/>
        </label>
        <p className="setup-opening-hint">이미 오늘 근무가 반영된 잔여량이라면 내일부터 근태를 기록하세요.</p>
      </section>

      {setupSections.map((section) => (
        <section className="setup-card" aria-label={section.title} key={section.title}>
          <div className="setup-card-heading">
            <span className={`section-icon-badge setup-${section.tone}`} aria-hidden="true">
              <MarineGlyph symbol={section.icon}/>
            </span>
            <div>
              <h2>{section.title}</h2>
              <p>{section.description}</p>
            </div>
          </div>
          <div className="setup-panel">
            {section.fields.map((field) => (
              <label className="setup-field" key={field.key}>
                <span>{field.label}</span>
                <input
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
      ))}

      {error ? <p className="setup-error" role="alert">{error}</p> : null}
      <button className="setup-save-button" type="button" onClick={handleSave}>
        저장하고 시작하기
      </button>
    </main>
  );
}

export default SetupPage;
