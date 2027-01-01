import assert from 'node:assert/strict';
import { build } from 'esbuild';

const testSource = String.raw`
  import assert from 'node:assert/strict';
  import { calculate } from './src/engine/WorkCalculator.ts';
  import { getActualUnhyuChange, getRecordVacationUsages } from './src/utils/vacationUsage.ts';
  import { applyRecordToSettings } from './src/utils/recordSettings.ts';

  const baseSettings = {
    isSetupCompleted: true,
    carryOverUnhyu: 0,
    currentUnhyu: 10,
    firstHalfAnnual: 10,
    secondHalfAnnual: 10,
    specialVacation: 10,
    checkupVacation: 1,
    birthdayCalendarType: 'solar',
    birthdayMonth: 10,
    birthdayDay: 1,
    birthdayLeapMonth: false,
  };

  const cases = [
    { day: 'product', night: 'product', carWork: 'product', carPoint: 2, usages: {}, unhyu: 0 },
    { day: 'product', night: 'ilhyu', carWork: 'product', carPoint: 2, usages: { ilhyu: 1 }, unhyu: 0 },
    { day: 'special', night: 'product', carWork: 'product', carPoint: 2, usages: { special: 1 }, unhyu: 0 },
    { day: 'product', night: 'checkup', carWork: 'product', carPoint: 2, usages: { checkup: 1 }, unhyu: 0 },
    { day: 'checkup', night: 'special', carWork: 'none', carPoint: 2, usages: { checkup: 1, special: 1 }, unhyu: 0 },
    { day: 'checkup', night: 'unhyu', carWork: 'none', carPoint: 1, usages: { checkup: 1, unhyu: 1 }, unhyu: -1 },
    { day: 'product', night: 'birthday', carWork: 'product', carPoint: 2, usages: { birthday: 1 }, unhyu: 0 },
    { day: 'product', night: 'unhyu', carWork: 'product', carPoint: 1, usages: { unhyu: 1 }, unhyu: -1 },
    { day: 'unhyu', night: 'product', carWork: 'product', carPoint: 1, usages: { unhyu: 1 }, unhyu: -1 },
    { day: 'unhyu', night: 'ilhyu', carWork: 'none', carPoint: 1, usages: { unhyu: 1, ilhyu: 1 }, unhyu: -1 },
    { day: 'ilhyu', night: 'special', carWork: 'none', carPoint: 2, usages: { ilhyu: 1, special: 1 }, unhyu: 0 },
    { day: 'unhyu', night: 'unhyu', carWork: 'none', carPoint: 0, usages: { unhyu: 2 }, unhyu: -2 },
  ];

  cases.forEach((testCase, index) => {
    const dayNightWork = { day: testCase.day, night: testCase.night };
    const calculation = calculate('dayNight', testCase.carWork, dayNightWork);
    const record = {
      id: String(index),
      date: '2026-10-01',
      productWork: 'dayNight',
      carWork: testCase.carWork,
      ...calculation,
      absence: false,
      vacationType: 'none',
      vacationUsages: testCase.usages,
      dayNightWork,
      memo: '',
      createdAt: '',
      updatedAt: '',
    };

    assert.equal(calculation.carPoint, testCase.carPoint, '자동차 인정 점수');
    assert.deepEqual(
      Object.fromEntries(Object.entries(getRecordVacationUsages(record)).filter(([, value]) => value > 0)),
      testCase.usages,
      '명시적 휴가 사용량',
    );
    assert.equal(getActualUnhyuChange(record), testCase.unhyu, '운휴 변동');

    const appliedSettings = applyRecordToSettings(baseSettings, record, 1);
    assert.equal(appliedSettings.currentUnhyu, 10 + testCase.unhyu, '운휴 잔액 반영');
    assert.equal(
      appliedSettings.secondHalfAnnual,
      10 - Number(testCase.usages.ilhyu ?? 0),
      '일휴 잔액 반영',
    );
    assert.equal(
      appliedSettings.specialVacation,
      10 - Number(testCase.usages.special ?? 0),
      '특휴 잔액 반영',
    );
    assert.equal(appliedSettings.checkupVacation, 1 - Number(testCase.usages.checkup ?? 0), '독립 검진 잔액');
    assert.deepEqual(
      applyRecordToSettings(appliedSettings, record, -1),
      baseSettings,
      '기록 수정·삭제 시 잔액 복구',
    );
  });

  const single = {id:'checkup-single',date:'2026-12-31',productWork:'day',carWork:'none',...calculate('day','none'),absence:false,vacationType:'checkup',vacationUsages:{checkup:1},memo:'',createdAt:'',updatedAt:''};
  const singleApplied=applyRecordToSettings(baseSettings,single,1);
  assert.equal(singleApplied.checkupVacation,0);
  assert.equal(singleApplied.currentUnhyu,baseSettings.currentUnhyu);
  assert.equal(singleApplied.specialVacation,baseSettings.specialVacation);
  assert.deepEqual(applyRecordToSettings(singleApplied,single,-1),baseSettings);
  const legacy = calculate('dayNight', 'product');
  assert.deepEqual(legacy, { productPoint: 2, carPoint: 2, difference: 0 });

  const absenceCalculation = calculate('dayNight', 'product', {
    day: 'product',
    night: 'absence',
  });
  assert.deepEqual(absenceCalculation, { productPoint: 2, carPoint: 1, difference: -1 });

  const legacyRecord = {
    id: 'legacy',
    date: '2026-09-01',
    productWork: 'dayNight',
    carWork: 'product',
    ...legacy,
    absence: false,
    vacationType: 'none',
    vacationUsages: { ilhyu: 1 },
    memo: '',
    createdAt: '',
    updatedAt: '',
  };
  assert.equal(getRecordVacationUsages(legacyRecord).ilhyu, 0);
`;

const result = await build({
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  write: false,
  stdin: {
    contents: testSource,
    loader: 'ts',
    resolveDir: process.cwd(),
    sourcefile: 'day-night-work.test.ts',
  },
});

assert.equal(result.outputFiles.length, 1);
const bundledTest = result.outputFiles[0].text;
await import(`data:text/javascript;base64,${Buffer.from(bundledTest).toString('base64')}`);
console.log('주야 세부 근무 계산 및 검진 13개 사례, 결근 및 과거 기록 호환성 검증 통과');
