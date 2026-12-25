import { z } from 'zod';
import type { OpResult } from '../src/domain/api';
import { type CartLine, lineTotal } from '../src/domain/cart';
import { formatQueueNo, type OrderStatus, type PayMethod } from '../src/domain/order';
import { isPromptPayId, promptPayPayload } from '../src/domain/promptpay';
import { type CustomerOrder, type CustomerState, linesFrom, MAX_LINES, MAX_QTY, type ShopMenu, type TableOrder } from '../src/domain/table-order';
import { getBootstrap, getImage } from './catalog';
import { type Call, Refused } from './env';
import { followOrder, lineOffer } from './line';
import { customerOf, loginOn } from './line-login';
import { applyOp } from './orders';
import { settingsQuery, type SettingsRow } from './settings';

const id = z.string().min(1).max(64);
const text = z.string().trim().max(200);
const payMethod = z.enum(['cash', 'promptpay']);
const byId = z.object({ id });

/** ออเดอร์ที่ลูกค้าทิ้งไว้ไม่จ่ายหายจากจอร้านเอง แต่ที่แจ้งโอนแล้วอยู่จนกว่าเจ้าของจะตัดสิน */
const OPEN_MS = 3 * 3600_000;
/** กันคนที่ได้ QR ไปส่งออเดอร์รัว ๆ */
const MAX_OPEN = 5;
const MAX_HOURLY = 30;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

type Row = {
  id: string; table_id: string; table_name: string; lines: string; note: string; total: number; pay_method: PayMethod;
  status: 'sent' | 'accepted' | 'declined' | 'withdrawn'; reason: string | null; created_at: string; claimed_at: string | null; line_user: string | null;
};
const bump = (db: D1Database) => db.prepare('UPDATE settings SET queue_version = queue_version + 1 WHERE id = 1');
const get = (db: D1Database, orderId: string) => db.prepare('SELECT * FROM table_orders WHERE id = ?').bind(orderId).first<Row>();

async function tableOf(db: D1Database, code: string) {
  const found = await db.prepare('SELECT t.id, t.name FROM table_links l JOIN shop_tables t ON t.id = l.table_id WHERE l.code = ? AND t.archived = 0')
    .bind(code).first<{ id: string; name: string }>();
  if (!found) throw new Refused('BAD_LINK');
  return found;
}

// ---- ลูกค้า ----

/** เลือกส่งทีละช่อง ข้อมูลร้านส่วนอื่นต้องไม่หลุดไปถึงลูกค้า */
export async function shopMenu(db: D1Database, args: unknown): Promise<ShopMenu> {
  const table = await tableOf(db, z.object({ code: id }).parse(args).code);
  const { settings, categories, products, optionGroups, options, bestSellers } = await getBootstrap(db);
  const login = loginOn((await settingsQuery(db).first<SettingsRow>())!);
  return { open: settings.qrOpen !== false, shopName: settings.shopName, table: table.name, promptpay: isPromptPayId(settings.promptpayId), login, points: settings.points.on ? settings.points : null, categories, products, optionGroups, options, bestSellers };
}

const orderSchema = z.object({
  code: id, id: z.uuid(), note: text, payMethod, total: z.number().int().min(0),
  lines: z.array(z.object({ productId: id, optionIds: z.array(id).max(60).refine((v) => new Set(v).size === v.length), qty: z.number().int().min(1).max(MAX_QTY), note: text })).min(1).max(MAX_LINES),
});
export async function sendTableOrder(db: D1Database, args: unknown, env: Call) {
  const a = orderSchema.parse(args);
  const table = await tableOf(db, a.code);
  if (await get(db, a.id)) return { ok: true }; // ส่งซ้ำเพราะเน็ตหลุดตอนรอคำตอบ
  const { settings, ...menu } = await getBootstrap(db);
  if (settings.qrOpen === false) throw new Refused('CLOSED');
  const lines = linesFrom(menu, a.lines);
  const total = lines?.reduce((s, l) => s + lineTotal(l), 0);
  if (!lines || total !== a.total) throw new Refused('MENU_CHANGED');
  if (a.payMethod === 'promptpay' && (total === 0 || !isPromptPayId(settings.promptpayId))) throw new Refused('NO_PROMPTPAY');
  const n = await db.prepare(`SELECT COUNT(*) hourly, COALESCE(SUM(status = 'sent'), 0) open FROM table_orders WHERE table_id = ? AND created_at > ?`)
    .bind(table.id, ago(3600_000)).first<{ hourly: number; open: number }>();
  if (n!.open >= MAX_OPEN || n!.hourly >= MAX_HOURLY) throw new Refused('TOO_MANY');
  const customer = await customerOf(db, env.session);
  await db.batch([
    db.prepare(`INSERT INTO table_orders (id, table_id, table_name, lines, note, total, pay_method, created_at, line_user) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO NOTHING`).bind(a.id, table.id, table.name, JSON.stringify(lines), a.note, total, a.payMethod, new Date().toISOString(), customer?.user_id ?? null),
    bump(db),
  ]);
  if (customer) env.later(followOrder(db, env, a.id, customer.user_id));
  return { ok: true };
}

function stateOf(r: Row, bill: OrderStatus | null): CustomerState {
  if (bill) return bill === 'waiting' ? 'making' : bill;
  if (r.status === 'declined' || r.status === 'withdrawn') return r.status;
  if (r.status === 'accepted' || r.claimed_at) return 'checking';
  return r.created_at > ago(OPEN_MS) ? 'pay' : 'expired';
}

