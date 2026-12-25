import { useEffect, useState } from 'react';
import type { PastBill } from '../domain/line';
import { shopCall } from './api';

/** null คือกำลังโหลด โหลดไม่ได้ถือว่าไม่มี */
export function usePastBills(signedIn: boolean): PastBill[] | null {
  const [bills, setBills] = useState<PastBill[] | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    let on = true;
    shopCall<PastBill[]>('history', {}).then((b) => { if (on) setBills(b); }, () => { if (on) setBills([]); });
    return () => { on = false; };
  }, [signedIn]);
  return signedIn ? bills : [];
}
