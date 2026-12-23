import { formatQueueNo } from '../domain/order';
import { db } from './db';

/** เลขคิวของเครื่องหลัก ออกได้แม้ไม่มีเน็ต และไม่ซ้ำแม้เปิดหลายแท็บ */
export function nextQueueNo(day: string, serverLast: number | null): Promise<string> {
  return db.transaction('rw', db.counters, async () => {
    const row = await db.counters.get(day);
    const last = Math.max(row?.last ?? 0, serverLast ?? 0) + 1;
    await db.counters.put({ ...row, day, last });
    return formatQueueNo('A', last);
  });
}

/** รับเลขล่าสุดจากเซิร์ฟเวอร์ ไม่ลดเลขที่เครื่องนี้ออกไปแล้ว */
export function raiseCounter(day: string, serverLast: number): Promise<void> {
  return db.transaction('rw', db.counters, async () => {
    const last = Math.max((await db.counters.get(day))?.last ?? 0, serverLast);
    await db.counters.put({ day, last, checked: true });
  });
}

/** เครื่องหลักอาจเปลี่ยนไปแล้ว บิลถัดไปต้องถามเลขล่าสุดใหม่ */
export const recheckCounters = () => db.counters.toCollection().modify({ checked: false });
