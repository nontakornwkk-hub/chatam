import type { CartLine } from './cart';
import { type Delivery, type DeliveryStatus, departAt } from './delivery';
import type { OrderMember } from './member';
import type { Satang } from './money';
import type { OrderTable } from './table';

export type OrderStatus = 'waiting' | 'done' | 'cancelled';
export type PayMethod = 'cash' | 'promptpay';
export type ServiceType = 'dine_in' | 'takeaway' | 'delivery';
export const SERVICE_NAMES: Record<ServiceType, string> = { takeaway: 'กลับบ้าน', dine_in: 'ทานที่ร้าน', delivery: 'จัดส่ง' };
export type Order = {
  id: string;
  queueNo: string;
  businessDay: string;
  /** table คือลูกค้าสแกนสั่งเองที่โต๊ะ */
  source: 'counter' | 'table';
  service: ServiceType;
  status: OrderStatus;
  lines: CartLine[];
  note: string;
  subtotal: Satang;
  discount: Satang;
  total: Satang;
  payMethod: PayMethod;
  received: Satang | null;
  createdAt: string;
  doneAt: string | null;
  cancelReason: string | null;
  member: OrderMember | null;
  /** บิลที่เก็บในเครื่องจากรุ่นก่อนไม่มีช่องนี้ */
  table?: OrderTable | null;
  /** มีเฉพาะบิลจัดส่ง ค่าส่งรวมอยู่ใน total แล้ว */
  delivery?: Delivery;
};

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

/** เวลาที่ควรเริ่มทำ ใช้เรียงคิว บิลจัดส่งที่สั่งล่วงหน้าจึงไม่ขวางบิลหน้าร้าน */
export function dueTime(o: Order, cutoff: string): number {
  const created = Date.parse(o.createdAt);
  return o.delivery ? Math.max(created, departAt(o.delivery.day, o.delivery.depart, cutoff).getTime() - PREP_MS) : created;
}

export function dueLevel(o: Order, now: Date, warnMin: number, lateMin: number, cutoff: string): 'ok' | 'warn' | 'late' {
  if (!o.delivery) return waitLevel(o.createdAt, now, warnMin, lateMin);
  const left = departAt(o.delivery.day, o.delivery.depart, cutoff).getTime() - now.getTime();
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

export function formatQueueNo(prefix: 'A' | 'B', n: number): string {
  return prefix + String(n).padStart(3, '0');
}
