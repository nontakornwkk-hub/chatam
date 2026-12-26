import { z } from 'zod';
import type { OpResult } from '../src/domain/api';
import type { CartLine } from '../src/domain/cart';
import { drinkIds } from '../src/domain/drinks';
import { earnedFrom } from '../src/domain/member';
import { formatQueueNo, type OrderStatus, type PayMethod } from '../src/domain/order';
import { isPromptPayId } from '../src/domain/promptpay';
import { type AskKind, type Contact, DEFAULT_PICKUP, type OrderKind, readyAt, SHOP_CODE, type Slot, type TableAsk } from '../src/domain/shop';
import type { CustomerOrder, CustomerState, ShopMenu, TableOrder, TableView } from '../src/domain/table-order';
import { getBootstrap, getImage } from './catalog';
import { type Call, Refused } from './env';
import { followOrder, lineOffer } from './line';
import { customerOf, loginOn } from './line-login';
import { applyOp, phone } from './orders';
import { settingsQuery, type SettingsRow, spotSchema, toSettings } from './settings';
import { ago, linesSchema, OPEN_MS, orderKind, payloadFor, PENDING, priceOrder, slotsOf } from './shop';
import { keepSlip, slipSchema } from './slips';

const id = z.string().min(1).max(64);
const text = z.string().trim().max(200);
const byId = z.object({ id });

/** กันคนที่ได้ลิงก์ไปส่งออเดอร์รัว ๆ ร้านออนไลน์นับทั้งร้าน แล้วจำกัดต่อเบอร์และต่อบัญชี LINE อีกชั้น */
const LIMITS = { table: { open: 5, hourly: 30 }, online: { open: 40, hourly: 80 } };
const MAX_PER_PERSON = 3;
const NO_NAME = 'ลูกค้าออนไลน์';

type Row = {
  id: string; table_id: string; table_name: string; lines: string; note: string; total: number; pay_method: PayMethod;
  status: 'sent' | 'accepted' | 'declined' | 'withdrawn'; reason: string | null; created_at: string; claimed_at: string | null; line_user: string | null;
  kind: OrderKind; slot_at: string | null; slot_day: string | null; slot_time: string | null; pieces: number; contact: string; discount: number; fee: number; promo: string; points_used: number;
};
const bump = (db: D1Database) => db.prepare('UPDATE settings SET queue_version = queue_version + 1 WHERE id = 1');
const get = (db: D1Database, orderId: string) => db.prepare('SELECT * FROM table_orders WHERE id = ?').bind(orderId).first<Row>();

async function tableOf(db: D1Database, code: string) {
  const found = await db.prepare('SELECT t.id, t.name, t.seats FROM table_links l JOIN shop_tables t ON t.id = l.table_id WHERE l.code = ? AND t.archived = 0')
    .bind(code).first<{ id: string; name: string; seats: number }>();
  if (!found) throw new Refused('BAD_LINK');
  return found;
}

// ---- ลูกค้า ----

/** เลือกส่งทีละช่อง ข้อมูลร้านส่วนอื่นต้องไม่หลุดไปถึงลูกค้า */
export async function shopMenu(db: D1Database, args: unknown): Promise<ShopMenu> {
  const { code } = z.object({ code: id }).parse(args);
  const table = code === SHOP_CODE ? null : await tableOf(db, code);
  const { settings, categories, products, optionGroups, options, bestSellers } = await getBootstrap(db);
  const login = loginOn((await settingsQuery(db).first<SettingsRow>())!);
  const pickup = settings.pickup ?? DEFAULT_PICKUP;
  const slots = table ? null : await slotsOf(db, settings);
  const rules = settings.delivery;
  return {
    open: table ? settings.qrOpen !== false : slots!.pickup.length + slots!.delivery.length > 0, shopName: settings.shopName, phone: rules?.phone ?? '', table: table?.name ?? '', seats: table?.seats ?? 0,
    promptpay: isPromptPayId(settings.promptpayId), login, points: settings.points.on ? settings.points : null,
    online: slots && { slots, pickup, fee: rules?.fee ?? 0, freeOver: rules?.freeOver ?? 0, byKm: !!rules?.km && !!settings.map?.shop, banners: settings.banners ?? [], map: settings.map ?? { shop: null } },
    categories, products, optionGroups, options, bestSellers,
  };
}

