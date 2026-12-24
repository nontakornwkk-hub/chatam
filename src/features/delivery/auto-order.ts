import type { Round, Spot, Stop } from '../../domain/delivery';
import { alongTheWay, newPositions } from '../../domain/stop-order';
import { moveStop } from './actions';

const KEY = 'chatam.stop-order';
const nameOf = (day: string, depart: string) => `${day} ${depart} `;
/** เจ้าของเรียงเองแล้ว ระบบจะไม่เรียงทับในรอบนี้ */
export const keepMyOrder = (day: string, depart: string) => localStorage.setItem(KEY, `${nameOf(day, depart)}mine`);

export async function applyOrder(stops: Stop[], order: Stop[]) {
  for (const p of newPositions(stops, order)) await moveStop(p.id, p.position);
}

/** ยังอยู่ตามลำดับที่คีย์บิล ไม่เคยมีใครเรียง */
const asKeyed = (stops: Stop[]) => stops.every((s, i) => i === 0 || stops[i - 1]!.createdAt <= s.createdAt);

/** เรียงตามทางครั้งเดียวต่อชุดจุดและหมุด */
export function orderOnce(day: string, round: Round, shop: Spot | null) {
  const name = nameOf(day, round.depart);
  const sign = name + JSON.stringify([shop, ...round.stops.map((s) => [s.id, s.delivery.pin ?? null]).sort()]);
  const done = localStorage.getItem(KEY);
  if (done === `${name}mine` || done === sign) return;
  if (!done?.startsWith(name) && !asKeyed(round.stops)) return; // อาจเรียงเองไว้จากอีกเครื่อง
  localStorage.setItem(KEY, sign);
  void applyOrder(round.stops, alongTheWay(shop, round.stops));
}
