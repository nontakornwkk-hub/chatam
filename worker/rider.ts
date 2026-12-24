import type { RiderStatus } from '../src/domain/delivery';
import { spotSchema } from './settings';

const DAY_MS = 86400_000;
const AHEAD_MS = 5 * 60_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString().slice(0, 10);

/** รับจุดจากแอป Traccar Client จุดที่ใช้ไม่ได้ข้ามไปเงียบ ๆ เพราะถ้าตอบว่าผิดแอปจะส่งซ้ำไม่หยุดและจุดใหม่จะติดคิว */
export async function riderPoint(db: D1Database, key: string, body: string): Promise<void> {
  const p = new URLSearchParams(body);
  const now = Date.now();
  const ts = Number(p.get('timestamp') || NaN) * 1000;
  const spot = spotSchema.safeParse({ lat: Number(p.get('lat') || NaN), lng: Number(p.get('lon') || NaN) });
  if (!spot.success || !(ts > now - DAY_MS && ts < now + AHEAD_MS)) return;
  const at = new Date(Math.min(ts, now)).toISOString();
  await db.batch([
    db.prepare('UPDATE rider SET seen_at = ? WHERE key = ?').bind(new Date(now).toISOString(), key),
    // เก็บเฉพาะระหว่างออกส่งถึงกลับร้าน และเก็บแค่จุดล่าสุด
    db.prepare(`UPDATE rider SET lat = ?1, lng = ?2, at = ?3 WHERE key = ?4 AND (at IS NULL OR at < ?3)
        AND EXISTS (SELECT 1 FROM delivery_rounds WHERE departed_at <= ?3 AND returned_at IS NULL AND day >= ?5)`).bind(spot.data.lat, spot.data.lng, at, key, daysAgo(2)),
  ]);
}

/** ลบตำแหน่งเมื่อไม่มีรอบที่กำลังส่ง */
export const forgetRider = (db: D1Database) => db.prepare(`UPDATE rider SET lat = NULL, lng = NULL, at = NULL
    WHERE NOT EXISTS (SELECT 1 FROM delivery_rounds WHERE departed_at IS NOT NULL AND returned_at IS NULL AND day >= ?)`).bind(daysAgo(2));

export const riderStatus = async (db: D1Database): Promise<RiderStatus> =>
  (await db.prepare('SELECT key, seen_at seenAt, at FROM rider WHERE id = 1').first<RiderStatus>())!;

/** มือถือเครื่องเดิมส่งต่อไม่ได้จนกว่าจะตั้งค่าใหม่ */
export async function renewRiderKey(db: D1Database): Promise<RiderStatus> {
  await db.prepare('UPDATE rider SET key = lower(hex(randomblob(16))), seen_at = NULL, lat = NULL, lng = NULL, at = NULL WHERE id = 1').run();
  return riderStatus(db);
}
