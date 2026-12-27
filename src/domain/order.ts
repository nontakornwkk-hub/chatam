import type { CartLine } from './cart';
import { type Delivery, type DeliveryStatus, departAt } from './delivery';
import type { OrderMember } from './member';
import type { Satang } from './money';
import type { OrderTable } from './table';

export type OrderStatus = 'waiting' | 'done' | 'cancelled';
/** ทางที่เงินเข้าร้านจริง */
export type PaidBy = 'cash' | 'promptpay';
/** mixed คือเงินสดกับพร้อมเพย์ในบิลเดียว credit คือสมาชิกติดหนี้ไว้ */
export type PayMethod = PaidBy | 'mixed' | 'credit';
export const PAY_NAMES: Record<PayMethod, string> = { cash: 'เงินสด', promptpay: 'พร้อมเพย์', mixed: 'เงินสด + พร้อมเพย์', credit: 'ติดหนี้' };
export type ServiceType = 'dine_in' | 'takeaway' | 'delivery';
export const SERVICE_NAMES: Record<ServiceType, string> = { takeaway: 'กลับบ้าน', dine_in: 'ทานที่ร้าน', delivery: 'จัดส่ง' };
export type Order = {
  id: string;
  queueNo: string;
  businessDay: string;
  /** table คือลูกค้าสแกนสั่งเองที่โต๊ะ online คือสั่งล่วงหน้าจากร้านออนไลน์ */
  source: 'counter' | 'table' | 'online';
  service: ServiceType;
  status: OrderStatus;
  lines: CartLine[];
  note: string;
  subtotal: Satang;
  discount: Satang;
  total: Satang;
  payMethod: PayMethod;
  /** เงินสดที่รับมา บิลจ่ายผสมส่วนที่เหลือคือเงินโอน */
  received: Satang | null;
  createdAt: string;
  doneAt: string | null;
  cancelReason: string | null;
  member: OrderMember | null;
  /** บิลที่เก็บในเครื่องจากรุ่นก่อนไม่มีช่องนี้ */
  table?: OrderTable | null;
  /** มีเฉพาะบิลจัดส่ง ค่าส่งรวมอยู่ใน total แล้ว */
  delivery?: Delivery;
  /** ลูกค้านัดมารับเอง at คือเวลาเริ่มรอบ */
  pickup?: Pickup | null;
  /** เข้าคิวแล้วแต่ยังไม่ได้รับเงิน */
  unpaid?: boolean;
  /** รหัสสลิปที่ลูกค้าแนบ */
  slip?: string | null;
  promo?: string;
};
export type Pickup = { at: string; name: string; phone: string };

export type Op = { opId: string; at: string } & (
  | { kind: 'create_order'; order: Order; deviceId: string }
  | { kind: 'set_status'; orderId: string; status: 'waiting' | 'done' }
  | { kind: 'cancel_order'; orderId: string; reason: string }
  | { kind: 'set_table'; orderId: string; table: OrderTable | null }
  /** to ย้ายไปรอบอื่น */
  | { kind: 'set_delivery'; orderId: string; status: DeliveryStatus; reason: string | null; to?: { day: string; depart: string } }
  | { kind: 'move_stop'; orderId: string; position: number }
  | { kind: 'mark_stop'; orderId: string; loaded?: boolean; linkSent?: boolean }
);

const moves: Record<OrderStatus, OrderStatus[]> = {
  waiting: ['done', 'cancelled'],
  done: ['waiting', 'cancelled'],
  cancelled: [],
};

export function canMove(from: OrderStatus, to: OrderStatus): boolean {
  return moves[from].includes(to);
}

export function waitLevel(createdAt: string, now: Date, warnMin: number, lateMin: number): 'ok' | 'warn' | 'late' {
  const minutes = (now.getTime() - Date.parse(createdAt)) / 60000;
  return minutes >= lateMin ? 'late' : minutes >= warnMin ? 'warn' : 'ok';
}

/** บิลจัดส่งควรเริ่มทำก่อนออกเท่านี้ */
const PREP_MS = 20 * 60000;

/** เวลาที่ต้องเสร็จ มีเฉพาะบิลที่สั่งล่วงหน้า */
const promisedAt = (o: Order, cutoff: string) => (o.delivery ? departAt(o.delivery.day, o.delivery.depart, cutoff).getTime() : o.pickup ? Date.parse(o.pickup.at) : null);

/** เวลาที่ควรเริ่มทำ ใช้เรียงคิว บิลที่สั่งล่วงหน้าจึงไม่ขวางบิลหน้าร้าน */
export function dueTime(o: Order, cutoff: string): number {
  const [created, promised] = [Date.parse(o.createdAt), promisedAt(o, cutoff)];
  return promised === null ? created : Math.max(created, promised - PREP_MS);
}

export function dueLevel(o: Order, now: Date, warnMin: number, lateMin: number, cutoff: string): 'ok' | 'warn' | 'late' {
  const promised = promisedAt(o, cutoff);
  if (promised === null) return waitLevel(o.createdAt, now, warnMin, lateMin);
  const left = promised - now.getTime();
  return left <= 0 ? 'late' : left <= PREP_MS ? 'warn' : 'ok';
}

/** รวมจำนวนแต่ละเมนูจากทุกบิล มากสุดขึ้นก่อน */
export function prepTotals(orders: Order[]): { productId: string; name: string; qty: number }[] {
  const totals = new Map<string, { productId: string; name: string; qty: number }>();
  for (const { productId, name, qty } of orders.flatMap((o) => o.lines)) {
    const seen = totals.get(productId);
    if (seen) seen.qty += qty;
    else totals.set(productId, { productId, name, qty });
  }
  return [...totals.values()].sort((a, b) => b.qty - a.qty);
}

export type PaidParts = Record<PaidBy | 'credit', Satang>;
/** ยอดของบิลแยกตามทางที่จ่าย รวมกันเท่ากับ total เสมอ */
export function paidParts({ payMethod, received, total }: Pick<Order, 'payMethod' | 'received' | 'total'>): PaidParts {
  const cash = payMethod === 'cash' ? total : payMethod === 'mixed' ? Math.min(total, received ?? 0) : 0;
  const credit = payMethod === 'credit' ? total : 0;
  return { cash, credit, promptpay: total - cash - credit };
}

/** จ่ายหลายบิลพร้อมกัน เงินสดเติมบิลแรกให้เต็มก่อน มีบิลจ่ายผสมได้ไม่เกินหนึ่งใบ */
export function spreadCash<T extends { total: Satang }>(bills: T[], cash: Satang): (T & { payMethod: PayMethod; received: Satang | null })[] {
  let left = cash;
  return bills.map((b) => {
    const part = Math.min(b.total, left);
    left -= part;
    return { ...b, payMethod: part === b.total ? 'cash' : part > 0 ? 'mixed' : 'promptpay', received: part === b.total || part > 0 ? part : null };
  });
}

/** จำนวนเงินที่ยังไม่ได้รับ */
export const owed = (orders: Order[]) => orders.reduce((s, o) => s + (o.unpaid && o.status !== 'cancelled' ? o.total : 0), 0);

export function formatQueueNo(prefix: 'A' | 'B', n: number): string {
  return prefix + String(n).padStart(3, '0');
}
