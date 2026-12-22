export type AnnualVacationBalances = { firstHalfAnnual: number; secondHalfAnnual: number };

export interface AppSettings extends AnnualVacationBalances {
  isSetupCompleted: boolean;
  carryOverUnhyu: number;
  currentUnhyu: number;
  annualVacationByYear?: Record<string, AnnualVacationBalances>;
  specialVacation: number;
  birthdayCalendarType: 'solar' | 'lunar';
  birthdayMonth: number;
  birthdayDay: number;
  birthdayLeapMonth: boolean;
}
