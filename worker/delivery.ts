import { z } from 'zod';
import { businessDay } from '../src/domain/business-day';
import { departAt, type DeliveryStatus, type DeliveryView, type Spot, type TrackState } from '../src/domain/delivery';
import { type Call, type Env, Refused } from './env';
import { isLinked, lineOffer, tellLeft } from './line';
import { day, depart, phone, selectOrders } from './orders';
import { forgetRider } from './rider';
import { forgetRoutes, roadMeters, wayTo } from './route';
import { settingsQuery, spotSchema, toSettings, type SettingsRow } from './settings';

const fee = z.number().int().min(0).max(1_000_000);
/** ช่องที่ไม่ส่งมาคงค่าเดิม เพราะหน้าจอรุ่นเก่ายังไม่รู้จัก */
const rulesSchema = z.object({
  times: z.array(depart).max(24), capacity: z.number().int().min(1).max(99), fee, phone: phone.or(z.literal('')).optional(),
  days: z.array(z.number().int().min(0).max(6)).min(1).optional(), closeMin: z.number().int().min(0).max(720).optional(), freeOver: z.number().int().min(0).max(100_000_000).optional(),
  km: z.object({ within: z.number().min(0).max(100), perKm: fee, max: z.number().positive().max(200) }).nullable().optional(),
});
const roundKey = z.object({ day, depart });
/** รอบส่งไปกับข้อมูลร้าน เครื่องอื่นจึงเห็นเมื่อเลขรุ่นเปลี่ยน */
const bump = (db: D1Database) => db.prepare('UPDATE settings SET catalog_version = catalog_version + 1 WHERE id = 1');

export async function saveDeliveryRules(db: D1Database, args: unknown) {
  const r = rulesSchema.parse(args);
  await db.prepare(`UPDATE settings SET delivery_times = ?, delivery_capacity = ?, delivery_fee = ?, delivery_phone = COALESCE(?, delivery_phone), delivery_days = COALESCE(?, delivery_days),
      delivery_close_min = COALESCE(?, delivery_close_min), delivery_free_over = COALESCE(?, delivery_free_over), delivery_km = COALESCE(?, delivery_km), catalog_version = catalog_version + 1 WHERE id = 1`)
    .bind(JSON.stringify([...new Set(r.times)].sort()), r.capacity, r.fee, r.phone ?? null, r.days ? JSON.stringify([...new Set(r.days)].sort()) : null,
      r.closeMin ?? null, r.freeOver ?? null, r.km === undefined ? null : r.km ? JSON.stringify(r.km) : '').run();
  return { ok: true };
}

/** open ใช้ทั้งเพิ่มรอบพิเศษและย้อนเมื่อกดออกส่งผิด กดซ้ำไม่เปลี่ยนเวลาที่บันทึกไว้แล้ว */
export async function setRound(db: D1Database, args: unknown, env: Call) {
  const r = roundKey.extend({ state: z.enum(['open', 'out', 'back']) }).parse(args);
  const now = new Date().toISOString();
  await db.batch([
    db.prepare(`INSERT INTO delivery_rounds (day, depart, departed_at, returned_at) VALUES (?1, ?2, ?3, ?4)
                ON CONFLICT (day, depart) DO UPDATE SET departed_at = CASE WHEN ?3 IS NULL THEN NULL ELSE COALESCE(departed_at, ?3) END,
                  returned_at = CASE WHEN ?4 IS NULL THEN NULL ELSE COALESCE(returned_at, ?4) END`)
      .bind(r.day, r.depart, r.state === 'open' ? null : now, r.state === 'back' ? now : null),
    forgetRider(db),
    forgetRoutes(db),
    bump(db),
  ]);
  if (r.state === 'out') env.later(tellLeft(db, env, r.day, r.depart));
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
  await db.batch([
    db.prepare(`UPDATE deliveries SET name = '', phone = '', address = '', map_url = '', pin_note = '', pin_lat = NULL, pin_lng = NULL WHERE day < date('now', '+7 hours', '-30 days') AND address <> ''`),
    db.prepare(`UPDATE orders SET pickup_name = '', pickup_phone = '' WHERE pickup_at < ? AND pickup_name <> ''`).bind(new Date(Date.now() - 30 * DAY_MS).toISOString()),
  ]);
}

const DAY_MS = 86400_000;
const trackState = (status: DeliveryStatus, cooked: boolean, round: { departed_at: string | null; returned_at: string | null } | null): TrackState =>
  status !== 'pending' ? status : round?.returned_at ? 'held' : round?.departed_at ? 'out' : cooked ? 'ready' : 'making';

