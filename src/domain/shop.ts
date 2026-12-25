import { type CartLine, priceCart } from './cart';
import { departAt, type Spot } from './delivery';
import { formatBaht, type Satang } from './money';

/** รหัสของร้านออนไลน์ อยู่ที่เดียวกับรหัสโต๊ะ รหัสโต๊ะเป็นเลขฐานสิบหกจึงไม่ชนกัน */
export const SHOP_CODE = 'shop';
export const SHOP_PATH = `/t/${SHOP_CODE}`;

export type OrderKind = 'table' | 'pickup' | 'delivery';
/** step นาทีต่อรอบ capacity ชิ้นต่อรอบ pieceMin นาทีที่ใช้ทำหนึ่งชิ้น */
export type PickupRules = { on: boolean; /** รับจัดส่งจากร้านออนไลน์ */ ship: boolean; from: string; to: string; step: number; capacity: number; pieceMin: number };
export const DEFAULT_PICKUP: PickupRules = { on: true, ship: true, from: '10:00', to: '20:00', step: 30, capacity: 10, pieceMin: 2 };

/** value เป็นสตางค์หรือเปอร์เซ็นต์ max 0 คือไม่จำกัดครั้ง ends ว่างคือไม่หมดอายุ */
export type Promo = { code: string; kind: 'baht' | 'percent'; value: number; min: Satang; max: number; ends: string };
export type PromoProblem = 'none' | 'min' | 'ended' | 'used';
export type Banner = { id: string; tag: string; title: string; text: string; productId: string | null };

/** orders และ pieces คืองานที่อยู่ก่อนหน้าในรอบนั้น */
export type Slot = { time: string; day: string; at: string; left: number; orders: number; pieces: number };
export type Slots = { now: string; pickup: Slot[]; delivery: Slot[] };
export type Contact = { name: string; phone: string; address?: string; pin?: Spot | null; note?: string; meters?: number | null };
export type Address = { id: string; label: string; text: string; pin: Spot | null; note: string };
export const MAX_ADDRESSES = 5;

/** ราคาที่เซิร์ฟเวอร์คิดให้ตะกร้านี้ */
export type Quote = {
  subtotal: Satang; discount: Satang; fee: Satang; total: Satang;
  promo: { amount: Satang; problem: PromoProblem | null } | null;
  /** ส่วนลดจากแต้ม ว่างเมื่อไม่ได้ใช้หรือใช้ไม่ได้ */ reward: Satang; earned: number;
  meters: number | null; far: boolean; /** ต้องปักหมุดก่อนจึงคิดค่าส่งได้ */ needPin: boolean;
  payload: string | null;
};

export type AskKind = 'staff' | 'bill' | 'counter' | 'slip';
export const ASK_NAMES: Record<AskKind, string> = { staff: 'เรียกพนักงาน', bill: 'ขอเช็คบิล', counter: 'จะจ่ายที่เคาน์เตอร์', slip: 'ส่งสลิปแล้ว' };
/** คำขอจากโต๊ะที่เจ้าของยังไม่ได้จัดการ */
export type TableAsk = { id: string; table: { id: string; name: string }; kind: AskKind; bills: string[]; total: Satang; at: string };

export const MAX_SLIP_BYTES = 400 * 1024;

/** เวลาทุกรอบของวันขายนั้น ร้านที่ปิดหลังเที่ยงคืนนับเป็นวันเดียวกัน */
export function slotTimes({ on, from, to, step }: PickupRules, day: string, cutoff: string): { time: string; at: Date }[] {
  if (!on) return [];
  const [start, end] = [departAt(day, from, cutoff).getTime(), departAt(day, to, cutoff).getTime()];
  const times: { time: string; at: Date }[] = [];
  for (let at = start; at <= end && times.length < 200; at += step * 60_000) times.push({ time: new Date(at + 7 * 3600_000).toISOString().slice(11, 16), at: new Date(at) });
  return times;
}

/** เวลาที่น่าจะได้ของ คิดจากงานที่อยู่ก่อนหน้า */
export const readyAt = (slot: Pick<Slot, 'at' | 'pieces'>, now: number, pieceMin: number) => new Date(Math.max(Date.parse(slot.at), now) + slot.pieces * pieceMin * 60_000);

/** used คือจำนวนบิลที่ใช้โค้ดนี้ไปแล้ว */
export function checkPromo(promos: Promo[], code: string, subtotal: Satang, today: string, used: number): { promo: Promo | null; problem: PromoProblem | null } {
  const promo = promos.find((p) => p.code === normalCode(code));
  if (!promo) return { promo: null, problem: 'none' };
  const problem = promo.ends && promo.ends < today ? 'ended' : promo.max > 0 && used >= promo.max ? 'used' : subtotal < promo.min ? 'min' : null;
  return { promo, problem };
}
export const normalCode = (code: string) => code.trim().toUpperCase();
export const promoOff = (lines: CartLine[], promo: Promo) => priceCart(lines, { kind: promo.kind, value: promo.value }).discount;
export const promoText = (p: Promo) => `ลด ${p.kind === 'baht' ? `${formatBaht(p.value)} บาท` : `${p.value}%`}${p.min ? ` เมื่อซื้อครบ ${formatBaht(p.min)} บาท` : ''}`;
