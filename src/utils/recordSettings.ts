import type { DailyRecord } from '../types/dailyRecord';
import type { AppSettings } from '../types/settings';
import { getAnnualVacationBalances, getCurrentAnnualVacationTarget, setAnnualVacationBalances } from './annualVacation';
import { getActualUnhyuChange, getRecordVacationUsages } from './vacationUsage';

export function applyRecordToSettings(
  settings: AppSettings,
  record: DailyRecord,
  direction: 1 | -1,
) {
  let nextSettings = { ...settings };
  const actualUnhyuChange = getActualUnhyuChange(record);
  const usages = getRecordVacationUsages(record);

  if (actualUnhyuChange > 0) {
    nextSettings.currentUnhyu += actualUnhyuChange * direction;
  }

  if (usages.unhyu > 0) {
    nextSettings.currentUnhyu -= usages.unhyu * direction;
  }

  if (usages.ilhyu > 0) {
    const target = getCurrentAnnualVacationTarget(record.date);
    const balances = getAnnualVacationBalances(nextSettings, record.date);
    nextSettings = setAnnualVacationBalances(nextSettings, {
      ...balances,
      [target]: balances[target] - usages.ilhyu * direction,
    }, record.date);
  }

  if (usages.special > 0) {
    nextSettings.specialVacation -= usages.special * direction;
  }

  return nextSettings;
}
