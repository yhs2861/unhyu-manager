import type {
  CarWork,
  DayNightWorkDetails,
  DayNightWorkSlot,
  ProductWork,
  WorkCalculationResult,
} from '../types/work';

const productDockPoints: Record<ProductWork, number> = {
  none: 0,
  day: 1,
  night: 1,
  dayNight: 2,
};

const carDockPoints: Record<Exclude<CarWork, 'product'>, number> = {
  none: 0,
  day: 1,
  overtime: 1.5,
};

function getDayNightSlotPoint(slot: DayNightWorkSlot) {
  return slot === 'unhyu' || slot === 'absence' ? 0 : 1;
}

export function calculate(
  product: ProductWork,
  car: CarWork,
  dayNightWork?: DayNightWorkDetails,
): WorkCalculationResult {
  const productPoint = productDockPoints[product];
  const usesDayNightDetails =
    product === 'dayNight' &&
    (car === 'product' || car === 'none') &&
    dayNightWork !== undefined;
  const carPoint = usesDayNightDetails
    ? getDayNightSlotPoint(dayNightWork.day) + getDayNightSlotPoint(dayNightWork.night)
    : car === 'product'
      ? productPoint
      : carDockPoints[car];

  return {
    productPoint,
    carPoint,
    difference: carPoint - productPoint,
  };
}

export { carDockPoints, productDockPoints };
