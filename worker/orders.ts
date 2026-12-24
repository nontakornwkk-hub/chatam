import { z } from 'zod';
import type { OpResult, QueueVersion } from '../src/domain/api';
import { businessDay } from '../src/domain/business-day';
import { type CartLine, lineTotal } from '../src/domain/cart';
import { parsePhone } from '../src/domain/member';
import { formatQueueNo, type Order } from '../src/domain/order';
import type { OrderTable } from '../src/domain/table';
import { Refused } from './env';

const id = z.string().min(1).max(64);
const text = z.string().max(500);
const money = z.number().int().min(0).max(100_000_000);
const time = z.iso.datetime();
export const day = z.iso.date();

const table = z.object({ id, name: z.string().trim().min(1).max(20) }).nullable();
const line = z.object({
  id, productId: id, name: text, unitPrice: money, qty: z.number().int().min(1).max(999), note: text,
  options: z.array(z.object({ optionId: id, groupName: text, name: text, priceDelta: money })).max(50),
});
const order = z.object({
  id, queueNo: z.string().regex(/^(A\d{3,6})?$/), source: z.literal('counter'), service: z.enum(['dine_in', 'takeaway']),
  lines: z.array(line).min(1).max(200), note: text, subtotal: money, discount: money, total: money,
  payMethod: z.enum(['cash', 'promptpay']), received: money.nullable(),
  // บิลที่ค้างส่งจากรุ่นก่อนยังไม่มีช่องนี้
  member: z.object({ phone: z.string().refine((v) => parsePhone(v) === v), name: z.string().trim().max(60), used: z.number().int().min(0).max(1_000_000), earned: z.number().int().min(0).max(1_000_000) })
    .nullable().default(null),
  table: table.default(null),
});
const base = { opId: id, at: time };
const opSchema = z.object({
  op: z.discriminatedUnion('kind', [
    z.object({ ...base, kind: z.literal('create_order'), order, deviceId: id }),
    z.object({ ...base, kind: z.literal('set_status'), orderId: id, status: z.enum(['waiting', 'done']) }),
    z.object({ ...base, kind: z.literal('cancel_order'), orderId: id, reason: z.string().trim().min(1).max(200) }),
    z.object({ ...base, kind: z.literal('set_table'), orderId: id, table }),
  ]),
});
type ParsedOp = z.infer<typeof opSchema>['op'];

const isRepeat = (e: unknown) => /UNIQUE constraint failed: (applied_ops\.op_id|orders\.id)/.test(String(e));

export async function applyOp(db: D1Database, args: unknown): Promise<OpResult> {
  const { op } = opSchema.parse(args);
  if (op.kind === 'create_order') checkMoney(op.order);
  const orderId = op.kind === 'create_order' ? op.order.id : op.orderId;
  if (op.kind !== 'create_order' && !(await summary(db, orderId))) throw new Refused('ORDER_NOT_FOUND');

  const cutoff = (await db.prepare('SELECT day_cutoff FROM settings WHERE id = 1').first<string>('day_cutoff'))!;
  // นาฬิกาเครื่องที่เดินเร็วต้องไม่ทำให้ยอดไปอยู่วันถัดไป
  const at = new Date(Math.min(Date.parse(op.at), Date.now()));
  const changes = opStatements(db, op, at.toISOString(), businessDay(at, cutoff));

  let applied = false;
  let duplicate = false;
  try {
    const results = await db.batch([
      db.prepare('INSERT INTO applied_ops (op_id, order_id, at) VALUES (?, ?, ?)').bind(op.opId, orderId, at.toISOString()),
      ...changes,
      db.prepare('UPDATE settings SET queue_version = queue_version + 1 WHERE id = 1'),
    ]);
    applied = results[1]!.meta.changes > 0;
  } catch (e) {
    if (!isRepeat(e)) throw e;
    duplicate = true;
  }
  return { applied, duplicate, ...(await summary(db, orderId))! };
}

function checkMoney(o: { lines: CartLine[]; subtotal: number; discount: number; total: number; payMethod: string; received: number | null }) {
  const sum = o.lines.reduce((s, l) => s + lineTotal(l), 0);
  if (o.subtotal !== sum || o.discount > sum || o.total !== sum - o.discount) throw new Refused('TOTAL_MISMATCH');
  if (o.payMethod === 'cash' && (o.received ?? 0) < o.total) throw new Refused('CASH_SHORT');
}

