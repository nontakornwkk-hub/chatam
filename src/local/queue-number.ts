import { formatQueueNo } from '../domain/order';
import { db } from './db';

/** เลขคิวของเครื่องหลัก ออกได้แม้ไม่มีเน็ต และไม่ซ้ำแม้เปิดหลายแท็บ */
export function nextQueueNo(day: string, serverLast: number | null): Promise<string> {
  return db.transaction('rw', db.counters, async () => {
    const last = Math.max((await db.counters.get(day))?.last ?? 0, serverLast ?? 0) + 1;
    await db.counters.put({ day, last });
    return formatQueueNo('A', last);
  });
}
