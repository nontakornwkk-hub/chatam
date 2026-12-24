import type { Spot, Stop } from './delivery';
import { metersBetween } from './route';

/** ลำดับที่ทางรวมสั้นจากเส้นตรง เริ่มที่ from และจบที่บ้านสุดท้าย ไม่มี from เริ่มที่จุดแรก */
export function shortWay<T extends { at: Spot }>(from: Spot | null, stops: T[]): T[] {
  const start = from ?? stops[0]?.at;
  if (!start || stops.length < 2) return stops;
  const left = [...stops];
  const way: T[] = [];
  for (let here = start; left.length > 0; here = way.at(-1)!.at) {
    const near = left.reduce((best, s, i) => (metersBetween(here, s.at) < metersBetween(here, left[best]!.at) ? i : best), 0);
    way.push(...left.splice(near, 1));
  }
  const length = (w: T[]) => w.reduce((sum, s, i) => sum + metersBetween(i ? w[i - 1]!.at : start, s.at), 0);
  // แก้ทางที่ไขว้กันด้วยการกลับช่วงหรือย้ายจุด จนไม่มีแบบไหนสั้นลงอีก
  let best = way;
  for (let better = true; better;) {
    better = false;
    for (let i = 0; i < best.length; i++) for (let j = 0; j < best.length; j++) {
      if (i === j) continue;
      const moved = best.toSpliced(i, 1).toSpliced(j, 0, best[i]!);
      const turned = i < j ? [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)] : moved;
      for (const next of [moved, turned]) if (length(next) < length(best) - 1) { best = next; better = true; }
    }
  }
  return best;
}

const waiting = (stops: Stop[]) => stops.filter((s) => s.delivery.status === 'pending');

/** จุดที่ยังไม่ส่งเรียงตามทาง บ้านที่ไม่มีหมุดอยู่ท้าย */
export function alongTheWay(from: Spot | null, stops: Stop[]): Stop[] {
  const left = waiting(stops);
  const pinned = left.flatMap((stop) => (stop.delivery.pin ? [{ stop, at: stop.delivery.pin }] : []));
  return [...shortWay(from, pinned).map((p) => p.stop), ...left.filter((s) => !s.delivery.pin)];
}

/** ให้จุดนี้เป็นจุดถัดไป ที่เหลือคงลำดับเดิม */
export const goFirst = (stops: Stop[], id: string): Stop[] => waiting(stops).sort((a, b) => Number(b.id === id) - Number(a.id === id));

/** เก็บจุดนี้ไว้ส่งท้ายสุดของรอบ */
export const goLast = (stops: Stop[], id: string): Stop[] => waiting(stops).sort((a, b) => Number(a.id === id) - Number(b.id === id));

/** ตำแหน่งที่ต้องแก้เพื่อให้จุดที่ยังไม่ส่งเรียงตาม order ใช้ช่องเดิมของจุดเหล่านั้น จุดที่ส่งแล้วไม่ขยับ */
export function newPositions(stops: Stop[], order: Stop[]): { id: string; position: number }[] {
  let last = -Infinity;
  const slots = waiting(stops).map((s) => s.delivery.position).sort((a, b) => a - b).map((p) => (last = Math.max(p, last + 1)));
  return order.flatMap((s, i) => (s.delivery.position === slots[i] ? [] : [{ id: s.id, position: slots[i]! }]));
}
