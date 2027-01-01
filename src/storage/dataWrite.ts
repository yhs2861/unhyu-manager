const lockName = 'unhyu-manager-data-write';

// The callback is synchronous. Current browsers also serialize it across app
// tabs; older browsers still re-read storage before each attempted write.
export async function withDataWrite<T>(write: () => T, options?:{restoreBackup?:boolean}): Promise<T> {
  const run = async () => {
    // Snapshot only successful complete writes; an IDB failure never undoes or
    // misreports a user's successful attendance save.
    const auto=typeof indexedDB!=='undefined'?await import('./automaticBackup').catch(()=>null):null;
    const before=auto?.capturePrimary();
    const result=write();
    if(auto&&before)await auto.refreshAutomaticBackup(before,options?.restoreBackup).catch(()=>{});
    return result;
  };
  return typeof navigator!=='undefined'&&navigator.locks ? navigator.locks.request(lockName,run) : run();
}

export function withStorageRollback<T>(keys: readonly string[], write: () => T): T {
  const previous = keys.map((key) => [key, localStorage.getItem(key)] as const);
  try {
    return write();
  } catch (error) {
    for (const [key, value] of previous) {
      if (localStorage.getItem(key) === value) continue;
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
    throw error;
  }
}
