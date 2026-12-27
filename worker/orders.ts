import { z } from 'zod';
import type { OpResult, QueueVersion } from '../src/domain/api';
import { businessDay } from '../src/domain/business-day';
import { type CartLine, lineTotal } from '../src/domain/cart';
import { type Delivery, isDepart, parseMapUrl } from '../src/domain/delivery';
import { parsePhone, type PointMode } from '../src/domain/member';
import { formatQueueNo, type Order, paidParts, type PayMethod, spreadCash } from '../src/domain/order';
import type { OrderTable } from '../src/domain/table';
import { Refused } from './env';
import { spotSchema } from './settings';

const id = z.string().min(1).max(64);
const text = z.string().max(500);
const money = z.number().int().min(0).max(100_000_000);
const time = z.iso.datetime();
export const day = z.iso.date();

const table = z.object({ id, name: z.string().trim().min(1).max(20) }).nullable();
export const depart = z.string().refine(isDepart);
export const phone = z.string().refine((v) => parsePhone(v) === v);

const line = z.object({
  id, productId: id, name: text, unitPrice: money, qty: z.number().int().min(1).max(999), note: text,
  options: z.array(z.object({ optionId: id, groupName: text, name: text, priceDelta: money })).max(50),
});
const order = z.object({
  id, queueNo: z.string().regex(/^(A\d{3,6})?$/), source: z.enum(['counter', 'table', 'online']), service: z.enum(['dine_in', 'takeaway', 'delivery']),
  lines: z.array(line).min(1).max(200), note: text, subtotal: money, discount: money, total: money,
  payMethod: z.enum(['cash', 'promptpay', 'mixed', 'credit']), received: money.nullable(),
  // บิลที่ค้างส่งจากรุ่นก่อนยังไม่มีช่องนี้
  member: z.object({ phone, name: z.string().trim().max(60), used: z.number().int().min(0).max(1_000_000), earned: z.number().int().min(0).max(1_000_000), kind: z.enum(['baht', 'cup']).default('baht') })
    .nullable().default(null),
  unpaid: z.boolean().default(false), slip: id.nullish(), promo: z.string().max(20).default(''),
  pickup: z.object({ at: time, name: z.string().trim().max(60), phone: phone.or(z.literal('')) }).nullish(),
  table: table.default(null),
  delivery: z.object({
    day, depart, name: z.string().trim().min(1).max(60), phone: phone.or(z.literal('')), address: z.string().trim().min(1).max(300),
    mapUrl: z.string().max(500).refine((v) => v === '' || parseMapUrl(v) === v), fee: money, pinNote: z.string().max(120).catch('').optional(),
    // จ่ายเงินแล้ว หมุดที่ผิดต้องไม่ทำให้บิลเข้าไม่ได้
    pin: spotSchema.nullish().catch(null), meters: z.number().int().min(0).max(5_000_000).nullish().catch(null),
  }).optional(),
});
const base = { opId: id, at: time };
const opSchema = z.object({
  op: z.discriminatedUnion('kind', [
    z.object({ ...base, kind: z.literal('create_order'), order, deviceId: id }),
    z.object({ ...base, kind: z.literal('set_status'), orderId: id, status: z.enum(['waiting', 'done']) }),
    z.object({ ...base, kind: z.literal('cancel_order'), orderId: id, reason: z.string().trim().min(1).max(200) }),
    z.object({ ...base, kind: z.literal('set_table'), orderId: id, table }),
    z.object({
      ...base, kind: z.literal('set_delivery'), orderId: id, status: z.enum(['pending', 'delivered', 'failed']),
      reason: z.string().trim().min(1).max(200).nullable(), to: z.object({ day, depart }).optional(),
    }),
    z.object({ ...base, kind: z.literal('move_stop'), orderId: id, position: z.number() }),
    z.object({ ...base, kind: z.literal('mark_stop'), orderId: id, loaded: z.boolean().optional(), linkSent: z.boolean().optional() }),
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

function checkMoney(o: Extract<ParsedOp, { kind: 'create_order' }>['order']) {
  if ((o.service === 'delivery') !== (o.delivery !== undefined)) throw new Refused('BAD_DELIVERY');
  const sum = o.lines.reduce((s, l) => s + lineTotal(l), 0);
  if (o.subtotal !== sum || o.discount > sum || o.total !== sum - o.discount + (o.delivery?.fee ?? 0)) throw new Refused('TOTAL_MISMATCH');
  if (!o.unpaid && o.payMethod === 'cash' && (o.received ?? 0) < o.total) throw new Refused('CASH_SHORT');
  if (o.payMethod === 'mixed' && (o.unpaid || !o.received || o.received >= o.total)) throw new Refused('BAD_PAYMENT');
  if (o.payMethod === 'credit' && (o.unpaid || !o.member || o.total === 0)) throw new Refused('BAD_PAYMENT');
}

type Paid = Pick<Order, 'payMethod' | 'received' | 'total'>;
/** แถวใน payments ของบิล บิลฟรีมีหนึ่งแถวยอดศูนย์ จึงยังนับเป็นบิลที่ขาย */
const paymentRows = (o: Paid) => (o.total === 0 ? [{ method: 'cash', amount: 0 }] : Object.entries(paidParts(o)).flatMap(([method, amount]) => (amount > 0 ? [{ method, amount }] : [])));
/** pay_method เก็บได้สองค่า จ่ายผสมและติดหนี้อยู่ที่ pay_kind */
const payColumns = (m: PayMethod) => (m === 'mixed' || m === 'credit' ? { method: 'cash', kind: m } : { method: m, kind: null });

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
                  SELECT p.order_id, 'refund', p.method, p.amount, ?, ? FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.id = ? AND p.kind = 'sale' AND o.status <> 'cancelled'`)
        .bind(at, bizDay, op.orderId),
      db.prepare(`UPDATE orders SET status = 'cancelled', cancel_reason = ? WHERE id = ? AND status <> 'cancelled'`).bind(op.reason, op.orderId),
    ];
  }
  if (op.kind === 'set_table') return [setTable(db, op.orderId, op.table)];
  if (op.kind === 'set_delivery') {
    return [
      db.prepare(`UPDATE deliveries SET status = ?1, reason = ?2, settled_at = ?3, day = COALESCE(?4, day), depart = COALESCE(?5, depart),
                    position = CASE WHEN ?4 IS NULL THEN position ELSE ?6 END, loaded = CASE WHEN ?4 IS NULL THEN loaded ELSE 0 END WHERE order_id = ?7`)
        .bind(op.status, op.reason, op.status === 'pending' ? null : at, op.to?.day ?? null, op.to?.depart ?? null, Date.parse(at), op.orderId),
    ];
  }
  if (op.kind === 'move_stop') return [db.prepare('UPDATE deliveries SET position = ? WHERE order_id = ?').bind(op.position, op.orderId)];
  if (op.kind === 'mark_stop') {
    return [db.prepare('UPDATE deliveries SET loaded = COALESCE(?, loaded), link_sent = COALESCE(?, link_sent) WHERE order_id = ?')
      .bind(op.loaded === undefined ? null : +op.loaded, op.linkSent === undefined ? null : +op.linkSent, op.orderId)];
  }
  const o = op.order;
  const local = o.queueNo !== '';
  const items = JSON.stringify(o.lines.map((l) => ({ ...l, amount: lineTotal(l) })));
  return [
    db
      .prepare(`INSERT INTO orders (id, queue_prefix, queue_seq, business_day, source, service, status, note, subtotal, discount, total,
                  pay_method, received, device_id, created_at, delivery_fee, unpaid, pickup_at, pickup_name, pickup_phone, promo, slip_id, pay_kind)
                SELECT ?1, ?2, COALESCE(?3, (SELECT COALESCE(MAX(queue_seq), 0) + 1 FROM orders WHERE business_day = ?4 AND queue_prefix = ?2)),
                  ?4, ?5, ?6, 'waiting', ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22`)
      .bind(o.id, local ? 'A' : 'B', local ? Number(o.queueNo.slice(1)) : null, bizDay, o.source, o.service, o.note,
        o.subtotal, o.discount, o.total, payColumns(o.payMethod).method, o.unpaid || o.payMethod === 'credit' ? null : o.received, op.deviceId, at, o.delivery?.fee ?? 0,
        +o.unpaid, o.pickup?.at ?? null, o.pickup?.name ?? '', o.pickup?.phone ?? '', o.promo, o.slip ?? null, payColumns(o.payMethod).kind),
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
    ...(o.unpaid ? [] : [db.prepare(`INSERT INTO payments (order_id, kind, method, amount, at, business_day) SELECT ?, 'sale', value ->> 'method', value ->> 'amount', ?, ? FROM json_each(?)`)
      .bind(o.id, at, bizDay, JSON.stringify(paymentRows(o)))]),
    ...(o.delivery ? [
      db.prepare(`INSERT INTO deliveries (order_id, day, depart, name, phone, address, map_url, position, pin_lat, pin_lng, sold_meters, pin_meters, pin_note, code)
                  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11, ?12, lower(hex(randomblob(16))))`)
        .bind(o.id, o.delivery.day, o.delivery.depart, o.delivery.name, o.delivery.phone, o.delivery.address, o.delivery.mapUrl, Date.parse(at),
          o.delivery.pin?.lat ?? null, o.delivery.pin?.lng ?? null, o.delivery.meters ?? null, o.delivery.pinNote ?? ''),
    ] : []),
    // ลูกค้าจ่ายเงินแล้ว บิลจึงต้องเข้าเสมอ แม้แต้มถูกใช้จากอีกเครื่องไปก่อน แต้มจะติดลบแทน
    ...(o.member ? [
      db.prepare(`INSERT INTO members (id, phone, name, joined_at, joined_day) VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?)
                  ON CONFLICT (phone) DO UPDATE SET name = excluded.name WHERE members.name = ''`).bind(o.member.phone, o.member.name, at, bizDay),
      db.prepare('UPDATE orders SET member_id = (SELECT id FROM members WHERE phone = ?), points_used = ?, points_earned = ?, points_kind = ? WHERE id = ?')
        .bind(o.member.phone, o.member.used, o.member.earned, o.member.kind, o.id),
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
  id: string; queue_prefix: 'A' | 'B'; queue_seq: number; business_day: string; source: Order['source']; service: Order['service'];
  status: Order['status']; note: string; subtotal: number; discount: number; total: number; pay_method: Order['payMethod']; pay_kind: 'mixed' | 'credit' | null;
  received: number | null; created_at: string; done_at: string | null; cancel_reason: string | null; lines: string;
  points_used: number; points_earned: number; member_phone: string | null; member_name: string | null;
  delivery: string | null; table_id: string | null; table_name: string | null;
  unpaid: number; pickup_at: string | null; pickup_name: string; pickup_phone: string; promo: string; slip_id: string | null; points_kind: PointMode;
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
        FROM order_items i WHERE i.order_id = o.id) AS lines, m.phone member_phone, m.name member_name, t.table_id, t.name table_name,
        CASE WHEN d.order_id IS NOT NULL THEN json_object('day', d.day, 'depart', d.depart, 'name', d.name, 'phone', d.phone, 'address', d.address,
          'mapUrl', d.map_url, 'fee', o.delivery_fee, 'status', d.status, 'reason', d.reason, 'settledAt', d.settled_at, 'position', d.position, 'code', d.code,
          'meters', d.sold_meters, 'pinMeters', d.pin_meters, 'pinNote', d.pin_note, 'loaded', json(iif(d.loaded, 'true', 'false')), 'linkSent', json(iif(d.link_sent, 'true', 'false')),
          'pin', json(CASE WHEN d.pin_lat IS NOT NULL THEN json_object('lat', d.pin_lat, 'lng', d.pin_lng) END)) END AS delivery
      FROM orders o LEFT JOIN members m ON m.id = o.member_id LEFT JOIN order_tables t ON t.order_id = o.id LEFT JOIN deliveries d ON d.order_id = o.id ${tail}`)
    .bind(...binds)
    .all<OrderRow>();
  return results.map((r) => ({
    id: r.id, queueNo: formatQueueNo(r.queue_prefix, r.queue_seq), businessDay: r.business_day, source: r.source, service: r.service,
    status: r.status, lines: JSON.parse(r.lines) as CartLine[], note: r.note, subtotal: r.subtotal, discount: r.discount, total: r.total,
    payMethod: r.pay_kind ?? r.pay_method, received: r.received, createdAt: r.created_at, doneAt: r.done_at, cancelReason: r.cancel_reason,
    member: r.member_phone === null ? null : { phone: r.member_phone, name: r.member_name!, used: r.points_used, earned: r.points_earned, ...(r.points_kind === 'cup' && { kind: 'cup' as const }) },
    table: r.table_id === null ? null : { id: r.table_id, name: r.table_name! },
    ...(r.delivery && { delivery: JSON.parse(r.delivery) as Delivery }),
    ...(r.pickup_at && { pickup: { at: r.pickup_at, name: r.pickup_name, phone: r.pickup_phone } }),
    ...(r.unpaid === 1 && { unpaid: true }), ...(r.slip_id && { slip: r.slip_id }), ...(r.promo && { promo: r.promo }),
  }));
}

