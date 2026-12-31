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
