import { APP_VERSION } from '../appVersion';
import { validateBackup } from '../storage/backup';
import { getRecords } from '../storage/LocalStorage';
import { getSettings } from '../storage/SettingsStorage';
import { getSummaries } from '../storage/SummaryStorage';

export function currentSnapshot() {
  return validateBackup({
    version: APP_VERSION,
    settings: getSettings(),
    records: getRecords(),
    summary: getSummaries(),
  });
}

// Use only as a change detector. Do not include the time or pending retry
// metadata; retrying the same contents must not create a new receipt.
export async function snapshotFingerprint(snapshot: ReturnType<typeof currentSnapshot>) {
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