/** รวมบิลจัดส่งของวันนี้ทุกใบ บิลเก่าที่ยังส่งไม่สำเร็จ และบิลที่ยังไม่ได้รับเงิน */
export async function getQueue(db: D1Database): Promise<Order[]> {
  const cutoff = (await db.prepare('SELECT day_cutoff FROM settings WHERE id = 1').first<string>('day_cutoff'))!;
  return selectOrders(db, `WHERE o.status = 'waiting' OR (o.status = 'done' AND (o.done_at >= ?1 OR o.unpaid = 1
      OR o.id IN (SELECT order_id FROM deliveries WHERE status <> 'delivered' UNION ALL SELECT order_id FROM deliveries WHERE day >= ?2)))
    ORDER BY o.created_at, o.id`, new Date(Date.now() - 30 * 60000).toISOString(), businessDay(new Date(), cutoff));
}

/** รับเงินของบิลที่เข้าคิวไปก่อน จะกี่ใบก็ได้ กดซ้ำไม่นับซ้ำ total กันยอดเปลี่ยนหลังลูกค้าจ่าย */
export async function settleBills(db: D1Database, args: unknown) {
  const a = z.object({ ids: z.array(id).min(1).max(100), payMethod: z.enum(['cash', 'promptpay', 'mixed']), /** ส่วนที่เป็นเงินสดของการจ่ายผสม */ cash: money.optional(), total: money, ask: id.nullish() }).parse(args);
  const ids = JSON.stringify(a.ids);
  const due = `unpaid = 1 AND status <> 'cancelled' AND id IN (SELECT value FROM json_each(?1))`;
  const { results: bills } = await db.prepare(`SELECT id, total FROM orders WHERE ${due} ORDER BY created_at, id`).bind(ids).all<{ id: string; total: number }>();
  if (bills.length === 0 || bills.reduce((s, b) => s + b.total, 0) !== a.total) throw new Refused('BILLS_CHANGED');
  if (a.payMethod === 'mixed' && (!a.cash || a.cash >= a.total)) throw new Refused('BAD_PAYMENT');
  const paid: (Paid & { id: string })[] = a.payMethod === 'mixed' ? spreadCash(bills, a.cash!) : bills.map((b) => ({ ...b, payMethod: a.payMethod, received: a.payMethod === 'cash' ? b.total : null }));
  const rows = JSON.stringify(paid.map((b) => ({ id: b.id, received: b.received, ...payColumns(b.payMethod), parts: paymentRows(b) })));
  const cutoff = (await db.prepare('SELECT day_cutoff FROM settings WHERE id = 1').first<string>('day_cutoff'))!;
  const now = new Date();
  await db.batch([
    db.prepare(`INSERT INTO payments (order_id, kind, method, amount, at, business_day) SELECT o.id, 'sale', p.value ->> 'method', p.value ->> 'amount', ?2, ?3
        FROM json_each(?1) b JOIN orders o ON o.id = b.value ->> 'id' JOIN json_each(b.value, '$.parts') p WHERE o.unpaid = 1 AND o.status <> 'cancelled' ON CONFLICT DO NOTHING`)
      .bind(rows, now.toISOString(), businessDay(now, cutoff)),
    db.prepare(`UPDATE orders SET unpaid = 0, pay_method = b.value ->> 'method', pay_kind = b.value ->> 'kind', received = b.value ->> 'received',
        slip_id = COALESCE((SELECT id FROM slips WHERE id = ?2), slip_id) FROM json_each(?1) b WHERE orders.id = b.value ->> 'id' AND unpaid = 1 AND status <> 'cancelled'`).bind(rows, a.ask ?? null),
    // จ่ายแล้ว คำขอเช็คบิลของโต๊ะเดียวกันจบไปด้วย ยกเว้นเรียกพนักงาน
    db.prepare(`UPDATE table_asks SET status = 'done' WHERE status = 'open' AND kind <> 'staff' AND table_id IN (SELECT table_id FROM order_tables WHERE order_id IN (SELECT value FROM json_each(?1)))
        AND NOT EXISTS (SELECT 1 FROM orders o JOIN order_tables t ON t.order_id = o.id WHERE t.table_id = table_asks.table_id AND o.unpaid = 1 AND o.status <> 'cancelled')`).bind(ids),
    ...(a.ask ? [db.prepare(`UPDATE table_asks SET status = 'done' WHERE id = ? AND status = 'open'`).bind(a.ask)] : []),
    db.prepare('UPDATE settings SET queue_version = queue_version + 1 WHERE id = 1'),
  ]);
  return { ok: true };
}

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

