import type { Op } from '../domain/order';
import { db } from './db';

/** ลำดับการแก้ไขล่าสุดของแต่ละออเดอร์ ใช้กันข้อมูลเก่าจากเซิร์ฟเวอร์ทับงานที่เพิ่งทำ */
let clock = 0;
const touched = new Map<string, number>();
export const changeClock = () => clock;
export const touchedSince = (since: number) => [...touched].filter(([, at]) => at > since).map(([id]) => id);

let wake: () => void = () => {};
export const onEnqueue = (fn: () => void) => void (wake = fn);

/** บันทึกงานและผลบนจอในครั้งเดียว ถ้าขายบิลเดิมซ้ำจะไม่เกิดอะไรขึ้น */
export async function enqueue(op: Op): Promise<void> {
  const orderId = op.kind === 'create_order' ? op.order.id : op.orderId;
  await db.transaction('rw', db.outbox, db.orders, async () => {
    if (op.kind === 'create_order') {
      if (await db.orders.get(orderId)) return;
      await db.orders.add(op.order);
    } else if (op.kind === 'set_status') {
      await db.orders.update(orderId, { status: op.status, doneAt: op.status === 'done' ? op.at : null });
    } else if (op.kind === 'set_table') {
      await db.orders.update(orderId, { table: op.table });
    } else if (op.kind === 'set_delivery' || op.kind === 'move_stop' || op.kind === 'mark_stop') {
      await db.orders.where('id').equals(orderId).modify((o) => {
        if (!o.delivery) return;
        if (op.kind === 'move_stop') o.delivery.position = op.position;
        else if (op.kind === 'mark_stop') o.delivery = { ...o.delivery, ...(op.loaded !== undefined && { loaded: op.loaded }), ...(op.linkSent !== undefined && { linkSent: op.linkSent }) };
        else o.delivery = { ...o.delivery, status: op.status, reason: op.reason, settledAt: op.status === 'pending' ? null : op.at, ...(op.to && { ...op.to, position: Date.parse(op.at), loaded: false }) };
      });
    } else {
      await db.orders.update(orderId, { status: 'cancelled', cancelReason: op.reason });
    }
    await db.outbox.add({ opId: op.opId, orderId, op, failed: null });
  });
  touched.set(orderId, ++clock);
  wake();
}
