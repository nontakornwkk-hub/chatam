import { MAX_SLIP_BYTES } from '../src/domain/shop';
import { z } from 'zod';
import { imageType } from './catalog';
import { Refused } from './env';

/** รูปมาในข้อความ JSON เป็น base64 มือถือย่อให้แล้ว */
export const slipSchema = z.string().min(1).max(Math.ceil((MAX_SLIP_BYTES * 4) / 3) + 4);

/** เก็บเมื่อเงื่อนไข where เป็นจริงเท่านั้น สลิปของออเดอร์ที่ไม่ถูกรับจึงไม่ค้าง */
export function keepSlip(db: D1Database, slipId: string, text: string, where: string) {
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0)); } catch { throw new Refused('BAD_IMAGE', 400); }
  const type = imageType(bytes);
  if (!type || bytes.byteLength > MAX_SLIP_BYTES) throw new Refused('BAD_IMAGE', 400);
  return db.prepare(`INSERT INTO slips (id, type, data, at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (${where}) ON CONFLICT (id) DO NOTHING`)
    .bind(slipId, type, bytes, new Date().toISOString());
}

export async function getSlip(db: D1Database, slipId: string): Promise<Response | null> {
  const row = await db.prepare('SELECT type, data FROM slips WHERE id = ?').bind(slipId).first<{ type: string; data: number[] }>();
  return row && new Response(new Uint8Array(row.data), { headers: { 'content-type': row.type, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } });
}
export const forgetSlips = (db: D1Database) => db.prepare('DELETE FROM slips WHERE at < ?').bind(new Date(Date.now() - 30 * 86400_000).toISOString());