/** คำสั่งแรกบอกว่ามีการเปลี่ยนแปลงจริงหรือไม่ รายการย่อยส่งเป็น JSON เพื่อให้จำนวนคำสั่งคงที่ */
function opStatements(db: D1Database, op: ParsedOp, at: string, bizDay: string): D1PreparedStatement[] {
  if (op.kind === 'set_status') {
    const from = op.status === 'done' ? 'waiting' : 'done';
    return [
      db.prepare('UPDATE orders SET status = ?, done_at = ? WHERE id = ? AND status = ?')
        .bind(op.status, op.status === 'done' ? at : null, op.orderId, from),
    ];
  }
  if (op.kind === 'cancel_order') {
    return [
      db.prepare(`INSERT INTO payments (order_id, kind, method, amount, at, business_day)
                  SELECT id, 'refund', pay_method, total, ?, ? FROM orders WHERE id = ? AND status <> 'cancelled'`)
        .bind(at, bizDay, op.orderId),
      db.prepare(`UPDATE orders SET status = 'cancelled', cancel_reason = ? WHERE id = ? AND status <> 'cancelled'`).bind(op.reason, op.orderId),
    ];
  }
  if (op.kind === 'set_table') return [setTable(db, op.orderId, op.table)];
  const o = op.order;
  const local = o.queueNo !== '';
  const items = JSON.stringify(o.lines.map((l) => ({ ...l, amount: lineTotal(l) })));
  return [
    db
      .prepare(`INSERT INTO orders (id, queue_prefix, queue_seq, business_day, source, service, status, note, subtotal, discount, total,
                  pay_method, received, device_id, created_at)
                SELECT ?1, ?2, COALESCE(?3, (SELECT COALESCE(MAX(queue_seq), 0) + 1 FROM orders WHERE business_day = ?4 AND queue_prefix = ?2)),
                  ?4, ?5, ?6, 'waiting', ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14`)
      .bind(o.id, local ? 'A' : 'B', local ? Number(o.queueNo.slice(1)) : null, bizDay, o.source, o.service, o.note,
        o.subtotal, o.discount, o.total, o.payMethod, o.received, op.deviceId, at),
    db
      .prepare(`INSERT INTO order_items (order_id, position, line_id, product_id, name, unit_price, qty, note, amount)
                SELECT ?1, key, value ->> 'id', value ->> 'productId', value ->> 'name', value ->> 'unitPrice', value ->> 'qty',
                  value ->> 'note', value ->> 'amount' FROM json_each(?2)`)
      .bind(o.id, items),
    db
      .prepare(`INSERT INTO order_item_options (order_id, item_position, position, option_id, group_name, name, price_delta)
                SELECT ?1, l.key, x.key, x.value ->> 'optionId', x.value ->> 'groupName', x.value ->> 'name', x.value ->> 'priceDelta'
                FROM json_each(?2) l, json_each(l.value, '$.options') x`)
      .bind(o.id, items),
    db.prepare(`INSERT INTO payments (order_id, kind, method, amount, at, business_day) VALUES (?, 'sale', ?, ?, ?, ?)`)
      .bind(o.id, o.payMethod, o.total, at, bizDay),
    // ลูกค้าจ่ายเงินแล้ว บิลจึงต้องเข้าเสมอ แม้แต้มถูกใช้จากอีกเครื่องไปก่อน แต้มจะติดลบแทน
    ...(o.member ? [
      db.prepare(`INSERT INTO members (id, phone, name, joined_at, joined_day) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?)
                  ON CONFLICT (phone) DO UPDATE SET name = excluded.name WHERE members.name = ''`).bind(o.member.phone, o.member.name, at, bizDay),
      db.prepare('UPDATE orders SET member_id = (SELECT id FROM members WHERE phone = ?), points_used = ?, points_earned = ? WHERE id = ?')
        .bind(o.member.phone, o.member.used, o.member.earned, o.id),
    ] : []),
    ...(o.table && o.service === 'dine_in' ? [setTable(db, o.id, o.table)] : []),
  ];
}

const setTable = (db: D1Database, orderId: string, t: OrderTable | null) => t
  ? db.prepare(`INSERT INTO order_tables (order_id, table_id, name) VALUES (?, ?, ?)
                ON CONFLICT (order_id) DO UPDATE SET table_id = excluded.table_id, name = excluded.name`).bind(orderId, t.id, t.name)
  : db.prepare('DELETE FROM order_tables WHERE order_id = ?').bind(orderId);

