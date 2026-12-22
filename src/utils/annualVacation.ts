import type { AnnualVacationBalances, AppSettings } from '../types/settings';
import { today } from './date';

// Previous releases used the same two fields every year. Keep them intact for
// legacy records; starting in 2027, use separate balances for each year.
export const firstTrackedAnnualVacationYear = '2027';
export const defaultAnnualVacationDays = 6;

export function getTrackedAnnualVacationYear(date: string) {
  const year = date.slice(0, 4);
  return /^\d{4}$/.test(year) && year >= firstTrackedAnnualVacationYear ? year : undefined;
}

export function getAnnualVacationBalances(settings: AppSettings, date = today()): AnnualVacationBalances {
  const year = getTrackedAnnualVacationYear(date);
  if (!year) {
    return { firstHalfAnnual: settings.firstHalfAnnual, secondHalfAnnual: settings.secondHalfAnnual };
  }
  return settings.annualVacationByYear?.[year] ?? {
    firstHalfAnnual: defaultAnnualVacationDays,
    secondHalfAnnual: defaultAnnualVacationDays,
  };
}

export function setAnnualVacationBalances(
  settings: AppSettings,
  balances: AnnualVacationBalances,
  date = today(),
): AppSettings {
  const year = getTrackedAnnualVacationYear(date);
  if (!year) return { ...settings, ...balances };
  return {
    ...settings,
    annualVacationByYear: { ...settings.annualVacationByYear, [year]: balances },
  };
}

export function getCurrentAnnualVacationTarget(
  date = today(),
): 'firstHalfAnnual' | 'secondHalfAnnual' {
  const month = Number(date.slice(5, 7));
  return month <= 6 ? 'firstHalfAnnual' : 'secondHalfAnnual';
}

export function getCurrentAnnualVacationRemaining(settings: AppSettings, date = today()) {
  return getAnnualVacationBalances(settings, date)[getCurrentAnnualVacationTarget(date)];
}

export function getCurrentAnnualVacationLabel(date = today()) {
  const month = Number(date.slice(5, 7));
  return month <= 6 ? '1월~6월 기준' : '7월~12월 기준';
}
