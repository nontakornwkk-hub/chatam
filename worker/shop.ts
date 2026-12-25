import { z } from 'zod';
import type { Catalog, Settings } from '../src/domain/api';
import { businessDay } from '../src/domain/business-day';
import type { CartLine } from '../src/domain/cart';
import { departAt, NO_DELIVERY, runsOn, type Spot } from '../src/domain/delivery';
import { feeFor } from '../src/domain/delivery-fee';
import { drinkIds } from '../src/domain/drinks';
import type { PastBill } from '../src/domain/line';
import { type OrderMember, priceSale } from '../src/domain/member';
import { isPromptPayId, promptPayPayload } from '../src/domain/promptpay';
import { roughLeft } from '../src/domain/route';
import { checkPromo, DEFAULT_PICKUP, type OrderKind, type Quote, type Slot, type Slots, slotTimes } from '../src/domain/shop';
import { linesFrom, MAX_LINES, MAX_QTY } from '../src/domain/table-order';
import { getBootstrap } from './catalog';
import { type Call, type Env, Refused } from './env';
import { customerOf } from './line-login';
import { POINTS } from './members';
import { selectOrders } from './orders';
import { roadMeters } from './route';
import { settingsQuery, type SettingsRow, spotSchema, toSettings } from './settings';

const id = z.string().min(1).max(64);
const text = z.string().trim().max(200);
export const linesSchema = z.array(z.object({ productId: id, optionIds: z.array(id).max(60).refine((v) => new Set(v).size === v.length), qty: z.number().int().min(1).max(MAX_QTY), note: text })).min(1).max(MAX_LINES);
export const orderKind = z.enum(['table', 'pickup', 'delivery']);

const DAY_MS = 86400_000;
/** ออเดอร์ที่ลูกค้าทิ้งไว้ไม่มีใครรับหายจากจอร้านเอง ที่แนบสลิปแล้วอยู่จนกว่าเจ้าของจะตัดสิน */
export const OPEN_MS = 3 * 3600_000;
export const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
/** ออเดอร์ t ที่ยังรอเจ้าของ หรือกดรับแล้วแต่บิลยังไม่เกิด ต้องแทนค่า ? ด้วยเวลา OPEN_MS ก่อน */
export const PENDING = `((t.status = 'sent' AND (t.claimed_at IS NOT NULL OR MAX(t.created_at, COALESCE(t.slot_at, t.created_at)) > ?)) OR (t.status = 'accepted' AND t.id NOT IN (SELECT id FROM orders)))`;

const settingsOf = async (db: D1Database) => toSettings((await settingsQuery(db).first<SettingsRow>())!);
const nextDay = (day: string) => new Date(Date.parse(day) + DAY_MS).toISOString().slice(0, 10);