/** รหัสออเดอร์สุ่มจากมือถือลูกค้า คนอื่นเดาไม่ได้ จึงใช้แทนการล็อกอิน */
export async function customerOrders(db: D1Database, args: unknown): Promise<CustomerOrder[]> {
  const { ids } = z.object({ ids: z.array(z.uuid()).max(20) }).parse(args);
  const { results } = await db.prepare(`SELECT t.*, o.status bill, o.queue_prefix, o.queue_seq, EXISTS (SELECT 1 FROM line_links WHERE order_id = t.id) linked
      FROM table_orders t LEFT JOIN orders o ON o.id = t.id WHERE t.id IN (SELECT value FROM json_each(?)) ORDER BY t.created_at DESC`)
    .bind(JSON.stringify(ids)).all<Row & { bill: OrderStatus | null; queue_prefix: 'A' | 'B' | null; queue_seq: number | null; linked: number }>();
  const settings = (await settingsQuery(db).first<SettingsRow>())!;
  const promptpay = settings.promptpay_id;
  return results.map((r) => {
    const state = stateOf(r, r.bill);
    return {
      id: r.id, table: r.table_name, lines: JSON.parse(r.lines) as CartLine[], note: r.note, total: r.total, payMethod: r.pay_method, state,
      queueNo: r.queue_prefix && formatQueueNo(r.queue_prefix, r.queue_seq!), reason: r.reason,
      payload: state === 'pay' && r.pay_method === 'promptpay' && isPromptPayId(promptpay) ? promptPayPayload(promptpay, r.total) : null,
      line: state === 'pay' || state === 'checking' || state === 'making' ? lineOffer(settings, 'done', r.linked === 1) : null,
    };
  });
}

export async function claimPaid(db: D1Database, args: unknown) {
  const { meta } = await db.prepare(`UPDATE table_orders SET claimed_at = ? WHERE id = ? AND status = 'sent' AND pay_method = 'promptpay' AND claimed_at IS NULL`)
    .bind(new Date().toISOString(), byId.parse(args).id).run();
  if (meta.changes) await bump(db).run();
  return { ok: true };
}

/** แจ้งโอนแล้วจะยกเลิกเองไม่ได้ เพราะร้านอาจได้รับเงินไปแล้ว */
export async function withdrawTableOrder(db: D1Database, args: unknown) {
  const { meta } = await db.prepare(`UPDATE table_orders SET status = 'withdrawn' WHERE id = ? AND status = 'sent' AND claimed_at IS NULL`).bind(byId.parse(args).id).run();
  if (!meta.changes) throw new Refused('NOT_OPEN');
  await bump(db).run();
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
      FROM table_orders t LEFT JOIN line_customers c ON c.user_id = t.line_user WHERE (t.status = 'sent' AND (t.claimed_at IS NOT NULL OR t.created_at > ?))
      OR (t.status = 'accepted' AND t.id NOT IN (SELECT id FROM orders)) ORDER BY t.created_at`).bind(ago(OPEN_MS)).all<Row & { line_name: string | null; line_picture: string; waiting: number }>();
  return results.map((r) => ({
    id: r.id, table: { id: r.table_id, name: r.table_name }, lines: JSON.parse(r.lines) as CartLine[], note: r.note, total: r.total,
    payMethod: r.pay_method, claimed: r.claimed_at !== null, createdAt: r.created_at,
    customer: r.line_name === null ? null : { name: r.line_name, picture: r.line_picture, waiting: r.waiting === 1 },
  }));
}

/** สมาชิกของลูกค้าที่ล็อกอิน แต้มคิดจากเงินที่จ่ายเหมือนบิลหน้าร้าน */
async function memberFor(db: D1Database, r: Row) {
  const s = (await settingsQuery(db).first<SettingsRow>())!;
  if (!r.line_user || s.points_on !== 1) return null;
  const m = await db.prepare('SELECT m.phone, m.name FROM line_customers c JOIN members m ON m.id = c.member_id WHERE c.user_id = ?').bind(r.line_user).first<{ phone: string; name: string }>();
  return m && { ...m, used: 0, earned: Math.floor(r.total / s.points_earn_per) };
}

/** ได้รับเงินแล้ว บิลและเลขคิวเกิดตอนนี้ กดซ้ำหรือกดจากสองเครื่องได้บิลเดียว */
export async function acceptTableOrder(db: D1Database, args: unknown): Promise<OpResult> {
  const a = z.object({ id, payMethod, deviceId: id }).parse(args);
  await db.prepare(`UPDATE table_orders SET status = 'accepted' WHERE id = ? AND status = 'sent'`).bind(a.id).run();
  const r = await get(db, a.id);
  if (r?.status !== 'accepted') throw new Refused('NOT_OPEN');
  const member = await memberFor(db, r);
  return applyOp(db, {
    op: {
      opId: `accept-${r.id}`, at: new Date().toISOString(), kind: 'create_order', deviceId: a.deviceId,
      order: {
        id: r.id, queueNo: '', source: 'table', service: 'dine_in', lines: JSON.parse(r.lines) as CartLine[], note: r.note, subtotal: r.total, discount: 0, total: r.total,
        payMethod: a.payMethod, received: a.payMethod === 'cash' ? r.total : null, member, table: { id: r.table_id, name: r.table_name },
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

/** บิลจริงอยู่ใน orders แล้ว ส่วนที่แจ้งโอนแต่ยังไม่มีใครตัดสินเก็บไว้ */
export async function clearTableOrders(db: D1Database): Promise<void> {
  await db.prepare(`DELETE FROM table_orders WHERE created_at < ? AND NOT (status = 'sent' AND claimed_at IS NOT NULL)`).bind(ago(7 * 86400_000)).run();
}
