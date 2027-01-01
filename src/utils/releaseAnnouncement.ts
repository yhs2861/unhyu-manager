// Release notices use a separate key, never any attendance/settings storage.
export const RELEASE_NOTICE_VERSION = '3.0.0';
export const RELEASE_NOTICE_KEY = 'unhyu-manager-release-notice-dismissed:' + RELEASE_NOTICE_VERSION;
type NoticeStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function hasReleaseNotice(version: string) {
  return version === RELEASE_NOTICE_VERSION || /^2\.3\.0-preview\.(?:3[2-9]|[4-9]\d|\d{3,})$/.test(version);
}
export function shouldShowReleaseNotice(version: string, storage?: NoticeStorage) {
  if (!hasReleaseNotice(version)) return false;
  try { return (storage ?? window.localStorage).getItem(RELEASE_NOTICE_KEY) !== '1'; }
  catch { return true; }
}
export function suppressReleaseNotice(storage?: NoticeStorage) {
  try {
    const target = storage ?? window.localStorage;
    target.setItem(RELEASE_NOTICE_KEY, '1');
    return target.getItem(RELEASE_NOTICE_KEY) === '1';
  } catch { return false; }
}

export const RELEASE_NOTICE_STEPS = 5;
// Ignore vertical scrolling, taps and slow drags so they cannot advance the guide.
export function releaseSwipeStep(dx:number,dy:number,elapsed:number): -1|0|1 {
  if(elapsed<0||elapsed>1300||Math.abs(dx)<65||Math.abs(dx)<Math.abs(dy)*1.6)return 0;
  return dx<0?1:-1;
}
