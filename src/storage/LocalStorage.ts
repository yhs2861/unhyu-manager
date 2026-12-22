import { signalBackupDataChange } from '../cloudBackup/changeSignal';
import type { DailyRecord } from '../types/dailyRecord';
import { compactVacationUsages } from '../utils/vacationUsage';
import { normalizeAbsenceUnits } from '../utils/absence';
import type { DayNightWorkDetails, DayNightWorkSlot } from '../types/work';

export const RECORDS_STORAGE_KEY = 'unhyu-manager-records';

const dayNightWorkSlots: DayNightWorkSlot[] = [
  'product',
  'absence',
  'unhyu',
  'ilhyu',
  'special',
  'birthday',
];

function normalizeDayNightWork(value: unknown): DayNightWorkDetails | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  const details = value as Partial<DayNightWorkDetails>;
  if (!details.day || !details.night) {
    return undefined;
  }

  if (!dayNightWorkSlots.includes(details.day) || !dayNightWorkSlots.includes(details.night)) {
    return undefined;
  }

  return { day: details.day, night: details.night };
}

function readRecords(): DailyRecord[] {
  let storedValue: string | null;

  try {
    storedValue = localStorage.getItem(RECORDS_STORAGE_KEY);
  } catch (error) {
    console.error('[Storage] Unable to read records:', error);
    return [];
  }

  if (!storedValue) {
    return [];
  }

  try {
    const parsedValue = JSON.parse(storedValue);

    if (!Array.isArray(parsedValue)) {
      return [];
    }

    return parsedValue.map((record) => ({
      ...record,
      absence: record.absence === true,
      absenceUnits: normalizeAbsenceUnits(record.absenceUnits),
      vacationUsages: compactVacationUsages(record.vacationUsages),
      dayNightWork: normalizeDayNightWork(record.dayNightWork),
    }));
  } catch {
    return [];
  }
}

function writeRecords(records: DailyRecord[]) {
  localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(records));
  signalBackupDataChange();
}

function normalizeRecords(records: DailyRecord[]) {
  return records.map((record) => ({
    ...record,
    absence: record.absence === true,
    absenceUnits: normalizeAbsenceUnits(record.absenceUnits),
    vacationUsages: compactVacationUsages(record.vacationUsages),
    dayNightWork: normalizeDayNightWork(record.dayNightWork),
  }));
}

export function saveRecord(record: DailyRecord) {
  const records = readRecords();
  if (records.some((item) => item.date === record.date || item.id === record.id)) {
    throw new Error('A record for this date already exists.');
  }
  writeRecords([...records, record]);
  return record;
}

export function getRecords() {
  return readRecords();
}

export function getRecordByDate(date: string) {
  return readRecords().find((record) => record.date === date);
}

export function updateRecord(record: DailyRecord) {
  const records = readRecords();
  const nextRecords = records.map((currentRecord) =>
    currentRecord.id === record.id ? record : currentRecord,
  );

  writeRecords(nextRecords);
  return record;
}

export function deleteRecord(id: string) {
  const records = readRecords();
  writeRecords(records.filter((record) => record.id !== id));
}

export function replaceRecords(records: DailyRecord[]) {
  const nextRecords = normalizeRecords(records);
  writeRecords(nextRecords);
  return nextRecords;
}
