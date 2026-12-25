import { useLiveQuery } from 'dexie-react-hooks';
import type { Order } from '../../domain/order';
import { tableLabel } from '../../domain/table';
import { db } from '../../local/db';

export type Unpaid = { key: string; title: string; tableId: string | null; orders: Order[] };
/** บิลที่ยังไม่ได้รับเงิน รวมตามโต๊ะ บิลที่มารับเองแยกใบ */
export function groupUnpaid(orders: Order[]): Unpaid[] {
  const groups = new Map<string, Unpaid>();
  for (const o of orders) {
    if (!o.unpaid || o.status === 'cancelled') continue;
    const key = o.table?.id ?? o.id;
    const group = groups.get(key) ?? { key, title: o.table ? tableLabel(o.table) : `${o.queueNo || 'รอเลข'}${o.pickup?.name ? ` ${o.pickup.name}` : ''}`, tableId: o.table?.id ?? null, orders: [] };
    group.orders.push(o);
    groups.set(key, group);
  }
  return [...groups.values()];
}
export const useUnpaid = () => groupUnpaid(useLiveQuery(() => db.orders.orderBy('createdAt').toArray()) ?? []);
