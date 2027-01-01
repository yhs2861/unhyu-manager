import type { AppSettings } from '../types/settings';
import { getSpecialVacationRemaining, setSpecialVacationRemaining } from './specialVacation';
import { getAnnualVacationBalances, setAnnualVacationBalances } from './annualVacation';

export type NumericSettingsKey = Exclude<
  keyof AppSettings,
  'isSetupCompleted' | 'birthdayCalendarType' | 'birthdayLeapMonth' | 'annualVacationByYear' | 'specialVacationByYear'
>;

export type SettingsFormState = Record<NumericSettingsKey, string>;

export function createSettingsForm(settings: AppSettings, date: string): SettingsFormState {
  const balances = getAnnualVacationBalances(settings, date);
  return {
    carryOverUnhyu: String(settings.carryOverUnhyu),
    currentUnhyu: String(settings.currentUnhyu),
    firstHalfAnnual: String(balances.firstHalfAnnual),
    secondHalfAnnual: String(balances.secondHalfAnnual),
    specialVacation: String(getSpecialVacationRemaining(settings, date)),
    checkupVacation: String(settings.checkupVacation ?? 0),
    birthdayMonth: String(settings.birthdayMonth),
    birthdayDay: String(settings.birthdayDay),
  };
}

export function toSettingsNumber(value: string) {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return 0;
  }

  const parsedValue = Number(trimmedValue);

  return Number.isFinite(parsedValue) ? parsedValue : 0;
}

export function formToSettings(form: SettingsFormState, baseSettings: AppSettings, date: string): AppSettings {
  return setSpecialVacationRemaining(setAnnualVacationBalances({
    ...baseSettings,
    carryOverUnhyu: toSettingsNumber(form.carryOverUnhyu),
    currentUnhyu: toSettingsNumber(form.currentUnhyu),
    checkupVacation: toSettingsNumber(form.checkupVacation) === 1 ? 1 : 0,
    birthdayMonth: toSettingsNumber(form.birthdayMonth),
    birthdayDay: toSettingsNumber(form.birthdayDay),
  }, {
    firstHalfAnnual: toSettingsNumber(form.firstHalfAnnual),
    secondHalfAnnual: toSettingsNumber(form.secondHalfAnnual),
  }, date), toSettingsNumber(form.specialVacation), date);
}

export function clearZeroOnFocus(value: string) {
  return value === '0' ? '' : value;
}

export function restoreZeroOnBlur(value: string) {
  return value.trim() === '' ? '0' : value;
}

/** Settings pages are long-lived drafts. Merge only edits the user actually
 * made, into the settings re-read inside withDataWrite. Never refund a leave
 * deduction or overwrite an adjustment from another tab with an old display. */
export class SettingsEditError extends Error {}

export function isValidUnhyuInput(raw: string) {
  const value = Number(raw.trim());
  return raw.trim() !== '' && Number.isSafeInteger(value * 2);
}

const leaveFields = ['firstHalfAnnual', 'secondHalfAnnual', 'specialVacation', 'checkupVacation'] as const;
const birthdayFields = ['birthdayMonth', 'birthdayDay'] as const;
const fieldLabels: Record<typeof leaveFields[number], string> = {
  firstHalfAnnual: '상반기 일휴',
  secondHalfAnnual: '하반기 일휴',
  specialVacation: '특휴',
  checkupVacation: '검진',
};

function readWhole(raw: string, label: string, min: number, max = Number.MAX_SAFE_INTEGER) {
  const value = Number(raw.trim());
  if (!raw.trim() || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new SettingsEditError(label + (max === Number.MAX_SAFE_INTEGER ? '를 0 이상의 정수로 입력해 주세요.' : ' 입력 범위를 확인해 주세요. (' + min + '~' + max + ')'));
  }
  return value;
}

export type BirthdayBasis = Pick<AppSettings, 'birthdayCalendarType' | 'birthdayLeapMonth'>;

function basisValue(settings: BirthdayBasis) {
  // Leap month has no meaning for a solar birthday.
  return settings.birthdayCalendarType === 'solar' ? 'solar' : settings.birthdayLeapMonth ? 'lunar-leap' : 'lunar';
}

