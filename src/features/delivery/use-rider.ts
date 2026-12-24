import { useCallback, useEffect, useState } from 'react';
import { getBackend } from '../../backend';
import type { RiderStatus } from '../../domain/delivery';

const POLL_MS = 15_000;
/** สถานะมือถือที่ส่งตำแหน่ง null คือยังโหลดไม่ได้ */
export function useRider() {
  const [rider, setRider] = useState<RiderStatus | null>(null);
  const look = useCallback(() => { if (!document.hidden) void getBackend().call<RiderStatus>('rider_status').then(setRider, () => {}); }, []);
  useEffect(() => {
    look();
    const timer = setInterval(look, POLL_MS);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [look]);
  return [rider, setRider] as const;
}
/** มือถือที่กดเปิดแอปติดตามได้ */
export const isPhone = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;
export const TRACCAR = 'org.traccar.client://';
