import type { AppSettings } from '../types/settings';
import type { DailyRecord } from '../types/dailyRecord';
import type { MonthlySummary } from '../types/monthlySummary';
import { replaceRecords, RECORDS_STORAGE_KEY } from './LocalStorage';
import { saveSettings, SETTINGS_STORAGE_KEY } from './SettingsStorage';
import { replaceSummaries, SUMMARIES_STORAGE_KEY } from './SummaryStorage';
import { withStorageRollback } from './dataWrite';

export type BackupFile = {
  version: string;
  exportedAt?: string;
  settings: AppSettings;
  records: DailyRecord[];
  summary: MonthlySummary[];
};

type Fields = Record<string, unknown>;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const text = (value: unknown): value is string => typeof value === 'string';
const bool = (value: unknown): value is boolean => typeof value === 'boolean';
const object = (value: unknown): value is Fields => value !== null && typeof value === 'object' && !Array.isArray(value);
const optional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value);
const oneOf = (value: unknown, options: readonly string[]) => text(value) && options.includes(value);
const numbers = (value: Fields, keys: readonly string[]) => keys.every((key) => finite(value[key]));
const nonnegative = (value: unknown) => finite(value) && value >= 0;
const validMonth = (value: unknown): value is string => text(value) && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const validDate = (value: unknown): value is string => {
  if (!text(value) || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const vacationTypes = ['unhyu', 'ilhyu', 'special', 'birthday', 'checkup'];
const dayNightSlots = ['product', 'absence', ...vacationTypes];

function validSettings(value: unknown) {
  return object(value) && bool(value.isSetupCompleted) && numbers(value, [
    'carryOverUnhyu', 'currentUnhyu', 'firstHalfAnnual', 'secondHalfAnnual',
    'specialVacation', 'birthdayMonth', 'birthdayDay',
  ]) && optional(value.checkupVacation, (n) => n === 0 || n === 1) && optional(value.birthdayCalendarType, (s) => oneOf(s, ['solar', 'lunar']))
    && optional(value.birthdayLeapMonth, bool)
    && optional(value.specialVacationByYear, (byYear) => object(byYear)
      && Object.entries(byYear).every(([year, balance]) => /^\d{4}$/.test(year) && year >= '2027' && finite(balance)))
    && optional(value.annualVacationByYear, (byYear) => object(byYear)
      && Object.entries(byYear).every(([year, balances]) =>
        /^\d{4}$/.test(year) && year >= '2027' && object(balances)
        && numbers(balances, ['firstHalfAnnual', 'secondHalfAnnual'])));
}

function validRecord(value: unknown): value is DailyRecord {
  return object(value) && text(value.id) && value.id.trim() !== '' &&
    validDate(value.date) && oneOf(value.productWork, ['none', 'day', 'night', 'dayNight']) &&
    oneOf(value.carWork, ['none', 'product', 'day', 'overtime']) &&
    numbers(value, ['productPoint', 'carPoint', 'difference']) &&
    bool(value.absence) && optional(value.absenceUnits, nonnegative) &&
    oneOf(value.vacationType, ['none', ...vacationTypes]) &&
    optional(value.vacationUsages, (usages) => object(usages) &&
      vacationTypes.every((key) => optional(usages[key], nonnegative)) && optional(usages.checkup, (n) => n === 0 || n === 1)) &&
    optional(value.dayNightWork, (work) => object(work) &&
      oneOf(work.day, dayNightSlots) && oneOf(work.night, dayNightSlots)) &&
    text(value.memo) && text(value.createdAt) && text(value.updatedAt);
}

function validSummary(value: unknown): value is MonthlySummary {
  return object(value) && validMonth(value.month) &&
    numbers(value, ['productTotal', 'carTotal', 'differenceTotal']) &&
    nonnegative(value.recordCount) && text(value.closedAt);
}

export class BackupValidationError extends Error {}

export function validateBackup(value: unknown): BackupFile {
  if (!object(value) || !text(value.version) || !/^\d+\.\d+\.\d+/.test(value.version)
      || !optional(value.exportedAt, text) || !validSettings(value.settings)
      || !Array.isArray(value.records) || !Array.isArray(value.summary)) {
    throw new BackupValidationError('백업 파일의 설정이나 구조가 올바르지 않습니다. 기존 데이터는 변경하지 않았습니다.');
  }
  if (!value.records.every(validRecord) || !value.summary.every(validSummary)) {
    throw new BackupValidationError('백업에 누락되거나 잘못된 기록이 있습니다. 기존 데이터는 변경하지 않았습니다.');
  }
  const dates = new Set<string>();
  const ids = new Set<string>();
  for (const record of value.records) {
    if (dates.has(record.date) || ids.has(record.id)) {
      throw new BackupValidationError('백업에 중복 근무 기록이 있습니다. 기존 데이터는 변경하지 않았습니다.');
    }
    dates.add(record.date);
    ids.add(record.id);
  }
  if (new Set(value.summary.map((item) => item.month)).size !== value.summary.length) {
    throw new BackupValidationError('백업에 중복 월 통계가 있습니다. 기존 데이터는 변경하지 않았습니다.');
  }
  return value as BackupFile;
}

export function restoreBackup(value: unknown) {
  const backup = validateBackup(value);
  return withStorageRollback(
    [RECORDS_STORAGE_KEY, SETTINGS_STORAGE_KEY, SUMMARIES_STORAGE_KEY],
    () => {
      const settings = saveSettings(backup.settings, backup.records);
      replaceRecords(backup.records);
      replaceSummaries(backup.summary);
      return settings;
    },
  );
}
