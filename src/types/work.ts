export type ProductWork = 'none' | 'day' | 'night' | 'dayNight';

export type CarWork = 'none' | 'product' | 'day' | 'overtime';

export type VacationType = 'none' | 'unhyu' | 'ilhyu' | 'special' | 'birthday' | 'checkup';

export type VacationUsages = Partial<Record<Exclude<VacationType, 'none'>, number>>;

export type DayNightVacationType = Exclude<VacationType, 'none'>;

export type DayNightWorkSlot = 'product' | 'absence' | DayNightVacationType;

export type DayNightWorkDetails = {
  day: DayNightWorkSlot;
  night: DayNightWorkSlot;
};

export type ProductAttendanceTime = 'day' | 'night' | 'dayNight';

export type WorkCalculationResult = {
  productPoint: number;
  carPoint: number;
  difference: number;
};