/** รอบที่ยังสั่งได้ ถ้าวันนี้หมดแล้วเป็นของพรุ่งนี้ */
export async function slotsOf(db: D1Database, settings: Settings, now = new Date()): Promise<Slots> {
  const cutoff = settings.dayCutoff;
  const [pickup, rules, today] = [settings.pickup ?? DEFAULT_PICKUP, settings.delivery ?? NO_DELIVERY, businessDay(now, cutoff)];
  const days = [today, nextDay(today)];
  const pending = ago(OPEN_MS);
  const [taken, sent, booked, asked, rows] = await db.batch<{ at: string; depart: string; day: string; n: number; pieces: number; waiting: number; ahead: number; gone: number }>([
    db.prepare(`SELECT o.pickup_at at, SUM(i.qty) pieces, COUNT(DISTINCT CASE WHEN o.status = 'waiting' THEN o.id END) waiting, SUM(CASE WHEN o.status = 'waiting' THEN i.qty ELSE 0 END) ahead
        FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.pickup_at > ? AND o.status <> 'cancelled' GROUP BY o.pickup_at`).bind(ago(DAY_MS)),
    db.prepare(`SELECT t.slot_at at, SUM(t.pieces) pieces, COUNT(*) waiting FROM table_orders t WHERE t.kind = 'pickup' AND t.slot_at > ? AND ${PENDING} GROUP BY t.slot_at`).bind(ago(DAY_MS), pending),
    db.prepare(`SELECT d.day, d.depart, COUNT(*) n FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.day IN (?, ?) AND o.status <> 'cancelled' GROUP BY d.day, d.depart`).bind(...days),
    db.prepare(`SELECT t.slot_day day, t.slot_time depart, COUNT(*) n FROM table_orders t WHERE t.kind = 'delivery' AND t.slot_day IN (?, ?) AND ${PENDING} GROUP BY t.slot_day, t.slot_time`).bind(...days, pending),
    db.prepare('SELECT day, depart, departed_at IS NOT NULL gone FROM delivery_rounds WHERE day IN (?, ?)').bind(...days),
  ]);
  const pickupOn = (day: string): Slot[] => slotTimes(pickup, day, cutoff).filter((s) => s.at > now).map((s) => {
    const at = s.at.toISOString();
    const [a, b] = [taken!.results.find((r) => r.at === at), sent!.results.find((r) => r.at === at)];
    return { time: s.time, day, at, left: Math.max(0, pickup.capacity - (a?.pieces ?? 0) - (b?.pieces ?? 0)), orders: (a?.waiting ?? 0) + (b?.waiting ?? 0), pieces: (a?.ahead ?? 0) + (b?.pieces ?? 0) };
  });
  const deliveryOn = (day: string): Slot[] => {
    const extra = rows!.results.filter((r) => r.day === day);
    const times = [...new Set([...(runsOn(rules, day) ? rules.times : []), ...extra.map((r) => r.depart)])].filter((t) => !extra.some((r) => r.depart === t && r.gone));
    return times.map((time) => ({ time, at: departAt(day, time, cutoff) }))
      .filter((s) => s.at.getTime() - (rules.closeMin ?? 0) * 60_000 > now.getTime()).sort((a, b) => a.at.getTime() - b.at.getTime())
      .map(({ time, at }) => {
        const n = [...booked!.results, ...asked!.results].filter((r) => r.day === day && r.depart === time).reduce((s, r) => s + r.n, 0);
        return { time, day, at: at.toISOString(), left: Math.max(0, rules.capacity - n), orders: n, pieces: 0 };
      });
  };
  const first = (of: (day: string) => Slot[]) => { const list = of(days[0]!); return list.length > 0 ? list : of(days[1]!); };
  return { now: now.toISOString(), pickup: first(pickupOn), delivery: pickup.ship ? first(deliveryOn) : [] };
}
export const shopSlots = async (db: D1Database) => slotsOf(db, await settingsOf(db));

