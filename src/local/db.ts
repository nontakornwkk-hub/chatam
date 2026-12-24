import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Catalog } from '../domain/api';
import type { CartLine, Discount } from '../domain/cart';
import type { DeliveryDraft } from '../domain/delivery';
import type { BillMember } from '../domain/member';
import type { Op, Order, ServiceType } from '../domain/order';
import type { OrderTable } from '../domain/table';

export type OutboxRow = { seq: number; opId: string; orderId: string; op: Op; failed: string | null };
export type HeldBill = { id: string; heldAt: string; lines: CartLine[]; discount: Discount; service: ServiceType; note: string; member?: BillMember | null; table?: OrderTable | null; delivery?: DeliveryDraft | null };
type Meta = { catalog: Catalog; signedIn: boolean; deviceId: string };

export class LocalDb extends Dexie {
  meta!: Table<{ key: string; value: unknown }, string>;
  orders!: EntityTable<Order, 'id'>;
  outbox!: EntityTable<OutboxRow, 'seq'>;
  heldBills!: EntityTable<HeldBill, 'id'>;
  counters!: EntityTable<{ day: string; last: number; checked?: boolean }, 'day'>;

  constructor(name = 'chatam') {
    super(name);
    this.version(1).stores({ meta: 'key', orders: 'id, status, createdAt', outbox: '++seq, &opId, orderId', heldBills: 'id, heldAt', counters: 'day' });
  }
  async getMeta<K extends keyof Meta>(key: K): Promise<Meta[K] | undefined> {
    return (await this.meta.get(key))?.value as Meta[K] | undefined;
  }
  async setMeta<K extends keyof Meta>(key: K, value: Meta[K]) {
    await this.meta.put({ key, value });
  }
}

export const db = new LocalDb();

export function deviceId(): Promise<string> {
  return db.transaction('rw', db.meta, async () => {
    const known = await db.getMeta('deviceId');
    if (known) return known;
    const id = crypto.randomUUID();
    await db.setMeta('deviceId', id);
    return id;
  });
}
