import { z } from 'zod';
import { type Spot } from '../src/domain/delivery';
import { type Leg, type Path, roughLeft, type RouteLeft, routeLeft } from '../src/domain/route';
import { type Turn, turnKind } from '../src/domain/turn';
import type { Env } from './env';
import { spotSchema } from './settings';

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
const step = z.object({ from_index: z.number().int().nonnegative(), instruction: z.object({ type: z.string(), streets: z.array(z.string()).catch([]) }) });
const answer = z.object({ features: z.array(z.object({
  properties: z.object({ time: z.number().nonnegative(), legs: z.array(z.object({ time: z.number().nonnegative(), distance: z.number().nonnegative(), steps: z.array(step).catch([]) })).optional() }),
  geometry: z.union([z.object({ type: z.literal('MultiLineString'), coordinates: z.array(z.array(point)) }), z.object({ type: z.literal('LineString'), coordinates: z.array(point) })]),
})).min(1) });

const short = (line: z.infer<typeof point>[]): Path => line.map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]);

/** ไม่เผื่อรถติด เพราะแบบเผื่อให้เวลานานเกินจริงสำหรับมอเตอร์ไซค์ */
async function ask(env: Env, points: Spot[], turns = false) {
  const query = new URLSearchParams({ waypoints: points.map((p) => `${p.lat},${p.lng}`).join('|'), mode: 'scooter', ...(turns && { details: 'instruction_details' }), apiKey: env.GEOAPIFY_KEY! });
  const res = await fetch(`${env.ROUTE_URL ?? API}?${query}`, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(String(res.status));
  const { geometry: g, properties } = answer.parse(await res.json()).features[0]!;
  return { lines: (g.type === 'LineString' ? [g.coordinates] : g.coordinates).map(short), properties };
}
const turnsOf = (steps: z.infer<typeof step>[]): Turn[] => steps.flatMap((s) => {
  const kind = turnKind(s.instruction.type);
  return kind ? [{ at: s.from_index, kind, street: s.instruction.streets[0]?.slice(0, 80) ?? '' }] : [];
});
const failed = (e: unknown) => {
  console.error('route', e instanceof Error ? e.message.slice(0, 80).replace(/apiKey=\S+/g, '') : 'failed'); // ห้ามพิมพ์คีย์ลง log
  return null;
};

async function askRoute(env: Env, from: Spot, to: Spot): Promise<{ seconds: number; path: Path } | null> {
  try {
    const { lines, properties } = await ask(env, [from, to]);
    const path = lines.flat();
    if (path.length < 2 || routeLeft(path, 1, from).off > 1000) throw new Error('SHAPE');
    return { seconds: properties.time, path };
  } catch (e) {
    return failed(e);
  }
}

const book = async (db: D1Database, need: number) => (await db.prepare('UPDATE route_usage SET n = CASE WHEN day = ?1 THEN n + ?2 ELSE ?2 END, day = ?1 WHERE id = 1 AND (day <> ?1 OR n + ?2 <= ?3)')
  .bind(new Date().toISOString().slice(0, 10), need, DAILY_CAP).run()).meta.changes > 0;

const roundSchema = z.object({ points: z.array(spotSchema).min(2).max(100) });
/** ทางผ่านทุกจุดตามลำดับ ให้เจ้าของดูทั้งรอบ คิดโควตาตามจำนวนช่วง legs เป็น null เมื่อขอไม่ได้ */
export async function roundWay(db: D1Database, args: unknown, env: Env): Promise<{ legs: Leg[] | null }> {
  const { points } = roundSchema.parse(args);
  const need = points.length - 1;
  if (!env.GEOAPIFY_KEY || !(await book(db, need))) return { legs: null };
  try {
    const { lines, properties: { legs } } = await ask(env, points, true);
    if (legs?.length !== need || lines.length !== need || lines.some((l) => l.length === 0)) throw new Error('SHAPE');
    // บ้านติดกันอาจได้จุดเดียว เส้นต้องมีสองจุดขึ้นไป
    return { legs: lines.map((path, i) => ({ path: path.length > 1 ? path : [path[0]!, path[0]!], seconds: legs[i]!.time, meters: Math.round(legs[i]!.distance), turns: turnsOf(legs[i]!.steps) })) };
  } catch (e) {
    return { legs: failed(e) };
  }
}

/** ระยะถนนระหว่างสองจุด null คือวัดไม่ได้ */
export const roadMeters = async (env: Env, from: Spot, to: Spot) => (await roundWay(env.DB, { points: [from, to] }, env)).legs?.[0]?.meters ?? null;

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