async function summary(db: D1Database, orderId: string) {
  const r = await db.prepare('SELECT queue_prefix, queue_seq, business_day FROM orders WHERE id = ?').bind(orderId)
    .first<{ queue_prefix: 'A' | 'B'; queue_seq: number; business_day: string }>();
  return r && { queueNo: formatQueueNo(r.queue_prefix, r.queue_seq), businessDay: r.business_day };
}

type OrderRow = {
  id: string; queue_prefix: 'A' | 'B'; queue_seq: number; business_day: string; source: 'counter'; service: Order['service'];
  status: Order['status']; note: string; subtotal: number; discount: number; total: number; pay_method: Order['payMethod'];
  received: number | null; created_at: string; done_at: string | null; cancel_reason: string | null; lines: string;
  points_used: number; points_earned: number; member_phone: string | null; member_name: string | null;
  table_id: string | null; table_name: string | null;
};

/** รวมรายการย่อยเป็น JSON ในคำสั่งเดียว */
export async function selectOrders(db: D1Database, tail: string, ...binds: unknown[]): Promise<Order[]> {
  const { results } = await db
    .prepare(`SELECT o.*, (
        SELECT json_group_array(json_object('id', i.line_id, 'productId', i.product_id, 'name', i.name, 'unitPrice', i.unit_price,
          'qty', i.qty, 'note', i.note, 'options', json((
            SELECT json_group_array(json_object('optionId', x.option_id, 'groupName', x.group_name, 'name', x.name, 'priceDelta', x.price_delta)
              ORDER BY x.position)
            FROM order_item_options x WHERE x.order_id = i.order_id AND x.item_position = i.position))) ORDER BY i.position)
        FROM order_items i WHERE i.order_id = o.id) AS lines, m.phone member_phone, m.name member_name, t.table_id, t.name table_name
      FROM orders o LEFT JOIN members m ON m.id = o.member_id LEFT JOIN order_tables t ON t.order_id = o.id ${tail}`)
    .bind(...binds)
    .all<OrderRow>();
  return results.map((r) => ({
    id: r.id, queueNo: formatQueueNo(r.queue_prefix, r.queue_seq), businessDay: r.business_day, source: r.source, service: r.service,
    status: r.status, lines: JSON.parse(r.lines) as CartLine[], note: r.note, subtotal: r.subtotal, discount: r.discount, total: r.total,
    payMethod: r.pay_method, received: r.received, createdAt: r.created_at, doneAt: r.done_at, cancelReason: r.cancel_reason,
    member: r.member_phone === null ? null : { phone: r.member_phone, name: r.member_name!, used: r.points_used, earned: r.points_earned },
    table: r.table_id === null ? null : { id: r.table_id, name: r.table_name! },
  }));
}

export const getQueue = (db: D1Database) =>
  selectOrders(db, `WHERE o.status = 'waiting' OR (o.status = 'done' AND o.done_at >= ?) ORDER BY o.created_at, o.id`,
    new Date(Date.now() - 30 * 60000).toISOString());

export async function getOrder(db: D1Database, args: unknown): Promise<Order> {
  const [found] = await selectOrders(db, 'WHERE o.id = ?', z.object({ id }).parse(args).id);
  if (!found) throw new Refused('ORDER_NOT_FOUND');
  return found;
}

export const listOrders = (db: D1Database, args: unknown) =>
  selectOrders(db, 'WHERE o.business_day = ? ORDER BY o.created_at DESC, o.id', z.object({ day }).parse(args).day);

export async function lastQueueNo(db: D1Database, args: unknown) {
  const a = z.object({ prefix: z.enum(['A', 'B']), day }).parse(args);
  const last = await db.prepare('SELECT MAX(queue_seq) n FROM orders WHERE business_day = ? AND queue_prefix = ?').bind(a.day, a.prefix).first<number>('n');
  return { last: last ?? 0 };
}

export async function getQueueVersion(db: D1Database): Promise<QueueVersion> {
  const r = await db.prepare('SELECT queue_version, catalog_version FROM settings WHERE id = 1').first<{ queue_version: number; catalog_version: number }>();
  return { version: r!.queue_version, catalogVersion: r!.catalog_version };
}

