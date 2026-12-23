import { db } from './db';

/** ล้างข้อมูลร้านออกจากเครื่อง ยกเว้นบิลที่ยังไม่ส่ง */
export async function signOutLocally(): Promise<void> {
  await db.transaction('rw', db.meta, db.orders, db.outbox, async () => {
    await db.meta.bulkDelete(['catalog', 'signedIn']);
    const unsent = new Set((await db.outbox.toArray()).map((r) => r.orderId));
    await db.orders.filter((o) => !unsent.has(o.id)).delete();
  });
}
