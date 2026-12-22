import { createClient } from '@supabase/supabase-js';

const backupUrl = import.meta.env.VITE_CLOUD_BACKUP_URL;
const publicKey = import.meta.env.VITE_CLOUD_BACKUP_PUBLISHABLE_KEY;
export const backupClient =
  import.meta.env.VITE_ENABLE_CLOUD_BACKUP_PROTOTYPE === 'true' &&
  typeof backupUrl === 'string' && /^https:\/\//.test(backupUrl) &&
  typeof publicKey === 'string' && publicKey.startsWith('sb_publishable_')
    ? createClient(backupUrl, publicKey, {
      auth: { storageKey: 'unhyu-cloud-auth', detectSessionInUrl: false },
    })
    : null;
