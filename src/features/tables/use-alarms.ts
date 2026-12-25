import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef } from 'react';
import { dueLevel } from '../../domain/order';
import type { TableOrder } from '../../domain/table-order';
import { useCatalog } from '../../local/catalog';
import { db } from '../../local/db';
import { useNow } from '../../ui/use-now';
import { chime, readSound } from './chime';

const REPEAT_MS = 30_000;
/** เงินสดกับที่แจ้งโอนแล้วรอเจ้าของอยู่ ที่เหลือรอลูกค้า */
export const needsOwner = (o: TableOrder) => o.payMethod === 'cash' || o.claimed;
const alarmOf = (o: TableOrder) => (o.claimed ? 'claim' : 'cash');

/** เสียงเตือนของทุกแท็บ handling คือกำลังเปิดออเดอร์อยู่ ไม่ต้องเตือนซ้ำ */
export function useAlarms(orders: TableOrder[], handling: boolean) {
  const heard = useRef(new Set<string>());
  const waiting = orders.filter(needsOwner);
  const newest = waiting.at(-1);
  useEffect(() => {
    const fresh = orders.filter(needsOwner).filter((o) => !heard.current.has(o.id));
    if (fresh.length > 0) chime(alarmOf(fresh.at(-1)!));
    heard.current = new Set(orders.filter(needsOwner).map((o) => o.id));
  }, [orders]);

  const alarm = newest && !handling ? alarmOf(newest) : null;
  useEffect(() => {
    if (!alarm) return;
    const timer = setInterval(() => { if (readSound().repeat) chime(alarm); }, REPEAT_MS);
    return () => clearInterval(timer);
  }, [alarm]);

  const settings = useCatalog()?.settings;
  const queue = useLiveQuery(() => db.orders.where('status').equals('waiting').toArray());
  const now = useNow();
  const late = settings && queue ? queue.filter((o) => dueLevel(o, now, settings.warnMin, settings.lateMin, settings.dayCutoff) === 'late').map((o) => o.id).sort().join() : null;
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (late === null) return;
    const ids = late ? late.split(',') : [];
    // เปิดแอปมาเจอบิลที่ช้าอยู่แล้ว สีแดงในคิวบอกพอ
    if (known.current && ids.some((id) => !known.current!.has(id))) chime('late');
    known.current = new Set([...(known.current ?? []), ...ids]);
  }, [late]);
}
