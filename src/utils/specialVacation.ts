import type { AppSettings } from '../types/settings';
import type { DailyRecord } from '../types/dailyRecord';
import { getTrackedAnnualVacationYear } from './annualVacation';
import { getRecordVacationUsages } from './vacationUsage';
import { today } from './date';

export const defaultSpecialVacationDays = 1;

// Preserve the old field for records before 2027, and isolate later years.
export function getSpecialVacationRemaining(settings: AppSettings, date = today()) {
  const year = getTrackedAnnualVacationYear(date);
  return year ? settings.specialVacationByYear?.[year] ?? defaultSpecialVacationDays : settings.specialVacation;
}

export function setSpecialVacationRemaining(settings: AppSettings, days: number, date = today()): AppSettings {
  if (getSpecialVacationRemaining(settings, date) === days) return settings;
  const year = getTrackedAnnualVacationYear(date);
  if (!year) return { ...settings, specialVacation: days };
  return { ...settings, specialVacationByYear: { ...settings.specialVacationByYear, [year]: days } };
}

export function loadSpecialVacationByYear(
  stored: AppSettings['specialVacationByYear'], readRecords: () => DailyRecord[],
): Record<string, number> {
  const byYear: Record<string, number> = {};
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const [year, balance] of Object.entries(stored)) {
      if (year.length === 4 && getTrackedAnnualVacationYear(year) === year &&
          typeof balance === 'number' && Number.isFinite(balance)) byYear[year] = balance;
    }
  }
  // On migration/restore, reconstruct only missing year balances from that
  // year's dated records. Stored year balances are authoritative (manual edits).
  const inferred: Record<string, number> = {};
  for (const record of readRecords()) {
    if (!record || typeof record.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(record.date)) continue;
    const year = getTrackedAnnualVacationYear(record.date);
    if (!year || Object.prototype.hasOwnProperty.call(byYear, year)) continue;
    const used = getRecordVacationUsages(record).special;
    if (Number.isFinite(used) && used > 0)
      inferred[year] = (inferred[year] ?? defaultSpecialVacationDays) - used;
  }
  return { ...byYear, ...inferred };
}
