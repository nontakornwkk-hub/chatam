import { useCallback, useEffect, useState } from 'react';
import type { LineCustomer, LoginResult } from '../domain/line';
import { shopCall } from './api';

export const loginUrl = (code: string) => `/api/shop/login/line?table=${encodeURIComponent(code)}`;
/** ผลจากการล็อกอินติดมากับลิงก์ อ่านครั้งเดียวแล้วเอาออก */
export function takeResult(): LoginResult | null {
  const result = new URLSearchParams(window.location.search).get('line') as LoginResult | null;
  if (result) window.history.replaceState(null, '', window.location.pathname);
  return result;
}

/** undefined คือยังไม่รู้ null คือไม่ได้ล็อกอิน */
export function useMe() {
  const [me, setMe] = useState<LineCustomer | null | undefined>();
  const reload = useCallback(() => shopCall<{ me: LineCustomer | null }>('me', {}).then((r) => setMe(r.me), () => {}), []);
  // แต้มเข้าตอนร้านรับเงิน กลับมาที่หน้านี้แล้วต้องเห็นยอดใหม่
  useEffect(() => {
    const look = () => { if (!document.hidden) void reload(); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [reload]);
  return { me, reload };
}
export type Me = ReturnType<typeof useMe>;
