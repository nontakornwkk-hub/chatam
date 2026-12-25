import { z } from 'zod';
import { PLACE_KINDS, type PlaceEdit } from '../src/domain/place';
import { spotSchema } from './settings';

const id = z.string().min(1).max(64);
const placeSchema = spotSchema.extend({ id, name: z.string().trim().min(1).max(80), kind: z.enum(PLACE_KINDS), hidden: z.boolean() });

/** ลูกค้าเห็นได้ มีแค่ชื่อและจุดของสถานที่ */
export async function listPlaces(db: D1Database): Promise<PlaceEdit[]> {
  const { results } = await db.prepare('SELECT id, name, kind, lat, lng, hidden FROM places ORDER BY name, id').all<Omit<PlaceEdit, 'hidden'> & { hidden: number }>();
  return results.map((p) => ({ ...p, hidden: p.hidden === 1 }));
}

export async function savePlace(db: D1Database, args: unknown) {
  const p = placeSchema.parse(args);
  await db.prepare(`INSERT INTO places (id, name, kind, lat, lng, hidden) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET name = excluded.name, kind = excluded.kind, lat = excluded.lat, lng = excluded.lng, hidden = excluded.hidden`)
    .bind(p.id, p.name, p.kind, p.lat, p.lng, +p.hidden).run();
  return { ok: true };
}

export async function removePlace(db: D1Database, args: unknown) {
  await db.prepare('DELETE FROM places WHERE id = ?').bind(z.object({ id }).parse(args).id).run();
  return { ok: true };
}
