import type { RiderStatus } from '../src/domain/delivery';
import { spotSchema } from './settings';

const DAY_MS = 86400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS).toISOString().slice(0, 10);
export const riderStatus = async (db: D1Database): Promise<RiderStatus> => (await db.prepare('SELECT at FROM rider WHERE id = 1').first<RiderStatus>())!;

/** หน้าคนส่งส่งตำแหน่งมาระหว่างออกส่ง เก็บแค่จุดล่าสุด และไม่เก็บเมื่อไม่มีรอบที่กำลังส่ง */
export async function setRiderSpot(db: D1Database, args: unknown): Promise<RiderStatus> {
  const { lat, lng } = spotSchema.parse(args);
  await db.prepare(`UPDATE rider SET lat = ?, lng = ?, at = ? WHERE id = 1
      AND EXISTS (SELECT 1 FROM delivery_rounds WHERE departed_at IS NOT NULL AND returned_at IS NULL AND day >= ?)`).bind(lat, lng, new Date().toISOString(), daysAgo(2)).run();
  return riderStatus(db);
}

/** ลบตำแหน่งเมื่อไม่มีรอบที่กำลังส่ง */
export const forgetRider = (db: D1Database) => db.prepare(`UPDATE rider SET lat = NULL, lng = NULL, at = NULL
    WHERE NOT EXISTS (SELECT 1 FROM delivery_rounds WHERE departed_at IS NOT NULL AND returned_at IS NULL AND day >= ?)`).bind(daysAgo(2));
