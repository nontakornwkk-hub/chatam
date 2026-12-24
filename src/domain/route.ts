import type { Spot } from './delivery';

/** ลำดับ [ลองจิจูด, ละติจูด] แบบเดียวกับ GeoJSON */
export type Path = [number, number][];
/** ส่วนที่เหลือจากคนส่งถึงบ้าน */
export type RouteLeft = { path: Path; meters: number; seconds: number };

const M = 111_320;
/** ระยะใกล้ ๆ ถือว่าพื้นราบ คลาดน้อยมากในเมืองเดียวกัน */
const flat = ([x, y]: readonly [number, number], lat: number): [number, number] => [x * M * Math.cos((lat * Math.PI) / 180), y * M];

/** ตัดเส้นทางที่ผ่านแล้วออก off คือระยะห่างจากเส้นทางเป็นเมตร */
export function routeLeft(path: Path, seconds: number, at: Spot): RouteLeft & { off: number } {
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
  return { path: [from, ...path.slice(best.i + 1)], meters: Math.round(meters), seconds: Math.round(total ? (seconds * meters) / total : 0), off: best.off };
}

export const etaText = (r: RouteLeft) => (r.meters < 100 ? 'ใกล้ถึงแล้ว' : `ถึงในราว ${Math.max(1, Math.ceil(r.seconds / 60))} นาที`);
export const distanceText = (meters: number) => (meters < 950 ? `อีก ${Math.max(50, Math.round(meters / 50) * 50)} เมตร` : `อีก ${(meters / 1000).toFixed(1)} กม.`);
