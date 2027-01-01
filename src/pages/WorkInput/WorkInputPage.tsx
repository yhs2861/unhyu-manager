import { MarineGlyph } from '../../components/MarineIcons';
import HarborHeader from '../../components/HarborHeader';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { calculate } from '../../engine/WorkCalculator';
import {
  deleteRecord,
  getRecordByDate,
  getRecords,
  RECORDS_STORAGE_KEY,
  saveRecord,
  updateRecord,
} from '../../storage/LocalStorage';
import { getSettings, saveSettings, SETTINGS_STORAGE_KEY } from '../../storage/SettingsStorage';
import { withDataWrite, withStorageRollback } from '../../storage/dataWrite';
import type { DailyRecord } from '../../types/dailyRecord';
import type { AppSettings } from '../../types/settings';
import type {
  CarWork,
  DayNightVacationType,
  DayNightWorkDetails,
  ProductAttendanceTime,
  ProductWork,
  VacationType,
} from '../../types/work';
import {
  getCurrentAnnualVacationRemaining,
} from '../../utils/annualVacation';
import { getSpecialVacationRemaining } from '../../utils/specialVacation';
import { hasBirthdayVacationRecord, isBirthdayVacationMonth } from '../../utils/birthdayVacation';
import { addDays, formatDateWithWeekday, today } from '../../utils/date';
import { getTotalUnhyu } from '../../utils/unhyu';
import { getRecordAbsenceUnits } from '../../utils/absence';
import {
  compactVacationUsages,
  createEmptyVacationUsages,
  getPrimaryVacationType,
  getRecordVacationUsages,
  getVacationUsageTotal,
  normalizeVacationUsages,
  vacationUsageTypes,
  type VacationUsageType,
} from '../../utils/vacationUsage';
import { applyRecordToSettings } from '../../utils/recordSettings';

type Option<T> = {
  icon?: string;
  label: string;
  value: T;
};

const productOptions: Option<ProductWork>[] = [
  { icon: '—', label: '없음', value: 'none' },
  { icon: '☀️', label: '주간', value: 'day' },
  { icon: '🌙', label: '야간', value: 'night' },
  { icon: '⏱️', label: '주야', value: 'dayNight' },
];

const carOptions: Option<CarWork>[] = [
  { icon: '—', label: '없음', value: 'none' },
  { icon: '🚗', label: '주간', value: 'day' },
  { icon: '⏰', label: '연장', value: 'overtime' },
  { icon: '⚓', label: '제품', value: 'product' },
];

const vacationOptions: Option<Exclude<VacationType, 'none'>>[] = [
  { icon: '🌿', label: '운휴', value: 'unhyu' },
  { icon: '📘', label: '일휴', value: 'ilhyu' },
  { icon: '💜', label: '특휴', value: 'special' },
  { icon: '🎂', label: '생휴', value: 'birthday' },
  { icon: '🩺', label: '검진', value: 'checkup' },
];

const productAttendanceOptions: Option<ProductAttendanceTime>[] = [
  { label: '주간', value: 'day' },
  { label: '야간', value: 'night' },
  { label: '주야', value: 'dayNight' },
];

const vacationLabels: Record<DayNightVacationType, string> = {
  unhyu: '운휴',
  ilhyu: '일휴',
  special: '특휴',
  birthday: '생휴',
  checkup: '검진',
};

function createRecordId() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatDifference(difference: number) {
  const formattedValue = Number.isInteger(difference) ? `${difference}` : difference.toFixed(1);

  return difference > 0 ? `+${formattedValue}` : formattedValue;
}

function getResultClassName(difference: number) {
  if (difference > 0) {
    return 'work-result work-result-card result-positive';
  }

  if (difference < 0) {
    return 'work-result work-result-card result-negative';
  }

  return 'work-result work-result-card result-neutral';
}

function showTemporaryMessage(message: string, setMessage: (message: string) => void) {
  setMessage(message);
  window.setTimeout(() => setMessage(''), 2200);
}

