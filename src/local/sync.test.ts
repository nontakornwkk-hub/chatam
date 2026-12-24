import { beforeEach, describe, expect, it } from 'vitest';
import { AuthError, type Backend, OfflineError, RejectedError } from '../backend';
import type { Op, Order } from '../domain/order';
import { db } from './db';
import { enqueue } from './outbox';
import { nextQueueNo } from './queue-number';
import { flush, refreshQueue, retryFailed } from './sync';

const order = (id: string, over: Partial<Order> = {}): Order => ({
  id, queueNo: 'A001', businessDay: '2026-12-23', source: 'counter', service: 'takeaway', status: 'waiting', lines: [], note: '',
  subtotal: 0, discount: 0, total: 0, payMethod: 'cash', received: 0, createdAt: '2026-12-23T03:00:00.000Z', doneAt: null, cancelReason: null, member: null, ...over });
const create = (id: string, over: Partial<Order> = {}): Op =>
  ({ opId: `create-${id}`, at: '2026-12-23T03:00:00.000Z', kind: 'create_order', order: order(id, over), deviceId: 'd1' });
const done = (id: string): Op => ({ opId: `done-${id}`, at: '2026-12-23T03:05:00.000Z', kind: 'set_status', orderId: id, status: 'done' });

/** เซิร์ฟเวอร์จำลองที่จำว่าได้รับอะไร และทำให้ล้มได้ตามต้องการ */
class FakeServer {
  received: string[] = [];
  applied = new Set<string>();
  queue: Order[] = [];
  fail: (op: Op) => Error | null = () => null;
  loseReply = false;
  onQueue: () => Promise<void> = async () => {};
  backend = {
    call: async (fn: string, args: { op: Op }) => {
      await Promise.resolve();
      if (fn === 'get_queue') { const snapshot = structuredClone(this.queue); await this.onQueue(); return snapshot; }
      const error = this.fail(args.op);
      if (error) throw error;
      this.received.push(args.op.opId);
      const duplicate = this.applied.has(args.op.opId);
      this.applied.add(args.op.opId);
      if (this.loseReply) { this.loseReply = false; throw new OfflineError('lost'); }
      return { applied: !duplicate, duplicate, queueNo: 'B007', businessDay: '2026-12-24' };
    },
  } as unknown as Backend;
}
let server: FakeServer;
beforeEach(async () => { server = new FakeServer(); await Promise.all(db.tables.map((t) => t.clear())); });

describe('outbox', () => {
  it('stores the op and shows the order change together', async () => {
    await enqueue(create('a'));
    await enqueue(done('a'));
    expect(await db.orders.get('a')).toMatchObject({ status: 'done', doneAt: '2026-12-23T03:05:00.000Z' });
    await enqueue({ opId: 'x', at: '2026-12-23T03:06:00.000Z', kind: 'cancel_order', orderId: 'a', reason: 'กดผิด' });
    expect(await db.orders.get('a')).toMatchObject({ status: 'cancelled', cancelReason: 'กดผิด' });
    expect(await db.outbox.count()).toBe(3);
  });
  it('keeps one bill when the same sale is submitted twice', async () => {
    await Promise.all([enqueue(create('a')), enqueue({ ...create('a'), opId: 'other' })]);
    expect([await db.outbox.count(), await db.orders.count()]).toEqual([1, 1]);
  });
});

describe('sending', () => {
  it('keeps offline bills and sends them in order later', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `o${i}`);
    server.fail = () => new OfflineError('x');
    for (const id of ids) await enqueue(create(id));
    expect(await flush(server.backend)).toEqual({ sent: 0, pending: 10, failed: 0, needsLogin: false });
    server.fail = () => null;
    expect(await flush(server.backend)).toEqual({ sent: 10, pending: 0, failed: 0, needsLogin: false });
    expect(server.received).toEqual(ids.map((id) => `create-${id}`));
  });
  it('resends the same op when the reply was lost', async () => {
    await enqueue(create('a'));
    server.loseReply = true;
    expect((await flush(server.backend)).pending).toBe(1);
    expect((await flush(server.backend)).pending).toBe(0);
    expect(server.received).toEqual(['create-a', 'create-a']);
    expect(server.applied.size).toBe(1);
  });
  it('sets a refused op aside, keeps it, and sends the rest', async () => {
    for (const id of ['a', 'bad', 'c']) await enqueue(create(id));
    server.fail = (op) => (op.opId === 'create-bad' ? new RejectedError('TOTAL_MISMATCH') : null);
    expect(await flush(server.backend)).toMatchObject({ sent: 2, pending: 0, failed: 1 });
    expect((await db.outbox.toArray()).map((r) => [r.opId, r.failed])).toEqual([['create-bad', 'TOTAL_MISMATCH']]);
    server.fail = () => null;
    await retryFailed();
    expect(await flush(server.backend)).toMatchObject({ sent: 1, failed: 0 });
  });
  it('waits for a new login without losing anything', async () => {
    for (const id of ['a', 'b']) await enqueue(create(id));
    server.fail = () => new AuthError('x');
    expect(await flush(server.backend)).toEqual({ sent: 0, pending: 2, failed: 0, needsLogin: true });
    server.fail = () => null;
    expect(await flush(server.backend)).toEqual({ sent: 2, pending: 0, failed: 0, needsLogin: false });
  });
  it('sends each op once when two tabs send together', async () => {
    for (const id of ['a', 'b', 'c']) await enqueue(create(id));
    const [x, y] = await Promise.all([flush(server.backend), flush(server.backend)]);
    expect(x.sent + y.sent).toBe(3);
    expect(server.received).toEqual(['create-a', 'create-b', 'create-c']);
  });
  it('takes the queue number and day the server decided', async () => {
    await enqueue(create('a', { queueNo: '' }));
    await flush(server.backend);
    expect(await db.orders.get('a')).toMatchObject({ queueNo: 'B007', businessDay: '2026-12-24' });
  });
});

describe('queue numbers', () => {
  it('never repeats a number', async () => {
    const all = await Promise.all(Array.from({ length: 20 }, () => nextQueueNo('2026-12-23', null)));
    expect(new Set(all).size).toBe(20);
    expect(all).toContain('A020');
  });
  it('restarts each day and continues from the server', async () => {
    await nextQueueNo('2026-12-23', null);
    expect(await nextQueueNo('2026-12-24', null)).toBe('A001');
    expect(await nextQueueNo('2026-12-25', 12)).toBe('A013');
    expect(await nextQueueNo('2026-12-25', 5)).toBe('A014');
  });
});

describe('refreshing the queue', () => {
  it('replaces what was sent but keeps unsent work', async () => {
    await enqueue(create('sent')); await enqueue(create('gone'));
    await flush(server.backend);
    await enqueue(done('sent')); await enqueue(create('new'));
    server.queue = [order('sent'), order('other')];
    await refreshQueue(server.backend);
    expect((await db.orders.toArray()).map((o) => [o.id, o.status]).sort()).toEqual([['new', 'waiting'], ['other', 'waiting'], ['sent', 'done']]);
  });
  it('does not undo a change that was sent while the queue was loading', async () => {
    await enqueue(create('a')); await flush(server.backend);
    server.queue = [order('a')];
    server.onQueue = async () => { await enqueue(done('a')); await flush(server.backend); };
    await refreshQueue(server.backend);
    expect((await db.orders.get('a'))!.status).toBe('done');
  });
});
