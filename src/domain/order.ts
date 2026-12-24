import type { CartLine } from './cart';
import type { OrderMember } from './member';
import type { Satang } from './money';
import type { OrderTable } from './table';

export type OrderStatus = 'waiting' | 'done' | 'cancelled';
export type PayMethod = 'cash' | 'promptpay';
export type ServiceType = 'dine_in' | 'takeaway';
export type Order = {
  id: string;
  queueNo: string;
  businessDay: string;
  source: 'counter';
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
};

export type Op = { opId: string; at: string } & (
  | { kind: 'create_order'; order: Order; deviceId: string }
  | { kind: 'set_status'; orderId: string; status: 'waiting' | 'done' }
  | { kind: 'cancel_order'; orderId: string; reason: string }
  | { kind: 'set_table'; orderId: string; table: OrderTable | null }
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
