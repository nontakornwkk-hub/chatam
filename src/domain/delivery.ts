import type { Satang } from './money';
import type { Order } from './order';

export type DeliveryStatus = 'pending' | 'delivered' | 'failed';
/** สิ่งที่เจ้าของกรอกตอนรับออเดอร์ depart คือเวลาออกของรอบ เช่น 11:30 */
export type DeliveryDraft = { day: string; depart: string; name: string; phone: string; address: string; mapUrl: string; fee: Satang };
export type Delivery = DeliveryDraft & { status: DeliveryStatus; reason: string | null; settledAt: string | null; /** ลำดับจุดส่งในรอบ น้อยไปก่อน */ position: number };
export type DeliveryRules = { times: string[]; capacity: number; fee: Satang };
/** มีเฉพาะรอบพิเศษและรอบที่ออกไปแล้ว */
export type RoundRow = { day: string; depart: string; departedAt: string | null; returnedAt: string | null };
export type RoundState = 'open' | 'out' | 'back';
export type Stop = Order & { delivery: Delivery };
export type Round = { depart: string; state: RoundState; regular: boolean; departedAt: string | null; returnedAt: string | null; stops: Stop[] };

/** ข้อมูลร้านที่เก็บไว้จากรุ่นก่อนยังไม่มีเรื่องจัดส่ง */
export const NO_DELIVERY: DeliveryRules = { times: [], capacity: 10, fee: 0 };
export const isDepart = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** เวลาออกจริง รอบที่เวลาก่อนเวลาตัดวันเป็นของคืนถัดไปในวันขายเดียวกัน */
export function departAt(day: string, depart: string, cutoff: string): Date {
  const at = Date.parse(`${day}T${depart}:00+07:00`);
  return new Date(depart < cutoff ? at + 86400000 : at);
}

export const isStop = (o: Order): o is Stop => o.delivery != null && o.status !== 'cancelled';

export function roundsOf(day: string, rules: DeliveryRules, rows: RoundRow[], orders: Order[], cutoff: string): Round[] {
  const today = rows.filter((r) => r.day === day);
  const stops = orders.filter(isStop).filter((o) => o.delivery.day === day);
  const times = new Set([...rules.times, ...today.map((r) => r.depart), ...stops.map((o) => o.delivery.depart)]);
  return [...times]
    .sort((a, b) => departAt(day, a, cutoff).getTime() - departAt(day, b, cutoff).getTime())
    .map((depart) => {
      const row = today.find((r) => r.depart === depart);
      return {
        depart, regular: rules.times.includes(depart), departedAt: row?.departedAt ?? null, returnedAt: row?.returnedAt ?? null,
        state: row?.returnedAt ? 'back' : row?.departedAt ? 'out' : 'open',
        stops: stops.filter((o) => o.delivery.depart === depart).sort((a, b) => a.delivery.position - b.delivery.position),
      };
    });
}

export type RoundBlock = 'gone' | 'full' | 'past';
/** เหตุผลที่ใส่ออเดอร์ในรอบนี้ไม่ได้ รอบที่เลยเวลาแต่มีของรออยู่ยังเพิ่มได้ เพราะเจ้าของยังไม่ออก */
export function roundBlock(round: Round, day: string, capacity: number, cutoff: string, now: Date): RoundBlock | null {
  if (round.state !== 'open') return 'gone';
  if (round.stops.length >= capacity) return 'full';
  return round.stops.length === 0 && departAt(day, round.depart, cutoff) < now ? 'past' : null;
}

/** ตำแหน่งใหม่เมื่อเลื่อนจุดที่ index ขึ้นหนึ่งขั้น */
export function positionAbove(stops: Stop[], index: number): number {
  const above = stops[index - 1]!.delivery.position;
  const before = stops[index - 2]?.delivery.position;
  return before === undefined ? above - 60000 : (before + above) / 2;
}

/** ลิงก์ที่ลูกค้าส่งมาแม่นกว่าที่อยู่ */
export const navigateUrl = (d: Pick<DeliveryDraft, 'mapUrl' | 'address'>) =>
  d.mapUrl || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(d.address)}`;

/** รับเฉพาะลิงก์ https คืน null ถ้าไม่ใช่ */
export function parseMapUrl(text: string): string | null {
  const url = URL.parse(text.trim());
  return url?.protocol === 'https:' ? url.href : null;
}