/** บิลของลิงก์นี้และสถานะตอนนี้ ลิงก์ใช้ได้ถึงหนึ่งวันหลังวันส่ง */
async function tracked(db: D1Database, code: string) {
  const [order] = await selectOrders(db, 'WHERE d.code = ?', code);
  const row = (await settingsQuery(db).first<SettingsRow>())!;
  const settings = toSettings(row);
  const d = order?.delivery;
  if (!d || d.day < businessDay(new Date(Date.now() - DAY_MS), settings.dayCutoff)) throw new Refused('LINK_EXPIRED');
  const round = await db.prepare('SELECT departed_at, returned_at FROM delivery_rounds WHERE day = ? AND depart = ?').bind(d.day, d.depart)
    .first<{ departed_at: string | null; returned_at: string | null }>();
  const state = order.status === 'cancelled' ? 'cancelled' : trackState(d.status, order.status === 'done', round);
  // ระหว่างทางเปลี่ยนหมุดไม่ได้ เพราะคนส่งอาจกำลังไปที่หมุดเดิม แต่ปักครั้งแรกได้
  const canPin = state === 'making' || state === 'ready' || (state === 'out' && !d.pin);
  return { order, row, settings, d, state, canPin, departedAt: round?.departed_at ?? null };
}

const codeSchema = z.object({ code: z.string().min(1).max(64) });
/** ลูกค้าเปิดจากลิงก์โดยไม่ล็อกอิน เลือกส่งทีละช่อง */
export async function trackDelivery(db: D1Database, args: unknown, env: Env): Promise<DeliveryView> {
  const { order, row, settings, d, state, canPin, departedAt } = await tracked(db, codeSchema.parse(args).code);
  const out = state === 'out';
  const [ahead, rider] = await Promise.all([
    out ? db.prepare(`SELECT COUNT(*) n FROM deliveries d JOIN orders o ON o.id = d.order_id
        WHERE d.day = ? AND d.depart = ? AND d.status = 'pending' AND o.status <> 'cancelled' AND d.position < ?`).bind(d.day, d.depart, d.position).first<number>('n') : null,
    out ? db.prepare('SELECT lat, lng, at FROM rider WHERE at >= ?').bind(departedAt).first<Spot & { at: string }>() : null,
  ]);
  // เฉพาะจุดถัดไป เพื่อไม่บอกทางไปบ้านคนอื่น
  const route = rider && d.pin && ahead === 0 ? await wayTo(env, order.id, rider, d.pin) : null;
  return {
    shopName: settings.shopName, phone: settings.delivery?.phone ?? '', queueNo: order.queueNo, total: order.total, depart: d.depart,
    departAt: departAt(d.day, d.depart, settings.dayCutoff).toISOString(), state, ahead,
    settledAt: d.settledAt, items: order.lines.map((l) => ({ name: l.name, qty: l.qty, options: l.options.map((o) => o.name) })),
    pin: d.pin ?? null, canPin, noted: !!d.pinNote, rider, route, now: new Date().toISOString(), map: settings.map!,
    line: state === 'making' || state === 'ready' ? lineOffer(row, 'out', await isLinked(db, order.id)) : null,
  };
}

/** คิดค่าส่งตามระยะอยู่ จึงวัดหมุดใหม่ไว้เทียบกับตอนคิดเงิน */
async function savePin(env: Env, orderId: string, spot: Spot | null, hint = '') {
  const db = env.DB;
  const { delivery, map } = toSettings((await settingsQuery(db).first<SettingsRow>())!);
  const meters = spot && delivery!.km && map!.shop ? await roadMeters(env, map!.shop, spot) : null;
  return db.batch([
    db.prepare('UPDATE deliveries SET pin_lat = ?, pin_lng = ?, pin_meters = ?, pin_note = COALESCE(NULLIF(?, \'\'), pin_note) WHERE order_id = ?').bind(spot?.lat ?? null, spot?.lng ?? null, meters, hint, orderId),
    db.prepare('UPDATE settings SET queue_version = queue_version + 1 WHERE id = 1'),
  ]);
}

/** ลูกค้าปักหมุดบ้านจากลิงก์ */
export async function customerPin(db: D1Database, args: unknown, env: Env): Promise<DeliveryView> {
  const { code, hint, ...spot } = codeSchema.extend(spotSchema.shape).extend({ hint: z.string().trim().max(120).optional() }).parse(args); // ช่องว่างคือคงของเดิม
  const { order, canPin } = await tracked(db, code);
  if (!canPin) throw new Refused('PIN_LOCKED');
  await savePin(env, order.id, spot, hint);
  return trackDelivery(db, { code }, env);
}

/** เจ้าของปักหรือลบหมุดแทนลูกค้าได้ตลอด */
export async function setPin(_db: D1Database, args: unknown, env: Env) {
  const { orderId, spot } = z.object({ orderId: z.string().min(1).max(64), spot: spotSchema.nullable() }).parse(args);
  const [saved] = await savePin(env, orderId, spot);
  if (!saved!.meta.changes) throw new Refused('ORDER_NOT_FOUND');
  return { ok: true };
}