function birthdayValid(form: SettingsFormState, basis: BirthdayBasis) {
  const month = readWhole(form.birthdayMonth, '생일 월', 0, 12);
  const day = readWhole(form.birthdayDay, '생일 일', 0, 31);
  // Existing apps allow birthday to be unset; preserve this explicit choice.
  if (month === 0 && day === 0) return { birthdayMonth: 0, birthdayDay: 0 };
  // Solar birthday leave is determined by month, so a month-only legacy
  // setting remains usable. A lunar birthday needs the date to be converted.
  if (month > 0 && day === 0 && basis.birthdayCalendarType === 'solar') return { birthdayMonth: month, birthdayDay: 0 };
  if (month === 0 || day === 0) throw new SettingsEditError('유효한 생일 월과 일을 입력하거나 둘 다 0(미설정)으로 입력해 주세요.');
  // A solar leap-day anniversary and a lunar 30th can be legitimate birthdays
  // even in years in which they do not occur, so validate their calendar domain.
  const maxDay = basis.birthdayCalendarType === 'lunar' ? 30 : new Date(Date.UTC(2000, month, 0)).getUTCDate();
  if (day > maxDay) throw new SettingsEditError(`${month}월은 ${maxDay}일까지 입력할 수 있습니다.`);
  return { birthdayMonth: month, birthdayDay: day };
}

function conflict(label: string): never {
  throw new SettingsEditError(`${label} 값이 다른 화면에서 변경되었습니다. 기존 데이터는 보존되었습니다. 화면을 다시 열고 확인해 주세요.`);
}

// Do not compare a stale rendered form with latest storage to determine edits:
// that would classify someone else's new balance as this user's edit.
export function settingsFormDirty(form: SettingsFormState, basis: BirthdayBasis, opened: AppSettings, date: string) {
  const original = createSettingsForm(opened, date);
  return [...leaveFields, ...birthdayFields].some(key => form[key] !== original[key]) || basisValue(basis) !== basisValue(opened);
}

export function mergeSettingsForm(
  form: SettingsFormState,
  proposedBasis: BirthdayBasis,
  opened: AppSettings,
  latest: AppSettings,
  date: string,
  validateAll = false,
): AppSettings {
  if (opened.isSetupCompleted !== latest.isSetupCompleted) conflict('초기 설정 상태');
  const original = createSettingsForm(opened, date);
  const current = createSettingsForm(latest, date);
  const changed = (key: NumericSettingsKey) => form[key] !== original[key];
  const balances = { ...getAnnualVacationBalances(latest, date) };
  let next = latest;
  let annualEdited = false;

  for (const key of leaveFields) {
    const edited = changed(key);
    // A valid legacy backup may contain balances whose old semantics are
    // unusual; do not rewrite or reject them when saving an unrelated edit.
    if (!edited && !validateAll) continue;
    const value = readWhole(edited ? form[key] : current[key], fieldLabels[key], 0, key === 'checkupVacation' ? 1 : Number.MAX_SAFE_INTEGER);
    if (!edited) continue;
    if (Number(original[key]) !== Number(current[key]) && value !== Number(current[key])) conflict(fieldLabels[key]);
    if (key === 'firstHalfAnnual' || key === 'secondHalfAnnual') {
      balances[key] = value;
      annualEdited = true;
    } else if (key === 'specialVacation') {
      next = setSpecialVacationRemaining(next, value, date);
    } else {
      next = { ...next, checkupVacation: value };
    }
  }
  if (annualEdited) next = setAnnualVacationBalances(next, balances, date);

  // Calendar type, leap-month flag, month and day are one logically atomic
  // value; do not mix a stale solar date with a concurrent lunar date edit.
  const birthdayEdited = birthdayFields.some(changed) || basisValue(proposedBasis) !== basisValue(opened);
  if (birthdayEdited) {
    const birthday = birthdayValid(form, proposedBasis);
    const birthdayChangedElsewhere = birthdayFields.some(key => current[key] !== original[key]) || basisValue(latest) !== basisValue(opened);
    if (birthdayChangedElsewhere && (birthdayFields.some(key => Number(current[key]) !== birthday[key]) || basisValue(proposedBasis) !== basisValue(latest))) conflict('생일');
    next = {
      ...next, ...birthday,
      birthdayCalendarType: proposedBasis.birthdayCalendarType,
      birthdayLeapMonth: proposedBasis.birthdayCalendarType === 'lunar' && proposedBasis.birthdayLeapMonth,
    };
  } else if (validateAll) {
    birthdayValid(current, latest);
  }

  return next;
}
