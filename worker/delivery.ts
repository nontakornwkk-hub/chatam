import { z } from 'zod';
import { Refused } from './env';
import { day, depart } from './orders';

const rulesSchema = z.object({ times: z.array(depart).max(24), capacity: z.number().int().min(1).max(99), fee: z.number().int().min(0).max(1_000_000) });
const roundKey = z.object({ day, depart });
/** รอบส่งไปกับข้อมูลร้าน เครื่องอื่นจึงเห็นเมื่อเลขรุ่นเปลี่ยน */
const bump = (db: D1Database) => db.prepare('UPDATE settings SET catalog_version = catalog_version + 1 WHERE id = 1');

export async function saveDeliveryRules(db: D1Database, args: unknown) {
  const r = rulesSchema.parse(args);
  await db.prepare('UPDATE settings SET delivery_times = ?, delivery_capacity = ?, delivery_fee = ?, catalog_version = catalog_version + 1 WHERE id = 1')
    .bind(JSON.stringify([...new Set(r.times)].sort()), r.capacity, r.fee).run();
  return { ok: true };
}

/** open ใช้ทั้งเพิ่มรอบพิเศษและย้อนเมื่อกดออกส่งผิด กดซ้ำไม่เปลี่ยนเวลาที่บันทึกไว้แล้ว */
export async function setRound(db: D1Database, args: unknown) {
  const r = roundKey.extend({ state: z.enum(['open', 'out', 'back']) }).parse(args);
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT INTO delivery_rounds (day, depart, departed_at, returned_at) VALUES (?1, ?2, ?3, ?4)
                ON CONFLICT (day, depart) DO UPDATE SET departed_at = CASE WHEN ?3 IS NULL THEN NULL ELSE COALESCE(departed_at, ?3) END,
                  returned_at = CASE WHEN ?4 IS NULL THEN NULL ELSE COALESCE(returned_at, ?4) END`)
      .bind(r.day, r.depart, r.state === 'open' ? null : now, r.state === 'back' ? now : null),
    bump(db),
  ]);
  return { ok: true };
}

export async function removeRound(db: D1Database, args: unknown) {
  const r = roundKey.parse(args);
  const [removed] = await db.batch([
    db.prepare(`DELETE FROM delivery_rounds WHERE day = ?1 AND depart = ?2 AND departed_at IS NULL AND NOT EXISTS (
                  SELECT 1 FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.day = ?1 AND d.depart = ?2 AND o.status <> 'cancelled')`).bind(r.day, r.depart),
    bump(db),
  ]);
  if (!removed!.meta.changes) throw new Refused('ROUND_IN_USE');
  return { ok: true };
}

export async function clearOldContacts(db: D1Database): Promise<void> {
  await db.prepare(`UPDATE deliveries SET name = '', phone = '', address = '', map_url = '' WHERE day < date('now', '+7 hours', '-30 days') AND phone <> ''`).run();
}
