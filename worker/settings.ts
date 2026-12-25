import { z } from 'zod';
import type { Device, Settings } from '../src/domain/api';
import { isPromptPayId } from '../src/domain/promptpay';
import type { KmFee } from '../src/domain/delivery';
import type { PointMode } from '../src/domain/member';
import type { Banner, PickupRules, Promo } from '../src/domain/shop';
import { Refused } from './env';

const settingsSchema = z
  .object({
    shopName: z.string().trim().min(1).max(80),
    promptpayId: z.string().trim().refine((v) => v === '' || isPromptPayId(v)),
    dayCutoff: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    warnMin: z.number().int().min(1).max(240),
    lateMin: z.number().int().min(1).max(240),
  })
  .refine((s) => s.warnMin < s.lateMin);
/** กรอบคร่าว ๆ ของประเทศไทย กันตำแหน่งเพี้ยนและการปักผิดที่ */
export const spotSchema = z.object({ lat: z.number().min(5.5).max(20.6), lng: z.number().min(97.2).max(105.8) });
const mapSchema = z.object({ shop: spotSchema.nullable() });
const deviceSchema = z.object({ id: z.string().min(1).max(64), name: z.string().trim().min(1).max(60) });

export type SettingsRow = { shop_name: string; promptpay_id: string; day_cutoff: string; warn_min: number; late_min: number;
  points_on: number; points_earn_per: number; points_redeem: number; points_value: number;
  qr_open: number; delivery_times: string; delivery_capacity: number; delivery_fee: number; delivery_phone: string;
  delivery_days: string; delivery_close_min: number; delivery_free_over: number; delivery_km: string;
  shop_lat: number | null; shop_lng: number | null;
  line_secret: string; line_token: string; line_name: string; line_id: string; line_ready: number; line_out: number; line_done: number; line_out_text: string; line_done_text: string;
  line_picture: string; line_login_id: string; line_login_secret: string; line_login_ok: number;
  points_mode: PointMode; points_cups: number; pickup: string; promos: string; banners: string };

export const settingsQuery = (db: D1Database) => db.prepare('SELECT * FROM settings WHERE id = 1');
export const toSettings = (r: SettingsRow): Settings => ({
  shopName: r.shop_name, promptpayId: r.promptpay_id, dayCutoff: r.day_cutoff, warnMin: r.warn_min, lateMin: r.late_min,
  points: { on: r.points_on === 1, earnPer: r.points_earn_per, redeemPoints: r.points_redeem, redeemValue: r.points_value, mode: r.points_mode, cups: r.points_cups },
  pickup: JSON.parse(r.pickup) as PickupRules, promos: JSON.parse(r.promos) as Promo[], banners: JSON.parse(r.banners) as Banner[],
  qrOpen: r.qr_open === 1,
  delivery: {
    times: JSON.parse(r.delivery_times) as string[], capacity: r.delivery_capacity, fee: r.delivery_fee, phone: r.delivery_phone,
    days: JSON.parse(r.delivery_days) as number[], closeMin: r.delivery_close_min, freeOver: r.delivery_free_over, km: r.delivery_km ? JSON.parse(r.delivery_km) as KmFee : null,
  },
  map: { shop: r.shop_lat === null || r.shop_lng === null ? null : { lat: r.shop_lat, lng: r.shop_lng } },
  line: { hasSecret: r.line_secret !== '', hasToken: r.line_token !== '', name: r.line_name, picture: r.line_picture, ready: r.line_ready === 1, outOn: r.line_out === 1, doneOn: r.line_done === 1, outText: r.line_out_text, doneText: r.line_done_text,
    hasLoginId: r.line_login_id !== '', hasLoginSecret: r.line_login_secret !== '', loginOk: r.line_login_ok === 1 },
});
export const toDevice = (r: { id: string; name: string; is_main: number }): Device => ({ id: r.id, name: r.name, isMain: r.is_main === 1 });

export async function saveSettings(db: D1Database, args: unknown) {
  const s = settingsSchema.parse(args);
  await db
    .prepare('UPDATE settings SET shop_name = ?, promptpay_id = ?, day_cutoff = ?, warn_min = ?, late_min = ?, catalog_version = catalog_version + 1 WHERE id = 1')
    .bind(s.shopName, s.promptpayId, s.dayCutoff, s.warnMin, s.lateMin)
    .run();
  return { ok: true };
}

export async function saveMap(db: D1Database, args: unknown) {
  const m = mapSchema.parse(args);
  await db.prepare('UPDATE settings SET shop_lat = ?, shop_lng = ?, catalog_version = catalog_version + 1 WHERE id = 1')
    .bind(m.shop?.lat ?? null, m.shop?.lng ?? null).run();
  return { ok: true };
}

