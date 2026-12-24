import { getBackend } from '../../backend';
import type { Catalog } from '../../domain/api';
import { businessDay } from '../../domain/business-day';
import type { DeliveryDraft } from '../../domain/delivery';
import type { SalePrice } from '../../domain/member';
import type { Satang } from '../../domain/money';
import type { Order, PayMethod } from '../../domain/order';
import { getConnection } from '../../local/connection';
import { db, deviceId } from '../../local/db';
import { enqueue } from '../../local/outbox';
import { nextQueueNo, raiseCounter } from '../../local/queue-number';
import { flush } from '../../local/sync';
import type { Cart } from './use-cart';

export type SaleInput = {
  orderId: string;
  cart: Pick<Cart, 'lines' | 'service' | 'note' | 'table'> & { delivery?: DeliveryDraft | null };
  /** ยอดที่ลูกค้าเห็นตอนจ่าย รวมค่าส่งแล้ว */
  price: SalePrice;
  payMethod: PayMethod;
  received: Satang | null;
  /** บิลอยู่ในเครื่องแล้ว แม้ยังรอเลขคิวจากเซิร์ฟเวอร์ */
  onSaved?: () => void;
};
const inFlight = new Map<string, Promise<Order>>();

/** กดซ้ำด้วยรหัสบิลเดิมได้บิลเดิมเสมอ */
export function submitSale(input: SaleInput): Promise<Order> {
  const running = inFlight.get(input.orderId);
  if (running) return running;
  const sale = sell(input);
  inFlight.set(input.orderId, sale);
  sale.catch(() => inFlight.delete(input.orderId)); // บันทึกไม่สำเร็จให้กดใหม่ได้
  return sale;
}

async function sell({ orderId, cart, price, payMethod, received, onSaved }: SaleInput): Promise<Order> {
  const [catalog, device] = [(await db.getMeta('catalog')) as Catalog, await deviceId()];
  const now = new Date();
  const day = businessDay(now, catalog.settings.dayCutoff);
  const isMain = catalog.devices.find((d) => d.id === device)?.isMain ?? false;
  const { lines, service, note, table, delivery } = cart;
  const order: Order = {
    id: orderId, queueNo: isMain ? await nextQueueNo(day, await serverLast(day)) : '', businessDay: day, source: 'counter', service,
    status: 'waiting', lines, note: note.trim(), ...price, payMethod, received, createdAt: now.toISOString(),
    doneAt: null, cancelReason: null, table,
    ...(service === 'delivery' && delivery && { delivery: { ...delivery, status: 'pending' as const, reason: null, settledAt: null, position: now.getTime() } }),
  };
  await enqueue({ opId: crypto.randomUUID(), at: order.createdAt, kind: 'create_order', order, deviceId: device });
  onSaved?.();
  if (!isMain) await flush(getBackend()).catch(console.error); // เซิร์ฟเวอร์เป็นผู้ออกเลขคิวให้เครื่องอื่น
  return (await db.orders.get(orderId)) ?? order;
}

/** ถามเลขล่าสุดเมื่อยังไม่เคยถามหลังดึงข้อมูลร้าน คำตอบที่มาช้ายังใช้กับบิลถัดไป */
async function serverLast(day: string): Promise<number | null> {
  if (getConnection() !== 'online' || (await db.counters.get(day))?.checked) return null;
  const ask = getBackend().call<{ last: number }>('last_queue_no', { prefix: 'A', day }).then(async (r) => { await raiseCounter(day, r.last); return r.last; }).catch(() => null);
  return Promise.race([ask, new Promise<null>((done) => setTimeout(done, 1500, null))]);
}
