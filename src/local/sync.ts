import { useLiveQuery } from 'dexie-react-hooks';
import { AuthError, type Backend, RejectedError } from '../backend';
import type { OpResult } from '../domain/api';
import type { Order } from '../domain/order';
import { refreshCatalog } from './catalog';
import { setConnection, useConnection } from './connection';
import { db } from './db';
import { refreshTableOrders } from './table-orders';
import { changeClock, onEnqueue, touchedSince } from './outbox';

export type FlushResult = { sent: number; pending: number; failed: number; needsLogin: boolean };

let chain: Promise<unknown> = Promise.resolve();
/** ให้ส่งทีละแท็บ เบราว์เซอร์ที่ไม่มี Web Locks ใช้คิวในหน้าแทน */
function exclusively<T>(work: () => Promise<T>): Promise<T> {
  if (navigator.locks) return navigator.locks.request('chatam-sync', work) as Promise<T>;
  const next = chain.then(work, work);
  chain = next.catch(() => {});
  return next;
}

export function flush(backend: Backend): Promise<FlushResult> {
  return exclusively(async () => {
    let sent = 0;
    let needsLogin = false;
    for (;;) {
      const row = await db.outbox.orderBy('seq').filter((r) => r.failed === null).first();
      if (!row) break;
      try {
        const result = await backend.call<OpResult>('apply_op', { op: row.op });
        await db.transaction('rw', db.outbox, db.orders, async () => {
          await db.outbox.delete(row.seq);
          if (row.op.kind === 'create_order') await db.orders.update(row.orderId, { queueNo: result.queueNo, businessDay: result.businessDay });
        });
        sent++;
        setConnection('online');
      } catch (e) {
        if (e instanceof RejectedError) {
          await db.outbox.update(row.seq, { failed: e.code });
          continue;
        }
        needsLogin = e instanceof AuthError;
        setConnection(needsLogin ? 'login' : 'offline');
        break;
      }
    }
    const failed = await db.outbox.filter((r) => r.failed !== null).count();
    return { sent, pending: (await db.outbox.count()) - failed, failed, needsLogin };
  });
}

export async function retryFailed(): Promise<void> {
  await db.outbox.filter((r) => r.failed !== null).modify({ failed: null });
}

/** แทนคิวในเครื่องด้วยของเซิร์ฟเวอร์ ยกเว้นออเดอร์ที่มีงานยังไม่ส่งหรือเพิ่งแก้ */
export async function refreshQueue(backend: Backend): Promise<void> {
  const since = changeClock();
  const unsent = async () => (await db.outbox.toArray()).map((r) => r.orderId);
  const before = await unsent();
  const remote = await backend.call<Order[]>('get_queue');
  await db.transaction('rw', db.outbox, db.orders, async () => {
    const keep = new Set([...before, ...(await unsent()), ...touchedSince(since)]);
    await db.orders.filter((o) => !keep.has(o.id)).delete();
    await db.orders.bulkPut(remote.filter((o) => !keep.has(o.id)));
  });
}

export function startSync(backend: Backend): () => void {
  const send = () => void flush(backend).catch(console.error);
  onEnqueue(send);
  const stopWatching = backend.onQueueChange(async (change) => {
    if (change.queue) await Promise.all([refreshQueue(backend), refreshTableOrders(backend)]);
    if (change.catalog) await refreshCatalog(backend);
  }, (c) => {
    setConnection(c);
    if (c === 'online') send();
  });
  const timer = setInterval(async () => {
    if ((await db.outbox.count()) > 0) send();
  }, 15000);
  window.addEventListener('online', send);
  window.addEventListener('focus', send);
  send();
  return () => {
    onEnqueue(() => {});
    stopWatching();
    clearInterval(timer);
    window.removeEventListener('online', send);
    window.removeEventListener('focus', send);
  };
}

export function useSyncState() {
  const connection = useConnection();
  const rows = useLiveQuery(() => db.outbox.toArray()) ?? [];
  const failed = rows.filter((r) => r.failed !== null);
  return {
    online: connection !== 'offline',
    needsLogin: connection === 'login',
    pending: rows.length - failed.length,
    pendingBills: new Set(rows.filter((r) => r.failed === null).map((r) => r.orderId)).size,
    failed: failed.length,
    failedCodes: [...new Set(failed.map((r) => r.failed!))],
  };
}
