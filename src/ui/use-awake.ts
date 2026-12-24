import { useEffect } from 'react';

/** ไม่ให้จอดับระหว่างใช้หน้านี้ เครื่องที่ไม่รองรับก็ดับตามปกติ */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let gone = false;
    let lock: WakeLockSentinel | undefined;
    const hold = () => {
      if (document.hidden) return; // ระบบปลดล็อกให้เองเมื่อสลับแอป
      navigator.wakeLock.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }, () => {});
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { gone = true; document.removeEventListener('visibilitychange', hold); void lock?.release(); };
  }, [on]);
}