function formatVacationUsage(value: number) {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

function trimVacationUsagesToRequired(
  usages: ReturnType<typeof createEmptyVacationUsages>,
  requiredVacation: number,
) {
  const trimmedUsages = createEmptyVacationUsages();
  let remainingVacation = requiredVacation;

  vacationUsageTypes.forEach((type) => {
    const nextValue = Math.min(usages[type], remainingVacation);
    trimmedUsages[type] = nextValue;
    remainingVacation -= nextValue;
  });

  return trimmedUsages;
}

function getDefaultVacationUsages(productWork: ProductWork, carWork: CarWork) {
  const defaultUsages = createEmptyVacationUsages();

  if (productWork === 'dayNight' && carWork === 'day') {
    defaultUsages.unhyu = 1;
  }

  return defaultUsages;
}

function getProductAttendanceTime(details?: DayNightWorkDetails) {
  if (!details) return undefined;
  if (details.day === 'product' && details.night === 'product') return 'dayNight';
  if (details.day === 'product') return 'day';
  if (details.night === 'product') return 'night';
  return undefined;
}

function getVacationOrder(details?: DayNightWorkDetails): DayNightVacationType[] {
  if (
    !details ||
    details.day === 'product' ||
    details.night === 'product' ||
    details.day === 'absence' ||
    details.night === 'absence'
  ) {
    return [];
  }
  return [details.day, details.night];
}

function getSelectedVacationTypes(
  usages: ReturnType<typeof createEmptyVacationUsages>,
) {
  return vacationUsageTypes.filter((type) => usages[type] > 0);
}

function createDayNightWorkDetails(
  productWork: ProductWork,
  carWork: CarWork,
  attendanceTime: ProductAttendanceTime | undefined,
  vacationUsages: ReturnType<typeof createEmptyVacationUsages>,
  vacationOrder: DayNightVacationType[],
  usesDayNightDetails: boolean,
  absenceUnits: number,
): DayNightWorkDetails | undefined {
  if (productWork !== 'dayNight' || !usesDayNightDetails) return undefined;

  if (carWork === 'product') {
    if (attendanceTime === 'dayNight') return { day: 'product', night: 'product' };

    const selectedTypes = getSelectedVacationTypes(vacationUsages);
    if (attendanceTime && selectedTypes.length === 0 && absenceUnits === 1) {
      return attendanceTime === 'day'
        ? { day: 'product', night: 'absence' }
        : { day: 'absence', night: 'product' };
    }

    if (!attendanceTime || selectedTypes.length !== 1 || vacationUsages[selectedTypes[0]] !== 1) {
      return undefined;
    }

    return attendanceTime === 'day'
      ? { day: 'product', night: selectedTypes[0] }
      : { day: selectedTypes[0], night: 'product' };
  }

  if (carWork !== 'none' || getVacationUsageTotal(vacationUsages) !== 2) return undefined;

  const selectedTypes = getSelectedVacationTypes(vacationUsages);
  if (selectedTypes.length === 1 && vacationUsages[selectedTypes[0]] === 2) {
    return { day: selectedTypes[0], night: selectedTypes[0] };
  }

  if (
    selectedTypes.length === 2 &&
    vacationOrder.length === 2 &&
    selectedTypes.includes(vacationOrder[0]) &&
    selectedTypes.includes(vacationOrder[1])
  ) {
    return { day: vacationOrder[0], night: vacationOrder[1] };
  }

  return undefined;
}

function getVacationTypeCapacity(
  type: VacationUsageType,
  requiredVacation: number,
  availableSpecialVacation: number,
) {
  if (type === 'special') {
    return Math.min(requiredVacation, availableSpecialVacation);
  }

  if (type === 'birthday' || type === 'checkup') {
    return Math.min(requiredVacation, 1);
  }

  return requiredVacation;
}

function getNextVacationUsages(
  previousUsages: ReturnType<typeof createEmptyVacationUsages>,
  selectedType: VacationUsageType,
  requiredVacation: number,
  availableSpecialVacation: number,
) {
  const nextUsages = normalizeVacationUsages(previousUsages);

  if (nextUsages[selectedType] > 0) {
    nextUsages[selectedType] = 0;
    return nextUsages;
  }

  if (requiredVacation <= 1) {
    const replacementUsages = createEmptyVacationUsages();
    replacementUsages[selectedType] = requiredVacation;
    return replacementUsages;
  }

  const currentTotal = getVacationUsageTotal(nextUsages);
  const selectedCapacity = getVacationTypeCapacity(
    selectedType,
    requiredVacation,
    availableSpecialVacation,
  );

  if (selectedCapacity <= 0) {
    return nextUsages;
  }

  if (currentTotal === 0) {
    nextUsages[selectedType] = selectedCapacity;
    return nextUsages;
  }

  if (currentTotal < requiredVacation) {
    nextUsages[selectedType] = Math.min(selectedCapacity, requiredVacation - currentTotal);
    return nextUsages;
  }

  const activeTypes = vacationUsageTypes.filter((type) => nextUsages[type] > 0);

  if (activeTypes.length === 1) {
    nextUsages[activeTypes[0]] = requiredVacation - 1;
    nextUsages[selectedType] = 1;
    return nextUsages;
  }

  const replacementUsages = createEmptyVacationUsages();
  replacementUsages[activeTypes[0]] = 1;
  replacementUsages[selectedType] = 1;
  return replacementUsages;
}

function validateVacationBalance(
  settings: AppSettings,
  record: DailyRecord,
  records: DailyRecord[],
) {
  if (record.difference >= 0 && getVacationUsageTotal(record.vacationUsages ?? {}) === 0) {
    return '';
  }

  const usages = getRecordVacationUsages(record);

  if (usages.unhyu > 0 && getTotalUnhyu(settings) < usages.unhyu) {
    return '운휴가 부족합니다.';
  }

  if (usages.special > 0 && getSpecialVacationRemaining(settings, record.date) < usages.special) {
    return '특휴가 없습니다.';
  }

  if (usages.checkup > 0 && (usages.checkup !== 1 || (settings.checkupVacation ?? 0) < 1)) {
    return '사용 가능한 검진 휴가가 없습니다.';
  }

  if (usages.ilhyu > 0) {
    if (getCurrentAnnualVacationRemaining(settings, record.date) < usages.ilhyu) {
      return '일휴가 없습니다.';
    }
  }

  if (usages.birthday > 0) {
    if (usages.birthday > 1) {
      return '생휴는 한 달에 1개만 사용할 수 있습니다.';
    }

    if (!isBirthdayVacationMonth(settings, record.date)) {
      return '생휴는 생일이 있는 달에만 사용할 수 있습니다.';
    }

    if (hasBirthdayVacationRecord(records, record.date, record.id)) {
      return '이번 달 생휴를 이미 사용했습니다.';
    }
  }

  return '';
}

function WorkInputPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const date = searchParams.get('date') || today();
  const [existingRecord, setExistingRecord] = useState<DailyRecord | undefined>(() =>
    getRecordByDate(date),
  );
  const [productWork, setProductWork] = useState<ProductWork>(
    () => existingRecord?.productWork ?? 'none',
  );
  const [carWork, setCarWork] = useState<CarWork>(() => existingRecord?.carWork ?? 'none');
  const [absenceUnits, setAbsenceUnits] = useState(() =>
    existingRecord ? getRecordAbsenceUnits(existingRecord) : 0,
  );
  const [vacationUsages, setVacationUsages] = useState(() =>
    existingRecord ? getRecordVacationUsages(existingRecord) : createEmptyVacationUsages(),
  );
  const [productAttendanceTime, setProductAttendanceTime] = useState<
    ProductAttendanceTime | undefined
  >(() => getProductAttendanceTime(existingRecord?.dayNightWork));
  const [vacationOrder, setVacationOrder] = useState<DayNightVacationType[]>(() =>
    getVacationOrder(existingRecord?.dayNightWork),
  );
  const [usesDayNightDetails, setUsesDayNightDetails] = useState(
    () => existingRecord?.dayNightWork !== undefined,
  );
  const [memo, setMemo] = useState(() => existingRecord?.memo ?? '');
  const [snackbarMessage, setSnackbarMessage] = useState('');
  const [swipeDirty, setSwipeDirty] = useState(false);

  useEffect(() => {
    const record = getRecordByDate(date);
    setSwipeDirty(false);
    setExistingRecord(record);
    setProductWork(record?.productWork ?? 'none');
    setCarWork(record?.carWork ?? 'none');
    setAbsenceUnits(record ? getRecordAbsenceUnits(record) : 0);
    setVacationUsages(
      record ? getRecordVacationUsages(record) : createEmptyVacationUsages(),
    );
    setProductAttendanceTime(getProductAttendanceTime(record?.dayNightWork));
    setVacationOrder(getVacationOrder(record?.dayNightWork));
    setUsesDayNightDetails(record?.dayNightWork !== undefined);
    setMemo(record?.memo ?? '');
  }, [date]);

  const settings = getSettings();
  const dayNightWork = useMemo(
    () =>
      createDayNightWorkDetails(
        productWork,
        carWork,
        productAttendanceTime,
        vacationUsages,
        vacationOrder,
        usesDayNightDetails,
        absenceUnits,
      ),
    [
      absenceUnits,
      carWork,
      productAttendanceTime,
      productWork,
      usesDayNightDetails,
      vacationOrder,
      vacationUsages,
    ],
  );
  const calculation = useMemo(
    () => calculate(productWork, carWork, dayNightWork),
    [carWork, dayNightWork, productWork],
  );
  const isSingleProductWork = productWork === 'day' || productWork === 'night';
  const isDayNightProductWork = productWork === 'dayNight';
  const canMarkSingleAbsence = isSingleProductWork;
  const canMarkDayNightAbsence =
    isDayNightProductWork && carWork !== 'overtime' &&
    (carWork === 'none' || carWork === 'day' || carWork === 'product');
  const canMarkAbsence = canMarkSingleAbsence || canMarkDayNightAbsence;
  const isAbsenceRecord = absenceUnits > 0 && canMarkAbsence;
  const isSingleAbsenceRecord = absenceUnits > 0 && canMarkSingleAbsence;
  const recordCalculation = isSingleAbsenceRecord
    ? { ...calculation, difference: 0 }
    : calculation;
  const isAutomaticUnhyuDeduction =
    productWork === 'dayNight' && carWork === 'overtime' && recordCalculation.difference < 0;
  const isDetailedProductWork =
    productWork === 'dayNight' && carWork === 'product' && usesDayNightDetails;
  const isExistingLegacyProductRecord =
    existingRecord?.productWork === 'dayNight' &&
    existingRecord.carWork === 'product' &&
    existingRecord.dayNightWork === undefined &&
    productWork === 'dayNight' &&
    carWork === 'product';
  const isPartialProductAttendance =
    isDetailedProductWork &&
    (productAttendanceTime === 'day' || productAttendanceTime === 'night');
  const isDetailedVacationDay =
    productWork === 'dayNight' && carWork === 'none' && usesDayNightDetails;
  const needsVacation =
    isPartialProductAttendance ||
    isDetailedVacationDay ||
    (recordCalculation.difference < 0 && !isAutomaticUnhyuDeduction);
  const requiredVacation = isPartialProductAttendance
    ? 1
    : isDetailedVacationDay
      ? 2
      : needsVacation
        ? Math.abs(recordCalculation.difference)
        : 0;
  const selectedVacationTotal = getVacationUsageTotal(vacationUsages);
  const selectedTreatmentTotal = selectedVacationTotal + absenceUnits;
  const availableSpecialVacation =
    getSpecialVacationRemaining(settings, date) +
    (existingRecord ? getRecordVacationUsages(existingRecord).special : 0);
  const currentAnnualVacation = getCurrentAnnualVacationRemaining(settings, date);
  const totalUnhyu = getTotalUnhyu(settings);
  const selectedVacationTypes = getSelectedVacationTypes(vacationUsages);
  const vacationTitle =
    isDetailedProductWork && productAttendanceTime === 'day'
      ? '야간 휴가처리'
      : isDetailedProductWork && productAttendanceTime === 'night'
        ? '주간 휴가처리'
        : '휴가처리';
  const navigateToDate = (nextDate: string) => {
    navigate(`/input?date=${nextDate}`);
  };

  useEffect(() => {
    if (!needsVacation) {
      setVacationUsages(createEmptyVacationUsages());
      return;
    }

    setVacationUsages((previousUsages) =>
      trimVacationUsagesToRequired(
        normalizeVacationUsages(previousUsages),
        Math.max(requiredVacation - absenceUnits, 0),
      ),
    );
  }, [needsVacation, requiredVacation, absenceUnits]);

  useEffect(() => {
    if (!canMarkAbsence) {
      setAbsenceUnits(0);
    }
  }, [canMarkAbsence]);

  useEffect(() => {
    if (productWork === 'none' && carWork === 'product') {
      setCarWork('none');
    }
  }, [carWork, productWork]);

  const handleProductWorkSelect = (nextProductWork: ProductWork) => {
    if (nextProductWork === productWork) {
      return;
    }

    setSwipeDirty(true);
    const isNextSingleProductWork = nextProductWork === 'day' || nextProductWork === 'night';
    const nextAbsenceUnits =
      nextProductWork === 'none'
        ? 0
        : isNextSingleProductWork
          ? Math.min(absenceUnits, 1)
          : absenceUnits;
    const nextCarWork =
      (nextProductWork === 'none' && carWork === 'product') ||
      (isNextSingleProductWork && nextAbsenceUnits > 0)
        ? 'none'
        : carWork;
    setProductWork(nextProductWork);
    setCarWork(nextCarWork);
    setAbsenceUnits(nextAbsenceUnits);
    setProductAttendanceTime(undefined);
    setVacationOrder([]);
    setUsesDayNightDetails(false);
    setVacationUsages(
      isNextSingleProductWork && nextAbsenceUnits > 0
        ? createEmptyVacationUsages()
        : getDefaultVacationUsages(nextProductWork, nextCarWork),
    );
  };

  const handleCarWorkSelect = (nextCarWork: CarWork) => {
    if (isSingleAbsenceRecord) {
      return;
    }

    if (nextCarWork === carWork) {
      return;
    }

    setSwipeDirty(true);
    setCarWork(nextCarWork);
    setAbsenceUnits(0);
    setProductAttendanceTime(undefined);
    setVacationOrder([]);
    setUsesDayNightDetails(false);
    setVacationUsages(
      productWork === 'dayNight' && nextCarWork === 'product'
        ? createEmptyVacationUsages()
        : getDefaultVacationUsages(productWork, nextCarWork),
    );
  };

  const handleProductAttendanceSelect = (nextAttendanceTime: ProductAttendanceTime) => {
    if (nextAttendanceTime === productAttendanceTime) return;

    setSwipeDirty(true);
    setProductAttendanceTime(nextAttendanceTime);
    setUsesDayNightDetails(true);
    setVacationOrder([]);
    setVacationUsages(createEmptyVacationUsages());
    setAbsenceUnits(0);
  };

  const handleVacationSelect = (type: VacationUsageType) => {
    setSwipeDirty(true);
    const nextUsages = getNextVacationUsages(
      vacationUsages,
      type,
      absenceUnits > 0 ? Math.max(requiredVacation - absenceUnits, 1) : requiredVacation,
      availableSpecialVacation,
    );
    const nextTotal = getVacationUsageTotal(nextUsages);
    setVacationUsages(nextUsages);
    if (productWork === 'dayNight' && (carWork === 'none' || carWork === 'product')) {
      setUsesDayNightDetails(true);
    }
    if (productWork === 'dayNight' && carWork === 'none') {
      const selectedTypes = getSelectedVacationTypes(nextUsages);
      setVacationOrder((currentOrder) => {
        if (
          selectedTypes.length === 2 &&
          currentOrder.length === 2 &&
          selectedTypes.includes(currentOrder[0]) &&
          selectedTypes.includes(currentOrder[1])
        ) {
          return currentOrder;
        }
        return selectedTypes;
      });
    }
    if (absenceUnits > 0 && nextTotal + absenceUnits > requiredVacation) {
      setAbsenceUnits(Math.max(requiredVacation - nextTotal, 0));
    }
  };

  const handleAbsenceSelect = () => {
    if (!canMarkAbsence) return;
    setSwipeDirty(true);
    if (canMarkSingleAbsence) {
      if (absenceUnits > 0) {
        setAbsenceUnits(0);
        return;
      }

      setAbsenceUnits(1);
      setCarWork('none');
      setVacationUsages(createEmptyVacationUsages());
      return;
    }
    if (carWork === 'product') {
      if (absenceUnits === 0 && isPartialProductAttendance) {
        setVacationUsages(createEmptyVacationUsages());
      }
      setAbsenceUnits((units) => (units > 0 ? 0 : 1));
      return;
    }
    if (absenceUnits > 0) {
      setAbsenceUnits(0);
      return;
    }
    const nextUnits = Math.max(requiredVacation - selectedVacationTotal, 0);
    setAbsenceUnits(nextUnits || 1);
    if (selectedVacationTotal >= requiredVacation && requiredVacation > 0) {
      setVacationUsages((usages) => trimVacationUsagesToRequired(usages, requiredVacation - 1));
    }
  };

  const handleSave = async () => {
    if (
      productWork === 'dayNight' &&
      carWork === 'product' &&
      !productAttendanceTime &&
      !isExistingLegacyProductRecord
    ) {
      showTemporaryMessage('제품 출근시간을 선택하세요.', setSnackbarMessage);
      return;
    }

    if (needsVacation && selectedTreatmentTotal !== requiredVacation) {
      showTemporaryMessage(
        `휴가 또는 결근 ${formatVacationUsage(requiredVacation)}일을 선택하세요.`,
        setSnackbarMessage,
      );
      return;
    }

    const now = new Date().toISOString();
    const selectedVacationUsages = needsVacation
      ? compactVacationUsages(vacationUsages)
      : isAutomaticUnhyuDeduction
        ? compactVacationUsages({ unhyu: Math.abs(recordCalculation.difference) })
        : undefined;
    const record: DailyRecord = {
      id: existingRecord?.id ?? createRecordId(),
      date,
      productWork,
      carWork,
      productPoint: recordCalculation.productPoint,
      carPoint: recordCalculation.carPoint,
      difference: recordCalculation.difference,
      absence: isAbsenceRecord,
      absenceUnits: isAbsenceRecord ? absenceUnits : 0,
      vacationType: selectedVacationUsages
        ? getPrimaryVacationType(selectedVacationUsages)
        : 'none',
      vacationUsages: selectedVacationUsages,
      dayNightWork,
      memo,
      createdAt: existingRecord?.createdAt ?? now,
      updatedAt: now,
    };

    try {
      const message = await withDataWrite(() => {
        const records = getRecords();
        const currentRecord = records.find((item) => item.date === date);
        if (existingRecord
          ? JSON.stringify(currentRecord) !== JSON.stringify(existingRecord)
          : currentRecord !== undefined) {
          return '다른 화면에서 이 날짜의 기록이 변경됐습니다. 화면을 다시 열고 확인해 주세요.';
        }
        const currentSettings = getSettings();
        const revertedSettings = currentRecord
          ? applyRecordToSettings(currentSettings, currentRecord, -1)
          : currentSettings;
        const validationMessage = validateVacationBalance(revertedSettings, record, records);
        if (validationMessage) return validationMessage;
        const nextSettings = applyRecordToSettings(revertedSettings, record, 1);
        withStorageRollback([RECORDS_STORAGE_KEY, SETTINGS_STORAGE_KEY], () => {
          if (currentRecord) updateRecord(record);
          else saveRecord(record);
          saveSettings(nextSettings);
        });
        return '';
      });
      if (message) {
        showTemporaryMessage(message, setSnackbarMessage);
        return;
      }
      setExistingRecord(getRecordByDate(date));
    } catch {
      showTemporaryMessage('저장하지 못했습니다. 저장 공간과 기존 기록을 확인해 주세요.', setSnackbarMessage);
      return;
    }

    setSwipeDirty(false);
    setSnackbarMessage('저장되었습니다.');
    window.setTimeout(() => {
      setSnackbarMessage('');
      navigate('/');
    }, 700);
  };

  const handleDelete = async () => {
    if (!existingRecord) return;
    if (!window.confirm('이 날짜의 기록을 삭제하시겠습니까?')) return;

    try {
      const removed = await withDataWrite(() => {
        const currentRecord = getRecordByDate(date);
        if (JSON.stringify(currentRecord) !== JSON.stringify(existingRecord)) {
          return false;
        }
        const nextSettings = applyRecordToSettings(getSettings(), existingRecord, -1);
        withStorageRollback([RECORDS_STORAGE_KEY, SETTINGS_STORAGE_KEY], () => {
          deleteRecord(existingRecord.id);
          saveSettings(nextSettings);
        });
        return true;
      });
      if (!removed) {
        showTemporaryMessage('다른 화면에서 이 날짜의 기록이 변경됐습니다. 화면을 다시 열고 확인해 주세요.', setSnackbarMessage);
        return;
      }
      navigate('/');
    } catch {
      showTemporaryMessage('삭제하지 못했습니다. 저장 공간과 기존 기록을 확인해 주세요.', setSnackbarMessage);
    }
  };

  return (
    <main className="app-shell work-input-page work-input-v2-page" data-swipe-dirty={swipeDirty}>
      <HarborHeader title="근태 입력" subtitle="근무와 휴가 처리" />

      <section className="date-navigator-card" aria-label="입력 날짜 선택">
        <button type="button" aria-label="이전날" onClick={() => navigateToDate(addDays(date, -1))}>
          ‹
        </button>
        <label className="date-navigator-picker">
          <span>선택 날짜</span>
          <strong>{formatDateWithWeekday(date)}</strong>
          <input
            aria-label="날짜 직접 선택"
            type="date"
            value={date}
            onChange={(event) => {
              if (event.target.value) {
                navigateToDate(event.target.value);
              }
            }}
          />
        </label>
        <button type="button" aria-label="다음날" onClick={() => navigateToDate(addDays(date, 1))}>
          ›
        </button>
      </section>

      <section className="vacation-balance-strip" aria-label="잔여 휴가">
        <span>운휴 {totalUnhyu}</span>
        <span>일휴 {currentAnnualVacation}</span>
        <span>특휴 {getSpecialVacationRemaining(settings, date)}</span>
        <span className="checkup-balance">검진 {settings.checkupVacation ?? 0}</span>
      </section>

      <section className="work-section work-choice-section" aria-labelledby="product-work-title">
        <div className="work-section-heading">
          <span className="section-icon-badge product" aria-hidden="true"><MarineGlyph symbol="⚓"/></span>
          <div>
            <h2 id="product-work-title">제품부두</h2>
            <span>근무 형태 선택</span>
          </div>
        </div>
        <div className="work-option-grid product-grid work-card-grid">
          {productOptions.map((option) => (
            <button
              aria-pressed={productWork === option.value}
              className={
                `work-option work-card-option choice-product-${option.value}${productWork === option.value ? ' selected' : ''}`
              }
              key={option.value}
              type="button"
              onClick={() => handleProductWorkSelect(option.value)}
            >
              <em aria-hidden="true"><MarineGlyph symbol={option.icon}/></em>
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="work-section work-choice-section" aria-labelledby="car-work-title">
        <div className="work-section-heading">
          <span className="section-icon-badge car" aria-hidden="true"><MarineGlyph symbol="🚗"/></span>
          <div>
            <h2 id="car-work-title">자동차부두</h2>
            <span>{isSingleAbsenceRecord ? '결근 처리 중' : '근무 형태 선택'}</span>
          </div>
        </div>
        <div className="work-option-grid work-card-grid">
          {carOptions.map((option) => (
            <button
              aria-pressed={carWork === option.value}
              aria-expanded={option.value === 'product' && productWork === 'dayNight' ? carWork === 'product' : undefined}
              aria-controls={option.value === 'product' && productWork === 'dayNight' && carWork === 'product' ? 'product-attendance-options' : undefined}
              className={
                `work-option work-card-option choice-car-${option.value}${carWork === option.value ? ' selected' : ''}`
              }
              disabled={
                isSingleAbsenceRecord ||
                (option.value === 'product' && productWork === 'none')
              }
              key={option.value}
              type="button"
              onClick={() => handleCarWorkSelect(option.value)}
            >
              <em aria-hidden="true"><MarineGlyph symbol={option.icon}/></em>
              <span>{option.label}</span>
            </button>
          ))}
        </div>
        {productWork === 'dayNight' && carWork === 'product' ? (
          <div id="product-attendance-options" className="product-attendance-dropdown">
            <div className="product-attendance-dropdown-inner">
              <p id="product-attendance-title">실제 제품 출근시간</p>
              <div className="work-option-grid three-option-grid" role="group" aria-labelledby="product-attendance-title">
                {productAttendanceOptions.map((option) => (
                  <button
                    aria-pressed={productAttendanceTime === option.value}
                    className={`work-option work-card-option attendance-time-option choice-product-${option.value}${productAttendanceTime === option.value ? ' selected' : ''}`}
                    key={option.value}
                    type="button"
                    onClick={() => handleProductAttendanceSelect(option.value)}
                  >
                    <span>{option.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {needsVacation ? (
        <section className="work-section work-choice-section" aria-labelledby="vacation-title">
          <div className="work-section-heading vacation-heading">
            <span className="section-icon-badge vacation" aria-hidden="true"><MarineGlyph symbol="🌿"/></span>
            <div>
              <h2 id="vacation-title">{vacationTitle}</h2>
              <span>
                총 {formatVacationUsage(requiredVacation)}일 중{' '}
                {formatVacationUsage(selectedVacationTotal)}일 선택
              </span>
            </div>
            <span
              className={`vacation-heading-status${selectedTreatmentTotal === requiredVacation ? ' is-complete' : ''}`}
              role="status"
            >
              {selectedTreatmentTotal === requiredVacation
                ? '선택 완료'
                : `필요 ${formatVacationUsage(Math.max(requiredVacation - selectedTreatmentTotal, 0))}일 남음`}
            </span>
          </div>
          <div className="work-option-grid work-card-grid vacation-option-grid">
            {vacationOptions.map((option) => (
              <button
                aria-pressed={vacationUsages[option.value] > 0}
                className={
                  vacationUsages[option.value] > 0
                    ? `work-option work-card-option vacation-${option.value} selected`
                    : `work-option work-card-option vacation-${option.value}`
                }
                key={option.value}
                type="button"
                onClick={() => handleVacationSelect(option.value)}
              >
                <em aria-hidden="true"><MarineGlyph symbol={option.icon}/></em>
                <span>
                  {option.label}
                  {vacationUsages[option.value] > 0
                    ? ` ${formatVacationUsage(vacationUsages[option.value])}`
                    : ''}
                </span>
              </button>
            ))}
          </div>
          {isDetailedVacationDay && selectedVacationTypes.length === 2 ? (
            <div className="vacation-order-picker" aria-label="주간 야간 휴가 순서">
              <span>적용 순서</span>
              <div>
                {[selectedVacationTypes, [...selectedVacationTypes].reverse()].map(
                  (order) => {
                    const isSelected =
                      vacationOrder[0] === order[0] && vacationOrder[1] === order[1];
                    return (
                      <button
                        aria-pressed={isSelected}
                        className={isSelected ? 'selected' : ''}
                        key={`${order[0]}-${order[1]}`}
                        type="button"
                        onClick={() => { setSwipeDirty(true); setVacationOrder(order); }}
                      >
                        주간 {vacationLabels[order[0]]} · 야간 {vacationLabels[order[1]]}
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className={getResultClassName(recordCalculation.difference)} aria-live="polite">
        <div className="work-result-summary">
          <div>
            <span className="section-icon-badge result" aria-hidden="true"><MarineGlyph symbol="🧮"/></span>
            <p>계산 결과</p>
          </div>
          <strong>
            {formatDifference(
              vacationUsages.unhyu > 0
                ? -vacationUsages.unhyu
                : isAutomaticUnhyuDeduction
                  ? recordCalculation.difference
                  : recordCalculation.difference > 0
                    ? recordCalculation.difference
                    : 0,
            )}
          </strong>
        </div>
        <dl className="work-result-grid">
          <div>
            <dt>제품 점수</dt>
            <dd>{recordCalculation.productPoint}</dd>
          </div>
          <div>
            <dt>자동차 점수</dt>
            <dd>{recordCalculation.carPoint}</dd>
          </div>
          <div>
            <dt>운휴 차이</dt>
            <dd>{formatDifference(vacationUsages.unhyu > 0 ? -vacationUsages.unhyu : isAutomaticUnhyuDeduction ? recordCalculation.difference : 0)}</dd>
          </div>
        </dl>
        {(selectedVacationTotal > 0 || absenceUnits > 0) ? (
          <div className="work-applied-summary">
            <span>적용 결과</span>
            <p>
              {vacationUsages.unhyu > 0
                ? `운휴 -${formatVacationUsage(vacationUsages.unhyu)} `
                : ''}
              {vacationUsages.ilhyu > 0
                ? `일휴 -${formatVacationUsage(vacationUsages.ilhyu)} `
                : ''}
              {vacationUsages.special > 0
                ? `특휴 -${formatVacationUsage(vacationUsages.special)} `
                : ''}
              {vacationUsages.birthday > 0
                ? `생휴 -${formatVacationUsage(vacationUsages.birthday)}`
                : ''}
              {vacationUsages.checkup > 0
                ? `검진 -${formatVacationUsage(vacationUsages.checkup)} `
                : ''}
              {absenceUnits > 0 ? ` 결근 ${formatVacationUsage(absenceUnits)}회` : ''}
            </p>
          </div>
        ) : null}
      </section>

      <section className="work-section" aria-labelledby="memo-title">
        <div className="work-section-heading">
          <span className="section-icon-badge memo" aria-hidden="true"><MarineGlyph symbol="📝"/></span>
          <label htmlFor="work-memo" id="memo-title">
            메모
          </label>
        </div>
        <textarea
          id="work-memo"
          placeholder="메모를 입력하세요."
          rows={5}
          value={memo}
          onChange={(event) => { setSwipeDirty(true); setMemo(event.target.value); }}
        />
      </section>

      {canMarkAbsence ? (
        <section className="work-section absence-section absence-card" aria-labelledby="absence-title">
          <div>
            <span className="section-icon-badge absence" aria-hidden="true"><MarineGlyph symbol="⚠️"/></span>
            <h2 id="absence-title">결근 처리</h2>
            <p>
              {canMarkSingleAbsence
                ? '결근은 자동차 근무와 휴가를 적용하지 않고 1회로 처리합니다.'
                : '결근은 휴가 잔액을 차감하지 않으며 필요한 처리량과 조합할 수 있습니다.'}
            </p>
          </div>
          <button
            aria-pressed={isAbsenceRecord}
            className={
              isAbsenceRecord
                ? 'work-option work-card-option selected'
                : 'work-option work-card-option'
            }
            type="button"
            onClick={handleAbsenceSelect}
          >
            {absenceUnits > 0 ? `결근 ${formatVacationUsage(absenceUnits)}` : '결근 처리'}
          </button>
        </section>
      ) : null}

      <div className={existingRecord ? 'work-record-actions editing' : 'work-record-actions'}>
        {existingRecord ? (
          <button className="work-delete-button" type="button" onClick={handleDelete}>
            기록 삭제
          </button>
        ) : null}
        <button className="work-save-button" type="button" onClick={handleSave}>
          저장
        </button>
      </div>

      {snackbarMessage ? (
        <div className="snackbar" role="status">
          {snackbarMessage}
        </div>
      ) : null}
    </main>
  );
}

export default WorkInputPage;
