import type { Spot } from './delivery';
import type { Turn } from './turn';

/** ลำดับ [ลองจิจูด, ละติจูด] แบบเดียวกับ GeoJSON */
export type Path = [number, number][];
/** ทางหนึ่งช่วงระหว่างสองจุด */
export type Leg = { path: Path; seconds: number; meters: number; turns?: Turn[] };
/** ส่วนที่เหลือจากคนส่งถึงบ้าน */
export type RouteLeft = { path: Path; meters: number; seconds: number; /** คิดจากเส้นตรง ไม่มีเส้นทางให้วาด */ rough?: boolean };

const M = 111_320;
/** ระยะใกล้ ๆ ถือว่าพื้นราบ คลาดน้อยมากในเมืองเดียวกัน */
const flat = ([x, y]: readonly [number, number], lat: number): [number, number] => [x * M * Math.cos((lat * Math.PI) / 180), y * M];

/** ระยะเส้นตรงเป็นเมตร */
export function metersBetween(from: Spot, to: Spot): number {
  const [a, b] = [flat([from.lng, from.lat], from.lat), flat([to.lng, to.lat], from.lat)];
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** ตัดเส้นทางที่ผ่านแล้วออก off คือระยะห่างจากเส้นทางเป็นเมตร passed คือจำนวนช่วงเส้นที่ผ่านแล้ว */
export function routeLeft(path: Path, seconds: number, at: Spot): RouteLeft & { off: number; passed: number } {
  const p = flat([at.lng, at.lat], at.lat);
  const pts = path.map((c) => flat(c, at.lat));
  let best = { off: Infinity, i: 0, k: 0 };
  let total = 0;
  const lengths: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i]!, pts[i + 1]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dy);
    const k = len ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (len * len))) : 0;
    const off = Math.hypot(a[0] + dx * k - p[0], a[1] + dy * k - p[1]);
    if (off < best.off) best = { off, i, k };
    lengths.push(len);
    total += len;
  }
  const [a, b] = [path[best.i]!, path[best.i + 1]!];
  const from: [number, number] = [a[0] + (b[0] - a[0]) * best.k, a[1] + (b[1] - a[1]) * best.k];
  const meters = lengths.slice(best.i + 1).reduce((s, n) => s + n, lengths[best.i]! * (1 - best.k));
  return { path: [from, ...path.slice(best.i + 1)], meters: Math.round(meters), seconds: Math.round(total ? (seconds * meters) / total : 0), off: best.off, passed: best.i };
}

/** ถนนอ้อมกว่าเส้นตรงราว 1.4 เท่า และมอเตอร์ไซค์ในเมืองวิ่งเฉลี่ยราว 25 กม./ชม. */
const DETOUR = 1.4;
const METERS_PER_SECOND = 25 / 3.6;
/** ตัวสำรองเมื่อไม่มีเส้นทางจริง */
export function roughLeft(from: Spot, to: Spot): RouteLeft {
  const meters = metersBetween(from, to) * DETOUR;
  return { path: [], meters: Math.round(meters), seconds: Math.round(meters / METERS_PER_SECOND), rough: true };
}

/** แบบคร่าวปัดขึ้นทีละ 5 นาที ไม่ให้ดูแม่นเกินจริง */
export function etaText(r: RouteLeft): string {
  if (r.meters < 100) return 'ใกล้ถึงแล้ว';
  const step = r.rough ? 5 : 1;
  return `ถึงในราว ${Math.max(1, Math.ceil(r.seconds / 60 / step)) * step} นาที`;
}
export const shortDistance = (meters: number) => (meters < 950 ? `${Math.max(50, Math.round(meters / 50) * 50)} ม.` : `${(meters / 1000).toFixed(1)} กม.`);
/** เวลาและระยะแบบสั้น ใช้บนหมุดและจุดถัดไป */
export function rideText({ meters, seconds }: { meters: number; seconds: number }, rough: boolean): string {
  const minutes = rough ? Math.max(1, Math.ceil(seconds / 300)) * 5 : Math.max(1, Math.ceil(seconds / 60));
  return `${rough ? 'ราว ' : ''}${minutes} นาที (${shortDistance(meters)})`;
}
export const distanceText = (meters: number) => (meters < 950 ? `อีก ${Math.max(50, Math.round(meters / 50) * 50)} เมตร` : `อีก ${(meters / 1000).toFixed(1)} กม.`);
