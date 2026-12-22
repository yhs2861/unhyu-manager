import { build } from 'esbuild';

const result = await build({
  bundle: true, format: 'esm', platform: 'node', target: 'node20', write: false,
  stdin: {
    resolveDir: process.cwd(), loader: 'ts', sourcefile: 'annual-vacation-rollover.test.ts',
    contents: String.raw`
      import assert from 'node:assert/strict';
      import { getSettings, saveSettings } from './src/storage/SettingsStorage';
      import { getRecords, replaceRecords } from './src/storage/LocalStorage';
      import { getCurrentAnnualVacationRemaining as remaining } from './src/utils/annualVacation';
      import { createSettingsForm, formToSettings } from './src/utils/settingsForm';
      import { applyRecordToSettings } from './src/utils/recordSettings';
      import type { DailyRecord } from './src/types/dailyRecord';

      const data = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', { value: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => { data.set(key, value); },
      }});
      const settingsKey = 'unhyu-manager-settings';
      const recordsKey = 'unhyu-manager-records';
      const legacy = {
        isSetupCompleted: true, firstHalfAnnual: 2, secondHalfAnnual: 1,
        currentUnhyu: 8.5, carryOverUnhyu: 4, specialVacation: 0,
        birthdayCalendarType: 'lunar' as const, birthdayMonth: 9, birthdayDay: 2,
        birthdayLeapMonth: true,
      };
      function record(date: string, days = 1): DailyRecord {
        return {
          id: date, date, productWork: 'day', carWork: 'none', productPoint: 1,
          carPoint: 0, difference: -days, absence: false, vacationType: 'ilhyu',
          vacationUsages: { ilhyu: days }, memo: '보존할 기록', createdAt: '', updatedAt: '',
        };
      }
      const oldRecord = record('2026-12-15');
      const januaryRecord = record('2027-01-04');
      const julyRecord = record('2027-07-04', 2);
      const jan = '2027-01-01';
      const july = '2027-07-01';

      replaceRecords([oldRecord]);
      const recordsBefore = data.get(recordsKey);
      for (const balance of [0, 2, 6, 11]) {
        const old = { ...legacy, firstHalfAnnual: balance };
        data.set(settingsKey, JSON.stringify(old));
        const settings = getSettings();
        assert.equal(remaining(settings, '2026-01-01'), balance);
        assert.equal(remaining(settings, '2026-12-31'), 1);
        assert.equal(remaining(settings, jan), 6);
        assert.equal(remaining(settings, july), 6);
        assert.equal(remaining(settings, '2028-01-01'), 6);
        assert.deepEqual(data.get(settingsKey), JSON.stringify(old), 'read must not rewrite legacy storage');
        assert.equal(data.get(recordsKey), recordsBefore, 'reading rollover must not touch records');
      }

      const base = getSettings();
      const after = applyRecordToSettings(base, januaryRecord, 1);
      assert.equal(remaining(after, jan), 5);
      assert.equal(remaining(after, '2027-06-30'), 5);
      assert.equal(remaining(after, july), 6);
      assert.equal(remaining(after, '2028-01-01'), 6);
      const afterRefund = applyRecordToSettings(after, oldRecord, -1);
      assert.equal(remaining(afterRefund, '2026-12-31'), 2);
      assert.equal(remaining(afterRefund, jan), 5, 'editing old records must not change the new year');
      const afterNewRefund = applyRecordToSettings(afterRefund, januaryRecord, -1);
      assert.equal(remaining(afterNewRefund, jan), 6);
      assert.equal(data.get(recordsKey), recordsBefore);

      const form = createSettingsForm(after, jan);
      assert.equal(form.firstHalfAnnual, '5');
      const custom = formToSettings({ ...form, firstHalfAnnual: '3', secondHalfAnnual: '4' }, after, jan);
      assert.equal(remaining(custom, jan), 3);
      assert.equal(remaining(custom, july), 4);
      assert.equal(remaining(custom, '2028-01-01'), 6);
      assert.equal(remaining(custom, '2026-12-31'), 1);
      const { annualVacationByYear: _, ...sameSettings } = custom;
      const { annualVacationByYear: __, ...baseSettings } = base;
      assert.deepEqual(sameSettings, baseSettings, 'unrelated settings must remain intact');

      // Import should use records from the backup, not records already on the phone.
      replaceRecords([record('2027-01-05', 3)]);
      const restored = saveSettings(legacy, [oldRecord, januaryRecord, julyRecord]);
      assert.equal(remaining(restored, jan), 5);
      assert.equal(remaining(restored, july), 4);
      assert.equal(remaining(restored, '2026-12-31'), 1);
      assert.equal(getRecords()[0].date, '2027-01-05', 'settings restore itself does not write records');
      assert.equal(remaining(getSettings(), jan), 5, 'do not deduct again on reload');
      assert.equal(remaining(saveSettings(custom, [januaryRecord]), jan), 3, 'preserve versioned manual balance');
      assert.equal(remaining(saveSettings(legacy, []), jan), 6, 'legacy backup without new-year usage');
      console.log('일휴 연도 전환, 반기 분리, 과거 기록 수정, 설정 및 백업 호환 검증 통과');
    `,
  },
});
await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
