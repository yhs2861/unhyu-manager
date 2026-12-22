export const backupDataChanged = 'unhyu-backup-data-changed';
export const backupDataKeys = [
  'unhyu-manager-records',
  'unhyu-manager-settings',
  'unhyu-manager-monthly-summaries',
];
export function signalBackupDataChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(backupDataChanged));
}