/** วัดหมุดจากลูกค้าได้วันละเท่านี้ ที่เหลือเก็บไว้ให้งานส่งจริง */
const MAX_NEW_PINS = 300;
/** ระยะถนนจากร้าน จำไว้เพื่อให้ราคาตอนดูกับตอนสั่งตรงกัน วัดไม่ได้ใช้ระยะคร่าว ๆ */
async function metersTo(env: Env, shop: Spot, pin: Spot): Promise<number> {
  const db = env.DB;
  const key = [shop.lat, shop.lng, pin.lat, pin.lng].map((v) => v.toFixed(4)).join(',');
  const known = await db.prepare('SELECT meters FROM road_cache WHERE key = ?').bind(key).first<number>('meters');
  if (known !== null) return known;
  const today = (await db.prepare('SELECT COUNT(*) n FROM road_cache WHERE at > ?').bind(ago(DAY_MS)).first<number>('n'))!;
  const meters = Math.round((today < MAX_NEW_PINS ? await roadMeters(env, shop, pin).catch(() => null) : null) ?? roughLeft(shop, pin).meters);
  if (today < MAX_NEW_PINS) await db.prepare('INSERT INTO road_cache (key, meters, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(key, meters, new Date().toISOString()).run();
  return meters;
}
export const forgetRoads = (db: D1Database) => db.prepare('DELETE FROM road_cache WHERE at < ?').bind(ago(90 * DAY_MS));

/** สมาชิกที่ล็อกอินอยู่ แต้มหักส่วนที่ใช้ในออเดอร์ที่ร้านยังไม่ได้รับ */
export async function memberOf(db: D1Database, session: string | undefined) {
  const c = await customerOf(db, session);
  const m = c?.member_id ? await db.prepare(`SELECT m.phone, m.name, (SELECT ${POINTS} FROM orders o WHERE o.member_id = m.id AND o.status <> 'cancelled')
      - (SELECT COALESCE(SUM(t.points_used), 0) FROM table_orders t WHERE t.line_user = ?1 AND ${PENDING}) balance FROM members m WHERE m.id = ?3`)
    .bind(c.user_id, ago(OPEN_MS), c.member_id).first<{ phone: string; name: string; balance: number }>() : null;
  return { customer: c, member: m };
}

type Wish = { kind: OrderKind; lines: z.infer<typeof linesSchema>; promo: string; usePoints: boolean; pin: Spot | null };
export type Priced = Omit<Quote, 'payload'> & { settings: Settings; lines: CartLine[]; member: OrderMember | null };
/** ราคาจริงคิดที่นี่ที่เดียว ทั้งตอนดูยอดและตอนสั่ง */
export async function priceOrder(db: D1Database, env: Call, w: Wish): Promise<Priced> {
  const { settings, ...menu } = await getBootstrap(db);
  const lines = linesFrom(menu, w.lines);
  if (!lines) throw new Refused('MENU_CHANGED');
  const online = w.kind !== 'table';
  const drinks = drinkIds(menu as Pick<Catalog, 'categories' | 'products'>);
  const { member } = online ? await memberOf(db, env.session) : { member: null };
  const code = online ? w.promo.trim().toUpperCase() : '';
  const used = code ? (await db.prepare(`SELECT (SELECT COUNT(*) FROM orders WHERE promo = ?1 AND status <> 'cancelled') + (SELECT COUNT(*) FROM table_orders t WHERE t.promo = ?1 AND ${PENDING.replaceAll('?', '?2')}) n`)
    .bind(code, ago(OPEN_MS)).first<number>('n'))! : 0;
  const plain = lines.reduce((s, l) => s + (l.unitPrice + l.options.reduce((n, o) => n + o.priceDelta, 0)) * l.qty, 0);
  const found = code ? checkPromo(settings.promos ?? [], code, plain, businessDay(new Date(), settings.dayCutoff), used) : null;
  const discount = found?.promo && !found.problem ? { kind: found.promo.kind, value: found.promo.value } : null;
  const bill = { lines, discount, member: member && { phone: member.phone, name: member.name, balance: member.balance } };
  const before = priceSale({ ...bill, usePoints: false }, settings.points, drinks);
  const sale = priceSale({ ...bill, usePoints: w.usePoints }, settings.points, drinks);

  const [rules, shop] = [settings.delivery ?? NO_DELIVERY, settings.map?.shop ?? null];
  const byKm = w.kind === 'delivery' && !!rules.km && !!shop;
  const meters = byKm && w.pin ? await metersTo(env, shop, w.pin) : null;
  const ship = w.kind === 'delivery' ? feeFor(rules, sale.total, meters) : { fee: 0, far: false };
  return {
    settings, lines, member: sale.member, subtotal: sale.subtotal, discount: sale.discount, fee: ship.fee, total: sale.total + ship.fee,
    promo: found && { amount: before.discount, problem: found.problem }, reward: sale.discount - before.discount, earned: sale.member?.earned ?? 0,
    meters, far: ship.far, needPin: byKm && !w.pin,
  };
}
export const payloadFor = (settings: Pick<Settings, 'promptpayId'>, total: number) => (total > 0 && isPromptPayId(settings.promptpayId) ? promptPayPayload(settings.promptpayId, total) : null);

const quoteSchema = z.object({ kind: orderKind, lines: linesSchema, promo: z.string().trim().max(20).default(''), usePoints: z.boolean().default(false), pin: spotSchema.nullable().default(null) });
export async function quoteOrder(db: D1Database, args: unknown, env: Call): Promise<Quote> {
  const { settings, subtotal, discount, fee, total, promo, reward, earned, meters, far, needPin } = await priceOrder(db, env, quoteSchema.parse(args));
  return { subtotal, discount, fee, total, promo, reward, earned, meters, far, needPin, payload: needPin || far ? null : payloadFor(settings, total) };
}

/** บิลเก่าของสมาชิกที่ล็อกอิน */
export async function pastBills(db: D1Database, _args: unknown, env: Call): Promise<PastBill[]> {
  const c = await customerOf(db, env.session);
  if (!c?.member_id) return [];
  const { points } = await settingsOf(db);
  return (await selectOrders(db, 'WHERE o.member_id = ? ORDER BY o.created_at DESC, o.id LIMIT 30', c.member_id)).map((o) => {
    const mine = (o.member?.kind ?? 'baht') === (points.mode ?? 'baht') ? o.member : null; // แต้มคนละแบบไม่รวมกับยอดที่เห็น
    return { id: o.id, queueNo: o.queueNo, at: o.createdAt, service: o.service, status: o.status, items: o.lines.map((l) => `${l.name} x${l.qty}`).join(', '), total: o.total, unpaid: !!o.unpaid, used: mine?.used ?? 0, earned: mine?.earned ?? 0 };
  });
}
