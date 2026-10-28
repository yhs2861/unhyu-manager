import type {
  CarWork,
  DayNightWorkDetails,
  ProductWork,
  VacationType,
  VacationUsages,
} from './work';

export interface DailyRecord {
  id: string;
  date: string;
  productWork: ProductWork;
  carWork: CarWork;
  productPoint: number;
  carPoint: number;
  difference: number;
  absence: boolean;
  absenceUnits?: number;
  vacationType: VacationType;
  vacationUsages?: VacationUsages;
  dayNightWork?: DayNightWorkDetails;
  memo: string;
  createdAt: string;
  updatedAt: string;
}
