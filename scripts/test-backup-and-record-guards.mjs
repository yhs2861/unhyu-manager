import { build } from 'esbuild';

const result = await build({
  bundle: true, format: 'esm', platform: 'node', target: 'node20', write: false,
  stdin: {
    resolveDir: process.cwd(), loader: 'ts', sourcefile: 'backup-and-record-guards.test.ts',
    contents: String.raw`
      import assert from 'node:assert/strict';
      import { validateBackup, restoreBackup, BackupValidationError } from './src/storage/backup';
      import {  saveRecord, getRecords, RECORDS_STORAGE_KEY } from './src/storage/LocalStorage';
      import { SETTINGS_STORAGE_KEY } from './src/storage/SettingsStorage';
      import { SUMMARIES_STORAGE_KEY } from './src/storage/SummaryStorage';
      const data = new Map<string, string>();
      let failKey = '';
      Object.defineProperty(globalThis, 'localStorage', { value: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => {
          if (key === failKey) { failKey = ''; throw new Error('simulated failed write'); }
          data.set(key, value);
        },
        removeItem: (key: string) => data.delete(key),
      }});
      const oldSettings = {
        isSetupCompleted: true, currentUnhyu: 3, carryOverUnhyu: 0, firstHalfAnnual: 2,
        secondHalfAnnual: 1, specialVacation: 0, birthdayMonth: 6, birthdayDay: 10,
      };
      const original = {
        version: '2.0.0', exportedAt: '2026-12-22T01:00:00Z', settings: oldSettings, summary: [],
        records: [{
          id: 'record-1', date: '2026-12-22', memo: '기존 기록', productWork: 'day',
          carWork: 'day', productPoint: 1, carPoint: 1, difference: 0, absence: false,
          vacationType: 'none', createdAt: '', updatedAt: '',
        }],
      };
      const settings = restoreBackup(original);
      assert.equal(settings.currentUnhyu, 3, 'legacy backup restores without later optional fields');
      assert.equal(getRecords()[0].memo, '기존 기록');
      assert.equal(settings.checkupVacation, 0, 'old backups do not receive unconfirmed checkup leave');
      const previous = [...data];
      const record = original.records[0];
      const invalid = [
        { ...original, settings: {} },
        { ...original, records: [{}] },
        { ...original, records: [null] },
        { ...original, records: [{ ...record, date: '2026-02-30' }] },
        { ...original, records: [{ ...record, productWork: 'unknown' }] },
        { ...original, records: [record, { ...record, id: 'another' }] },
        { ...original, summary: [{ month: 'bad' }] },
      ];
      for (const backup of invalid) {
        assert.throws(() => validateBackup(backup), BackupValidationError);
        assert.throws(() => restoreBackup(backup), BackupValidationError);
        assert.deepEqual([...data], previous, 'invalid backup must not change any key');
      }
      assert.throws(() => saveRecord({ ...record, id: 'another' }), /already exists/);
      assert.deepEqual([...data], previous, 'duplicate date must not overwrite original');
      const replacement = {
        ...original, version: '2.2.19',
        settings: { ...oldSettings, currentUnhyu: 10, birthdayCalendarType: 'solar', birthdayLeapMonth: false,
          annualVacationByYear: { '2027': { firstHalfAnnual: 4, secondHalfAnnual: 6 } } },
        records: [{ ...record, date: '2026-12-23', memo: '새 데이터' }],
        summary: [{ month: '2026-12', productTotal: 1, carTotal: 1, differenceTotal: 0,
          recordCount: 1, closedAt: '2026-12-23T00:00:00Z' }],
      };
      for (const key of [SETTINGS_STORAGE_KEY, RECORDS_STORAGE_KEY, SUMMARIES_STORAGE_KEY]) {
        failKey = key;
        assert.throws(() => restoreBackup(replacement), /simulated failed write/);
        assert.deepEqual([...data], previous, 'failed restore must roll back earlier writes');
      }
      assert.equal(restoreBackup(replacement).annualVacationByYear?.['2027'].firstHalfAnnual, 4);
      assert.equal(getRecords()[0].memo, '새 데이터');
      const checkupBackup = {...original, settings:{...oldSettings, checkupVacation:0},records:[{...record,productWork:'dayNight',carWork:'product',productPoint:2,carPoint:2,difference:0,vacationType:'checkup',vacationUsages:{checkup:1},dayNightWork:{day:'product',night:'checkup'}}]};
      assert.equal(restoreBackup(checkupBackup).checkupVacation,0);
      assert.deepEqual(getRecords()[0].dayNightWork,{day:'product',night:'checkup'});
      assert.deepEqual(getRecords()[0].vacationUsages,{checkup:1});
      assert.throws(()=>restoreBackup({...checkupBackup,settings:{...oldSettings,checkupVacation:2}}),BackupValidationError);
      assert.throws(()=>restoreBackup({...checkupBackup,records:[{...checkupBackup.records[0],vacationUsages:{checkup:2}}]}),BackupValidationError);
      console.log('정상·구형 백업 복원, 잘못된 파일 거부, 저장 실패 복구 및 중복 저장 방지 검증 통과');
    `,
  },
});
await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
