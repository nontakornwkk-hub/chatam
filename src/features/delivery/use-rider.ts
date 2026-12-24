import { useCallback, useEffect, useRef, useState } from 'react';
import { getBackend } from '../../backend';
import type { RiderStatus, Spot } from '../../domain/delivery';
import { metersBetween } from '../../domain/route';

const POLL_MS = 15_000;
/** ตำแหน่งที่ลูกค้าเห็นอยู่เป็นของเมื่อไร null คือยังโหลดไม่ได้ */
export function useRider(): RiderStatus | null {
  const [rider, setRider] = useState<RiderStatus | null>(null);
  const look = useCallback(() => { if (!document.hidden) void getBackend().call<RiderStatus>('rider_status').then(setRider, () => {}); }, []);
  useEffect(() => {
    look();
    const timer = setInterval(look, POLL_MS);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [look]);
  return rider;
}

/** จอมือถือ ทั้งแนวตั้งและแนวนอน คอมหรือแท็บเล็ตที่ร้านต้องไม่ส่งตำแหน่งร้านแทนคนส่ง */
export const isPhone = () => window.matchMedia?.('(max-width: 767px), (pointer: coarse) and (max-height: 500px)').matches ?? false;

const SEND_MS = 5000;
/** จอดนิ่งก็ยังบอกว่าอยู่ ไม่ให้ลูกค้าเห็นว่าสัญญาณขาด */
const STILL_MS = 30_000;
const MOVED_M = 10;
/** ส่งตำแหน่งให้ลูกค้าเห็นระหว่างเปิดหน้าคนส่ง คืนว่าลูกค้าเห็นอยู่หรือไม่ */
export function useShareSpot(me: Spot | null): boolean {
  const [shared, setShared] = useState(false);
  const latest = useRef(me);
  useEffect(() => { latest.current = me; }, [me]);
  const on = me !== null;
  useEffect(() => {
    if (!on) return;
    let sent: { spot: Spot; at: number } | null = null;
    const send = () => {
      const spot = latest.current;
      if (!spot || document.hidden) return; // สลับแอปแล้วตำแหน่งที่มีอาจเก่า
      if (sent && metersBetween(sent.spot, spot) < MOVED_M && Date.now() - sent.at < STILL_MS) return;
      sent = { spot, at: Date.now() };
      getBackend().call<RiderStatus>('rider_at', spot).then((r) => setShared(r.at !== null), () => { sent = null; setShared(false); });
    };
    send();
    const timer = setInterval(send, SEND_MS);
    return () => { clearInterval(timer); setShared(false); };
  }, [on]);
  return shared;
}
