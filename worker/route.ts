import { z } from 'zod';
import { type Spot } from '../src/domain/delivery';
import { type Path, roughLeft, type RouteLeft, routeLeft } from '../src/domain/route';
import type { Env } from './env';

const API = 'https://api.geoapify.com/v1/routing';
/** แผนฟรีให้ 3,000 ครั้งต่อวัน หยุดก่อนถึง */
const DAILY_CAP = 2000;
const FRESH_MS = 3 * 60_000;
const GAP_MS = 30_000;
/** ห่างจากเส้นทางเกินนี้คือไปทางอื่นแล้ว */
const OFF_M = 150;
/** ตำแหน่งเก่ากว่านี้ใช้บอกเวลาถึงไม่ได้ ตรงกับหน้าลูกค้า */
const OLD_MS = 90_000;

const point = z.tuple([z.number(), z.number()]).rest(z.number());
const answer = z.object({ features: z.array(z.object({
  properties: z.object({ time: z.number().positive() }),
  geometry: z.union([z.object({ type: z.literal('MultiLineString'), coordinates: z.array(z.array(point)) }), z.object({ type: z.literal('LineString'), coordinates: z.array(point) })]),
})).min(1) });

/** ไม่เผื่อรถติด เพราะแบบเผื่อให้เวลานานเกินจริงสำหรับมอเตอร์ไซค์ */
async function askRoute(env: Env, from: Spot, to: Spot): Promise<{ seconds: number; path: Path } | null> {
  const query = new URLSearchParams({ waypoints: `${from.lat},${from.lng}|${to.lat},${to.lng}`, mode: 'scooter', apiKey: env.GEOAPIFY_KEY! });
  try {
    const res = await fetch(`${env.ROUTE_URL ?? API}?${query}`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(String(res.status));
    const { geometry: g, properties } = answer.parse(await res.json()).features[0]!;
    const path = (g.type === 'LineString' ? g.coordinates : g.coordinates.flat()).map(([x, y]): [number, number] => [+x.toFixed(5), +y.toFixed(5)]);
    if (path.length < 2 || routeLeft(path, 1, from).off > 1000) throw new Error('SHAPE');
    return { seconds: properties.time, path };
  } catch (e) {
    console.error('route', e instanceof Error ? e.message.slice(0, 80).replace(/apiKey=\S+/g, '') : 'failed'); // ห้ามพิมพ์คีย์ลง log
    return null;
  }
}

type Row = { made_at: string | null; pin_lat: number | null; pin_lng: number | null; seconds: number | null; path: string | null };

/** ทางและเวลาที่เหลือถึงบ้านของบิลนี้ ไม่มีคีย์ ครบโควตา หรือขอไม่ได้ ใช้เวลาคร่าว ๆ จากเส้นตรงแทน */
export async function wayTo(env: Env, orderId: string, rider: Spot & { at: string }, pin: Spot): Promise<RouteLeft | null> {
  if (Date.now() - Date.parse(rider.at) > OLD_MS) return null;
  return (await routeTo(env, orderId, rider, pin)) ?? roughLeft(rider, pin);
}

/** ขอใหม่เมื่อเก่า ออกนอกเส้นทาง หรือหมุดเปลี่ยน */
async function routeTo(env: Env, orderId: string, rider: Spot, pin: Spot): Promise<RouteLeft | null> {
  const now = Date.now();
  if (!env.GEOAPIFY_KEY) return null;
  const db = env.DB;
  const iso = (ms: number) => new Date(ms).toISOString();
  const row = await db.prepare('SELECT made_at, pin_lat, pin_lng, seconds, path FROM delivery_routes WHERE order_id = ?').bind(orderId).first<Row>();
  let left: ReturnType<typeof routeLeft> | null = null;
  if (row?.path && row.pin_lat === pin.lat && row.pin_lng === pin.lng) {
    left = routeLeft(JSON.parse(row.path) as Path, row.seconds!, rider);
    if (left.off > OFF_M) left = null;
  }
  if (!left || Date.parse(row!.made_at!) < now - FRESH_MS) {
    const day = iso(now).slice(0, 10);
    // จองก่อนขอ คนเปิดหลายเครื่องพร้อมกันจึงขอแค่ครั้งเดียว
    const claim = await db.prepare(`INSERT INTO delivery_routes (order_id, asked_at) SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM route_usage WHERE day = ?3 AND n >= ?4)
        ON CONFLICT (order_id) DO UPDATE SET asked_at = excluded.asked_at WHERE asked_at <= ?5`).bind(orderId, iso(now), day, DAILY_CAP, iso(now - GAP_MS)).run();
    if (claim.meta.changes) {
      await db.prepare('UPDATE route_usage SET n = CASE WHEN day = ?1 THEN n + 1 ELSE 1 END, day = ?1 WHERE id = 1').bind(day).run();
      const made = await askRoute(env, rider, pin);
      if (made) {
        await db.prepare('UPDATE delivery_routes SET made_at = ?, pin_lat = ?, pin_lng = ?, seconds = ?, path = ? WHERE order_id = ?')
          .bind(iso(now), pin.lat, pin.lng, made.seconds, JSON.stringify(made.path), orderId).run();
        left = routeLeft(made.path, made.seconds, rider);
      }
    }
  }
  return left && { path: left.path, meters: left.meters, seconds: left.seconds };
}

/** ลบเส้นทางของบิลที่ไม่ได้อยู่ระหว่างส่งแล้ว */
export const forgetRoutes = (db: D1Database) => db.prepare(`DELETE FROM delivery_routes WHERE order_id NOT IN (
    SELECT d.order_id FROM deliveries d JOIN delivery_rounds r ON r.day = d.day AND r.depart = d.depart
    WHERE d.status = 'pending' AND r.departed_at IS NOT NULL AND r.returned_at IS NULL AND d.day >= date('now', '-2 days'))`);
