import type { DailyRecord } from '../types/dailyRecord';
import type { AnnualVacationBalances, AppSettings } from '../types/settings';
import {
  defaultAnnualVacationDays, getCurrentAnnualVacationTarget,
  getTrackedAnnualVacationYear, setAnnualVacationBalances,
} from '../utils/annualVacation';
import { loadSpecialVacationByYear, setSpecialVacationRemaining, defaultSpecialVacationDays } from '../utils/specialVacation';
import { getRecordVacationUsages } from '../utils/vacationUsage';
import { getRecords } from './LocalStorage';

export const SETTINGS_STORAGE_KEY = 'unhyu-manager-settings';

const defaultSettings: AppSettings = {
  isSetupCompleted: false,
  carryOverUnhyu: 0,
  currentUnhyu: 0,
  firstHalfAnnual: defaultAnnualVacationDays,
  secondHalfAnnual: defaultAnnualVacationDays,
  specialVacation: 1,
  checkupVacation: 0,
  birthdayCalendarType: 'solar',
  birthdayMonth: 1,
  birthdayDay: 1,
  birthdayLeapMonth: false,
};

function normalizeNumber(value: number | undefined, fallback: number) {
  const numberValue = Number(value ?? fallback);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function loadAnnualVacationByYear(
  stored: AppSettings['annualVacationByYear'],
  readRecords: () => DailyRecord[],
): Record<string, AnnualVacationBalances> {
  const byYear: Record<string, AnnualVacationBalances> = {};
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
    for (const [year, balances] of Object.entries(stored)) {
      if (getTrackedAnnualVacationYear(year) !== year || year.length !== 4 ||
          !balances || typeof balances !== 'object' || Array.isArray(balances)) continue;
      byYear[year] = {
        firstHalfAnnual: normalizeNumber(balances.firstHalfAnnual, defaultAnnualVacationDays),
        secondHalfAnnual: normalizeNumber(balances.secondHalfAnnual, defaultAnnualVacationDays),
      };
    }
    return byYear;
  }

  // A legacy backup's export date says nothing about the year of its balances.
  // Only dated records can reduce the new year's initial allotment on migration.
  for (const record of readRecords()) {
    if (!record || typeof record.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(record.date)) continue;
    const year = getTrackedAnnualVacationYear(record.date);
    if (!year) continue;
    const used = getRecordVacationUsages(record).ilhyu;
    if (!Number.isFinite(used) || used <= 0) continue;
    const balances = byYear[year] ??= {
      firstHalfAnnual: defaultAnnualVacationDays,
      secondHalfAnnual: defaultAnnualVacationDays,
    };
    balances[getCurrentAnnualVacationTarget(record.date)] -= used;
  }
  return byYear;
}

function normalizeSettings(value: Partial<AppSettings>, readRecords = getRecords): AppSettings {
  return {
    isSetupCompleted: value.isSetupCompleted === true,
    carryOverUnhyu: normalizeNumber(value.carryOverUnhyu, defaultSettings.carryOverUnhyu),
    currentUnhyu: normalizeNumber(value.currentUnhyu, defaultSettings.currentUnhyu),
    firstHalfAnnual: normalizeNumber(value.firstHalfAnnual, defaultSettings.firstHalfAnnual),
    secondHalfAnnual: normalizeNumber(value.secondHalfAnnual, defaultSettings.secondHalfAnnual),
    specialVacation: normalizeNumber(value.specialVacation, defaultSettings.specialVacation),
    checkupVacation: value.checkupVacation === 1 ? 1 : 0,
    birthdayCalendarType: value.birthdayCalendarType === 'lunar' ? 'lunar' : 'solar',
    birthdayMonth: clamp(normalizeNumber(value.birthdayMonth, defaultSettings.birthdayMonth), 0, 12),
    birthdayDay: clamp(normalizeNumber(value.birthdayDay, defaultSettings.birthdayDay), 0, 31),
    birthdayLeapMonth: value.birthdayLeapMonth === true,
    annualVacationByYear: loadAnnualVacationByYear(value.annualVacationByYear, readRecords),
    specialVacationByYear: loadSpecialVacationByYear(value.specialVacationByYear, readRecords),
  };
}

export function getSettings() {
  let storedValue: string | null;

  try {
    storedValue = localStorage.getItem(SETTINGS_STORAGE_KEY);
  } catch (error) {
    console.error('[Storage] Unable to read settings:', error);
    return defaultSettings;
  }

  if (!storedValue) {
    return defaultSettings;
  }

  try {
    const parsedValue = JSON.parse(storedValue);
    if (!parsedValue || typeof parsedValue !== 'object' || Array.isArray(parsedValue)) {
      return defaultSettings;
    }
    return normalizeSettings(parsedValue as Partial<AppSettings>);
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(settings: AppSettings, backupRecords?: DailyRecord[]) {
  const nextSettings = normalizeSettings(settings, backupRecords ? () => backupRecords : getRecords);
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(nextSettings));
  return nextSettings;
}

export function resetSettings(isSetupCompleted = false) {
  const previous = getSettings();
  return saveSettings(setSpecialVacationRemaining(setAnnualVacationBalances({
    ...defaultSettings,
    isSetupCompleted,
    firstHalfAnnual: previous.firstHalfAnnual,
    secondHalfAnnual: previous.secondHalfAnnual,
    annualVacationByYear: previous.annualVacationByYear,
    specialVacation: previous.specialVacation,
    specialVacationByYear: previous.specialVacationByYear,
  }, {
    firstHalfAnnual: defaultAnnualVacationDays,
    secondHalfAnnual: defaultAnnualVacationDays,
  }), defaultSpecialVacationDays));
}
