const lockName = 'unhyu-manager-data-write';

// The callback is synchronous. Current browsers also serialize it across app
// tabs; older browsers still re-read storage before each attempted write.
export async function withDataWrite<T>(write: () => T): Promise<T> {
  return navigator.locks ? navigator.locks.request(lockName, write) : write();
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