/** เปิดหรือพักรับออเดอร์จากลูกค้าที่สแกน QR */
export async function setQrOpen(db: D1Database, args: unknown) {
  const { open } = z.object({ open: z.boolean() }).parse(args);
  await db.prepare('UPDATE settings SET qr_open = ?, catalog_version = catalog_version + 1 WHERE id = 1').bind(+open).run();
  return { ok: true };
}

const rulesSchema = z.object({
  on: z.boolean(), earnPer: z.number().int().min(100).max(1_000_000), redeemPoints: z.number().int().min(1).max(100_000), redeemValue: z.number().int().min(100).max(1_000_000),
  // หน้าจอรุ่นเก่าไม่ส่งสองช่องนี้
  mode: z.enum(['baht', 'cup']).optional(), cups: z.number().int().min(1).max(1000).optional(),
});
export async function savePointRules(db: D1Database, args: unknown) {
  const r = rulesSchema.parse(args);
  await db.prepare('UPDATE settings SET points_on = ?, points_earn_per = ?, points_redeem = ?, points_value = ?, points_mode = COALESCE(?, points_mode), points_cups = COALESCE(?, points_cups), catalog_version = catalog_version + 1 WHERE id = 1')
    .bind(+r.on, r.earnPer, r.redeemPoints, r.redeemValue, r.mode ?? null, r.cups ?? null).run();
  return { ok: true };
}

const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const pickupSchema = z.object({ on: z.boolean(), ship: z.boolean(), from: clockTime, to: clockTime, step: z.number().int().min(5).max(240), capacity: z.number().int().min(1).max(500), pieceMin: z.number().min(0).max(60) });
export async function savePickup(db: D1Database, args: unknown) {
  await db.prepare('UPDATE settings SET pickup = ?, catalog_version = catalog_version + 1 WHERE id = 1').bind(JSON.stringify(pickupSchema.parse(args))).run();
  return { ok: true };
}
const promosSchema = z.object({ promos: z.array(z.object({
  code: z.string().regex(/^[A-Z0-9ก-๙]{2,20}$/), kind: z.enum(['baht', 'percent']), value: z.number().int().min(1).max(1_000_000), min: z.number().int().min(0).max(10_000_000), max: z.number().int().min(0).max(100_000),
  ends: z.iso.date().or(z.literal('')),
}).refine((p) => p.kind === 'baht' || p.value <= 100)).max(50).refine((v) => new Set(v.map((p) => p.code)).size === v.length) });
export async function savePromos(db: D1Database, args: unknown) {
  await db.prepare('UPDATE settings SET promos = ?, catalog_version = catalog_version + 1 WHERE id = 1').bind(JSON.stringify(promosSchema.parse(args).promos)).run();
  return { ok: true };
}
const short = (max: number) => z.string().trim().max(max);
const bannersSchema = z.object({ banners: z.array(z.object({ id: z.string().min(1).max(64), tag: short(20), title: short(40).min(1), text: short(80), productId: z.string().max(64).nullable() })).max(6) });
export async function saveBanners(db: D1Database, args: unknown) {
  await db.prepare('UPDATE settings SET banners = ?, catalog_version = catalog_version + 1 WHERE id = 1').bind(JSON.stringify(bannersSchema.parse(args).banners)).run();
  return { ok: true };
}

/** เครื่องแรกที่ลงทะเบียนเป็นเครื่องหลักทันที */
export async function registerDevice(db: D1Database, args: unknown) {
  const d = deviceSchema.parse(args);
  await db.batch([
    db
      .prepare(`INSERT INTO devices (id, name, is_main) VALUES (?1, ?2, NOT EXISTS (SELECT 1 FROM devices WHERE is_main = 1))
                ON CONFLICT (id) DO UPDATE SET name = excluded.name`)
      .bind(d.id, d.name),
    db.prepare('UPDATE settings SET catalog_version = catalog_version + 1 WHERE id = 1'),
  ]);
  return { ok: true };
}

export async function setMainDevice(db: D1Database, args: unknown) {
  const { id } = deviceSchema.pick({ id: true }).parse(args);
  const known = 'EXISTS (SELECT 1 FROM devices WHERE id = ?1)';
  const [, set] = await db.batch([
    db.prepare(`UPDATE devices SET is_main = 0 WHERE is_main = 1 AND ${known}`).bind(id),
    db.prepare('UPDATE devices SET is_main = 1 WHERE id = ?1').bind(id),
    db.prepare('UPDATE settings SET catalog_version = catalog_version + 1 WHERE id = 1'),
  ]);
  if (!set?.meta.changes) throw new Refused('DEVICE_NOT_FOUND');
  return { ok: true };
}