/** หน้าลูกค้าไม่ถามชื่อและเบอร์แล้ว สองช่องนี้มาจากหน้าที่เปิดค้างไว้ก่อนเปลี่ยนเท่านั้น */
const contactSchema = z.object({ name: z.string().trim().max(60).default(''), phone: phone.or(z.literal('')).default(''), address: z.string().trim().max(300).default(''), pin: spotSchema.nullable().default(null), note: z.string().trim().max(120).default('') });
const orderSchema = z.object({
  code: id, id: z.uuid(), kind: orderKind.default('table'), note: text, total: z.number().int().min(0), lines: linesSchema,
  payMethod: z.enum(['cash', 'promptpay']).default('cash'), slip: slipSchema.nullish(),
  slot: z.object({ day: z.iso.date(), time: z.string().max(5) }).nullish(), contact: contactSchema.nullish(), promo: z.string().trim().max(20).default(''), usePoints: z.boolean().default(false),
});
export async function sendTableOrder(db: D1Database, args: unknown, env: Call) {
  const a = orderSchema.parse(args);
  const online = a.kind !== 'table';
  if (online !== (a.code === SHOP_CODE)) throw new Refused('BAD_LINK');
  const table = online ? null : await tableOf(db, a.code);
  if (await get(db, a.id)) return { ok: true }; // ส่งซ้ำเพราะเน็ตหลุดตอนรอคำตอบ
  const customer = await customerOf(db, env.session);
  const contact = online ? await contactFor(db, customer, contactSchema.parse(a.contact ?? {})) : null;
  // โต๊ะจ่ายตอนเช็คบิล ส่วนจัดส่งต้องโอนก่อนเสมอ
  const transfer = online && a.payMethod === 'promptpay';
  if (online && (!a.slot || (a.kind === 'delivery' && !contact?.address) || (transfer && !a.slip))) throw new Refused('INVALID', 400);
  const priced = await priceOrder(db, env, { kind: a.kind, lines: a.lines, promo: a.promo, usePoints: a.usePoints, pin: contact?.pin ?? null });
  const { settings, lines, total } = priced;
  if (a.kind === 'delivery' && !transfer && total > 0) throw new Refused('INVALID', 400);
  if (!online && settings.qrOpen === false) throw new Refused('CLOSED');
  if (priced.needPin) throw new Refused('NEED_PIN');
  if (priced.far) throw new Refused('TOO_FAR');
  // โอนไปแล้วต้องไม่หาย ร้านเห็นยอดใหม่คู่กับยอดที่ลูกค้าโอน
  if (total !== a.total && !transfer) throw new Refused(online ? 'PRICE_CHANGED' : 'MENU_CHANGED');
  if (transfer && !isPromptPayId(settings.promptpayId)) throw new Refused('NO_PROMPTPAY');
  const pieces = lines.reduce((n, l) => n + l.qty, 0);
  const slot = online ? await findSlot(db, settings, a.kind, a.slot!, pieces, transfer) : null;
  const note = total === a.total ? a.note : `${a.note} (ลูกค้าเห็นยอด ${(a.total / 100).toFixed(2)} บาทตอนโอน)`.trim();

  const n = (await db.prepare(`SELECT COALESCE(SUM(t.created_at > ?1), 0) hourly, COALESCE(SUM(${PENDING.replaceAll('?', '?2')}), 0) open, COALESCE(SUM(((t.phone = ?3 AND ?3 <> '') OR t.line_user = ?6) AND ${PENDING.replaceAll('?', '?2')}), 0) same
      FROM table_orders t WHERE t.table_id = ?4 AND MAX(t.created_at, COALESCE(t.slot_at, t.created_at)) > ?5`)
    .bind(ago(3600_000), ago(OPEN_MS), contact?.phone ?? '', table?.id ?? '', ago(2 * 86400_000), online ? customer?.user_id ?? null : null).first<{ hourly: number; open: number; same: number }>())!;
  const limit = LIMITS[online ? 'online' : 'table'];
  if (n.open >= limit.open || n.hourly >= limit.hourly || n.same >= MAX_PER_PERSON) throw new Refused('TOO_MANY');

  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT INTO table_orders (id, table_id, table_name, lines, note, total, pay_method, created_at, line_user, claimed_at, kind, slot_at, slot_day, slot_time, pieces, contact, phone, discount, fee, promo, points_used)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`)
      .bind(a.id, table?.id ?? '', table?.name ?? '', JSON.stringify(lines), note, total, transfer ? 'promptpay' : 'cash', now, customer?.user_id ?? null, transfer ? now : null,
        a.kind, slot?.at ?? null, slot?.day ?? null, slot?.time ?? null, pieces, JSON.stringify(contact ? { ...contact, meters: priced.meters } : {}), contact?.phone ?? '', priced.discount, priced.fee,
        priced.promo && !priced.promo.problem ? a.promo.toUpperCase() : '', priced.member?.used ?? 0),
    ...(transfer ? [keepSlip(db, a.id, a.slip!, 'SELECT 1 FROM table_orders WHERE id = ?1')] : []),
    bump(db),
  ]);
  if (customer?.alerts) env.later(followOrder(db, env, a.id, customer.user_id, a.kind === 'delivery' ? 'out' : 'done'));
  return { ok: true };
}

/** ชื่อและเบอร์มาจากบัญชี LINE เบอร์ที่รอยืนยันก็ใช้โทรได้ */
async function contactFor(db: D1Database, customer: Awaited<ReturnType<typeof customerOf>>, given: z.infer<typeof contactSchema>) {
  const known = customer?.member_id ? await db.prepare('SELECT phone FROM members WHERE id = ?').bind(customer.member_id).first<string>('phone') : customer?.claim_phone;
  return { ...given, name: given.name || customer?.nick || customer?.name || NO_NAME, phone: given.phone || known || '' };
}

/** รอบที่ลูกค้าเลือก คนที่โอนแล้วไม่ถูกปฏิเสธเพราะรอบเต็มหรือเพิ่งปิดรับระหว่างโอน */
async function findSlot(db: D1Database, settings: ReturnType<typeof toSettings>, kind: OrderKind, wish: { day: string; time: string }, pieces: number, paid: boolean): Promise<Pick<Slot, 'at' | 'day' | 'time'>> {
  const same = (list: Slot[]) => list.find((s) => s.day === wish.day && s.time === wish.time);
  const of = (s: { pickup: Slot[]; delivery: Slot[] }) => same(kind === 'pickup' ? s.pickup : s.delivery);
  const slot = of(await slotsOf(db, settings)) ?? (paid ? of(await slotsOf(db, settings, new Date(Date.now() - 30 * 60_000))) : undefined);
  if (!slot) throw new Refused('SLOT_GONE');
  if (!paid && slot.left < (kind === 'pickup' ? pieces : 1)) throw new Refused('SLOT_FULL');
  return slot;
}

function stateOf(r: Row, bill: OrderStatus | null): CustomerState {
  if (bill) return bill === 'waiting' ? 'making' : bill;
  if (r.status === 'declined' || r.status === 'withdrawn') return r.status;
  if (r.status === 'accepted' || r.claimed_at) return 'checking';
  return (r.slot_at && r.slot_at > r.created_at ? r.slot_at : r.created_at) > ago(OPEN_MS) ? 'checking' : 'expired';
}

type Joined = Row & { bill: OrderStatus | null; unpaid: number | null; done_at: string | null; queue_prefix: 'A' | 'B' | null; queue_seq: number | null; linked: number; track: string | null; ship: string | null; ahead: number; ahead_pieces: number };
/** งานที่อยู่ก่อนหน้าในรอบเดียวกันนับทั้งที่เข้าคิวแล้วและที่รอร้านรับ */
const BEFORE = `FROM table_orders t2 LEFT JOIN orders o2 ON o2.id = t2.id WHERE t.kind = 'pickup' AND t2.kind = 'pickup' AND t2.slot_at = t.slot_at AND t2.created_at < t.created_at
  AND (o2.status = 'waiting' OR (o2.id IS NULL AND t2.status IN ('sent', 'accepted')))`;
async function selectCustomer(db: D1Database, where: string, ...binds: unknown[]): Promise<CustomerOrder[]> {
  const { results } = await db.prepare(`SELECT t.*, o.status bill, o.unpaid, o.done_at, o.queue_prefix, o.queue_seq, d.code track, d.status ship, EXISTS (SELECT 1 FROM line_links WHERE order_id = t.id) linked,
      (SELECT COUNT(*) ${BEFORE}) ahead, (SELECT COALESCE(SUM(t2.pieces), 0) ${BEFORE}) ahead_pieces
      FROM table_orders t LEFT JOIN orders o ON o.id = t.id LEFT JOIN deliveries d ON d.order_id = t.id LEFT JOIN order_tables ot ON ot.order_id = t.id WHERE ${where} ORDER BY t.created_at DESC LIMIT 60`)
    .bind(...binds).all<Joined>();
  const row = (await settingsQuery(db).first<SettingsRow>())!;
  const { pickup = DEFAULT_PICKUP } = toSettings(row);
  return results.map((r) => {
    // ของที่ทำเสร็จแล้วแต่ยังไม่ถึงบ้านยังไม่จบสำหรับลูกค้า
    const state = r.bill === 'done' && r.ship === 'pending' ? 'making' : stateOf(r, r.bill);
    const active = state === 'checking' || state === 'making';
    const waiting = active && r.kind === 'pickup' && r.slot_at !== null;
    return {
      id: r.id, kind: r.kind, table: r.table_name, lines: JSON.parse(r.lines) as CartLine[], note: r.note, discount: r.discount, fee: r.fee, total: r.total, payMethod: r.pay_method, state,
      queueNo: r.queue_prefix && formatQueueNo(r.queue_prefix, r.queue_seq!), reason: r.reason, createdAt: r.created_at, doneAt: r.done_at, paid: r.unpaid === 0, slip: r.claimed_at !== null,
      slot: r.slot_at && r.slot_time ? { time: r.slot_time, at: r.slot_at } : null,
      ahead: waiting ? r.ahead : null, readyAt: waiting ? readyAt({ at: r.slot_at!, pieces: r.ahead_pieces }, Date.now(), pickup.pieceMin).toISOString() : null, track: r.track,
      line: active ? lineOffer(row, r.kind === 'delivery' ? 'out' : 'done', r.linked === 1) : null,
    };
  });
}

const idList = z.array(z.uuid()).max(20);
/** รหัสออเดอร์สุ่มจากมือถือลูกค้า คนอื่นเดาไม่ได้ จึงใช้แทนการล็อกอิน */
export const customerOrders = (db: D1Database, args: unknown) => selectCustomer(db, 't.id IN (SELECT value FROM json_each(?))', JSON.stringify(z.object({ ids: idList }).parse(args).ids));

/** แนบสลิปแล้วจะยกเลิกเองไม่ได้ เพราะร้านอาจได้รับเงินไปแล้ว */
export async function withdrawTableOrder(db: D1Database, args: unknown) {
  const { meta } = await db.prepare(`UPDATE table_orders SET status = 'withdrawn' WHERE id = ? AND status = 'sent' AND claimed_at IS NULL`).bind(byId.parse(args).id).run();
  if (!meta.changes) throw new Refused('NOT_OPEN');
  await bump(db).run();
  return { ok: true };
}

/** บิลที่รับแล้วและยังไม่จ่ายของโต๊ะนี้ */
const dueOf = async (db: D1Database, tableId: string) => (await db.prepare(`SELECT o.id, o.total, o.points_earned earned, o.member_id member FROM orders o JOIN order_tables t ON t.order_id = o.id
    WHERE t.table_id = ? AND o.unpaid = 1 AND o.status <> 'cancelled' ORDER BY o.created_at`).bind(tableId).all<{ id: string; total: number; earned: number; member: string | null }>()).results;

/** ทุกคนที่สแกน QR ของโต๊ะเห็นยอดเดียวกัน บิลที่จ่ายแล้วเห็นเฉพาะเครื่องที่สั่ง */
export async function tableView(db: D1Database, args: unknown, env: Call): Promise<TableView> {
  const a = z.object({ code: id, ids: idList }).parse(args);
  const table = await tableOf(db, a.code);
  const [due, orders, asks, last, customer, row] = await Promise.all([
    dueOf(db, table.id),
    selectCustomer(db, `t.kind = 'table' AND ((ot.table_id = ?1 AND o.unpaid = 1 AND o.status <> 'cancelled') OR (t.table_id = ?1 AND ${PENDING.replaceAll('?', '?2')}) OR (t.table_id = ?1 AND t.id IN (SELECT value FROM json_each(?3))))`, table.id, ago(OPEN_MS), JSON.stringify(a.ids)),
    db.prepare(`SELECT kind FROM table_asks WHERE table_id = ? AND status = 'open'`).bind(table.id).all<{ kind: AskKind }>(),
    db.prepare(`SELECT status, bills FROM table_asks WHERE table_id = ? AND kind = 'slip' ORDER BY at DESC LIMIT 1`).bind(table.id).first<{ status: string; bills: string }>(),
    customerOf(db, env.session),
    settingsQuery(db).first<SettingsRow>(),
  ]);
  const total = due.reduce((s, b) => s + b.total, 0);
  return {
    orders, total, earned: due.reduce((s, b) => s + (customer?.member_id && b.member === customer.member_id ? b.earned : 0), 0), payload: payloadFor(toSettings(row!), total),
    asks: asks.results.map((r) => r.kind), refused: last?.status === 'refused' && (JSON.parse(last.bills) as string[]).some((b) => due.some((d) => d.id === b)),
  };
}

/** เรียกพนักงาน ขอเช็คบิล หรือส่งสลิปของบิลที่ลูกค้าเห็น คำขอเดิมที่ยังค้างไม่ซ้ำ */
export async function askTable(db: D1Database, args: unknown) {
  const a = z.object({ code: id, id: z.uuid(), kind: z.enum(['staff', 'bill', 'counter', 'slip']), bills: z.array(id).max(60).default([]), slip: slipSchema.nullish() }).parse(args);
  const table = await tableOf(db, a.code);
  if (await db.prepare('SELECT 1 x FROM table_asks WHERE id = ?').bind(a.id).first()) return { ok: true };
  const due = await dueOf(db, table.id);
  // บิลที่เพิ่งเข้ามาหลังลูกค้าโอนไม่นับรวมในสลิปนี้
  const bills = a.kind === 'staff' ? [] : a.kind === 'slip' ? due.filter((b) => a.bills.includes(b.id)) : due;
  if (a.kind !== 'staff' && bills.length === 0) throw new Refused('NOTHING_DUE');
  if (a.kind === 'slip' && !a.slip) throw new Refused('INVALID', 400);
  const recent = await db.prepare('SELECT COUNT(*) n FROM table_asks WHERE table_id = ? AND at > ?').bind(table.id, ago(3600_000)).first<number>('n');
  if (recent! >= 30) throw new Refused('TOO_MANY');
  const [asked] = await db.batch([
    db.prepare('INSERT INTO table_asks (id, table_id, table_name, kind, bills, total, at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(a.id, table.id, table.name, a.kind, JSON.stringify(bills.map((b) => b.id)), bills.reduce((s, b) => s + b.total, 0), new Date().toISOString()),
    ...(a.kind === 'slip' ? [keepSlip(db, a.id, a.slip!, 'SELECT 1 FROM table_asks WHERE id = ?1')] : []),
    bump(db),
  ]);
  if (a.kind === 'slip' && !asked!.meta.changes) throw new Refused('SLIP_WAITING');
  return { ok: true };
}

/** เฉพาะรูปของเมนูที่ยังขายอยู่ */
export async function shopImage(db: D1Database, imageId: string): Promise<Response | null> {
  const used = await db.prepare('SELECT 1 x FROM products WHERE image_id = ? AND archived = 0').bind(imageId).first();
  return used ? getImage(db, imageId) : null;
}

// ---- เจ้าของร้าน ----

/** รหัส QR ของทุกโต๊ะ โต๊ะที่ยังไม่มีจะได้รหัสตอนนี้ */
export async function tableLinks(db: D1Database): Promise<{ tableId: string; code: string }[]> {
  const [, links] = await db.batch<{ tableId: string; code: string }>([
    db.prepare(`INSERT INTO table_links (table_id, code) SELECT id, lower(hex(randomblob(8))) FROM shop_tables WHERE archived = 0 ON CONFLICT DO NOTHING`),
    db.prepare('SELECT l.table_id tableId, l.code FROM table_links l JOIN shop_tables t ON t.id = l.table_id WHERE t.archived = 0'),
  ]);
  return links!.results;
}
export async function renewTableLink(db: D1Database, args: unknown) {
  await db.prepare('UPDATE table_links SET code = lower(hex(randomblob(8))) WHERE table_id = ?').bind(z.object({ tableId: id }).parse(args).tableId).run();
  return tableLinks(db);
}

/** รวมออเดอร์ที่กดรับแล้วแต่บิลยังไม่เกิดเพราะระบบสะดุดกลางทาง กดรับซ้ำได้ */
export async function listTableOrders(db: D1Database): Promise<TableOrder[]> {
  const { results } = await db.prepare(`SELECT t.*, c.name line_name, c.picture line_picture, c.member_id IS NULL AND EXISTS (SELECT 1 FROM members WHERE phone = c.claim_phone) waiting
      FROM table_orders t LEFT JOIN line_customers c ON c.user_id = t.line_user WHERE ${PENDING} ORDER BY t.created_at`).bind(ago(OPEN_MS)).all<Row & { line_name: string | null; line_picture: string; waiting: number }>();
  return results.map((r) => ({
    id: r.id, kind: r.kind, table: { id: r.table_id, name: r.table_name }, lines: JSON.parse(r.lines) as CartLine[], note: r.note, discount: r.discount, fee: r.fee, total: r.total,
    payMethod: r.pay_method, claimed: r.claimed_at !== null, createdAt: r.created_at, promo: r.promo, pointsUsed: r.points_used,
    contact: r.kind === 'table' ? null : JSON.parse(r.contact) as Contact, slot: r.slot_at && r.slot_day && r.slot_time ? { day: r.slot_day, time: r.slot_time, at: r.slot_at } : null,
    customer: r.line_name === null ? null : { name: r.line_name, picture: r.line_picture, waiting: r.waiting === 1 },
  }));
}

export async function listTableAsks(db: D1Database): Promise<TableAsk[]> {
  const { results } = await db.prepare(`SELECT * FROM table_asks WHERE status = 'open' ORDER BY at`).all<{ id: string; table_id: string; table_name: string; kind: AskKind; bills: string; total: number; at: string }>();
  return results.map((r) => ({ id: r.id, table: { id: r.table_id, name: r.table_name }, kind: r.kind, bills: JSON.parse(r.bills) as string[], total: r.total, at: r.at }));
}
/** refused คือเช็กแล้วยังไม่เห็นเงิน ลูกค้าจะเห็นว่าต้องส่งใหม่ */
export async function closeTableAsk(db: D1Database, args: unknown) {
  const a = byId.extend({ refused: z.boolean().default(false) }).parse(args);
  await db.batch([db.prepare(`UPDATE table_asks SET status = ? WHERE id = ? AND status = 'open'`).bind(a.refused ? 'refused' : 'done', a.id), bump(db)]);
  return { ok: true };
}

/** สมาชิกของลูกค้าที่ล็อกอิน แต้มคิดจากค่าสินค้าที่จ่ายเหมือนบิลหน้าร้าน */
async function memberFor(db: D1Database, r: Row, lines: CartLine[]) {
  if (!r.line_user) return null;
  const { settings, ...menu } = await getBootstrap(db);
  const m = await db.prepare('SELECT m.phone, m.name FROM line_customers c JOIN members m ON m.id = c.member_id WHERE c.user_id = ?').bind(r.line_user).first<{ phone: string; name: string }>();
  if (!m || (!settings.points.on && !r.points_used)) return null;
  return { ...m, used: r.points_used, earned: settings.points.on ? earnedFrom(settings.points, lines, r.total - r.fee, drinkIds(menu), r.points_used > 0) : 0, kind: settings.points.mode ?? 'baht' };
}

/** บิลและเลขคิวเกิดตอนนี้ กดซ้ำหรือกดจากสองเครื่องได้บิลเดียว แนบสลิปมาคือเจ้าของเช็กเงินแล้ว นอกนั้นรับเงินทีหลัง */
export async function acceptTableOrder(db: D1Database, args: unknown): Promise<OpResult> {
  const a = z.object({ id, deviceId: id }).parse(args);
  await db.prepare(`UPDATE table_orders SET status = 'accepted' WHERE id = ? AND status = 'sent'`).bind(a.id).run();
  const r = await get(db, a.id);
  if (r?.status !== 'accepted') throw new Refused('NOT_OPEN');
  const lines = JSON.parse(r.lines) as CartLine[];
  const [member, contact, paid] = [await memberFor(db, r, lines), JSON.parse(r.contact) as Contact, r.claimed_at !== null];
  return applyOp(db, {
    op: {
      opId: `accept-${r.id}`, at: new Date().toISOString(), kind: 'create_order', deviceId: a.deviceId,
      order: {
        id: r.id, queueNo: '', source: r.kind === 'table' ? 'table' : 'online', service: r.kind === 'table' ? 'dine_in' : r.kind === 'pickup' ? 'takeaway' : 'delivery',
        lines, note: r.note, subtotal: r.total + r.discount - r.fee, discount: r.discount, total: r.total, promo: r.promo,
        payMethod: r.pay_method, received: null, unpaid: !paid, slip: paid ? r.id : null, member, table: r.kind === 'table' ? { id: r.table_id, name: r.table_name } : null,
        ...(r.kind === 'pickup' && { pickup: { at: r.slot_at, name: contact.name, phone: contact.phone } }),
        ...(r.kind === 'delivery' && { delivery: { day: r.slot_day, depart: r.slot_time, name: contact.name, phone: contact.phone, address: contact.address, mapUrl: '', fee: r.fee, pin: contact.pin, meters: contact.meters, pinNote: contact.note } }),
      },
    },
  });
}

export async function declineTableOrder(db: D1Database, args: unknown) {
  const a = z.object({ id, reason: text.min(1) }).parse(args);
  const { meta } = await db.prepare(`UPDATE table_orders SET status = 'declined', reason = ? WHERE id = ? AND status = 'sent'`).bind(a.reason, a.id).run();
  if (!meta.changes) throw new Refused('NOT_OPEN');
  await bump(db).run();
  return { ok: true };
}

/** บิลจริงอยู่ใน orders แล้ว ส่วนที่แนบสลิปแต่ยังไม่มีใครตัดสินเก็บไว้ */
export async function clearTableOrders(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`DELETE FROM table_orders WHERE created_at < ? AND NOT (status = 'sent' AND claimed_at IS NOT NULL)`).bind(ago(7 * 86400_000)),
    db.prepare('DELETE FROM table_asks WHERE at < ?').bind(ago(7 * 86400_000)),
  ]);
}
