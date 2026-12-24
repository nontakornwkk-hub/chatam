import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Bootstrap, OpResult, QueueVersion } from '../../src/domain/api';
import { businessDay } from '../../src/domain/business-day';
import type { Order } from '../../src/domain/order';
import { cancelOp, count, createOp, order, post, rpc, statusOp } from './helpers';

const apply = (op: unknown) => rpc<OpResult>('apply_op', { op });
const orders = () => count('SELECT COUNT(*) n FROM orders');
const payments = () => count('SELECT COUNT(*) n FROM payments');

beforeEach(async () => {
  await env.DB.batch(['order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'devices'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe('creating orders', () => {
  it('applies the same op once', async () => {
    const op = createOp(order());
    expect(await apply(op)).toMatchObject({ applied: true, duplicate: false, queueNo: 'A001' });
    expect(await apply(op)).toMatchObject({ duplicate: true, queueNo: 'A001' });
    expect([await orders(), await payments()]).toEqual([1, 1]);
  });
  it('applies parallel copies once', async () => {
    const op = createOp(order());
    const results = await Promise.all([apply(op), apply(op), apply(op)]);
    expect(results.filter((r) => r.applied)).toHaveLength(1);
    expect([await orders(), await payments()]).toEqual([1, 1]);
  });
  it('ignores a new op for an existing order', async () => {
    const o = order();
    await apply(createOp(o));
    expect(await apply(createOp(o))).toMatchObject({ applied: false, duplicate: true });
    expect([await orders(), await payments()]).toEqual([1, 1]);
  });
  it('leaves nothing behind when the last statement fails, and answers 503', async () => {
    await env.DB.prepare(`CREATE TRIGGER boom BEFORE UPDATE OF queue_version ON settings BEGIN SELECT RAISE(ABORT, 'boom'); END`).run();
    const op = createOp(order());
    expect((await post('apply_op', { op })).status).toBe(503);
    await env.DB.prepare('DROP TRIGGER boom').run();
    expect([await orders(), await payments(), await count('SELECT COUNT(*) n FROM applied_ops'), await count('SELECT COUNT(*) n FROM order_items')]).toEqual([0, 0, 0, 0]);
    expect((await apply(op)).applied).toBe(true);
  });
  it('refuses totals that do not add up', async () => {
    for (const bad of [order({ total: 5400 }), order({ subtotal: 9000, total: 9000 }), order({ discount: -100, total: 5600 }), order({ discount: 6000, total: -500 })]) {
      const res = await post('apply_op', { op: createOp(bad) });
      expect([400, 409]).toContain(res.status);
    }
    expect(await (await post('apply_op', { op: createOp(order({ total: 5400 })) })).json()).toEqual({ code: 'TOTAL_MISMATCH' });
    expect(await orders()).toBe(0);
  });
  it('refuses cash that does not cover the total', async () => {
    expect(await (await post('apply_op', { op: createOp(order({ received: 5000 })) })).json()).toEqual({ code: 'CASH_SHORT' });
  });
  it('keeps the price that was charged after the menu price changes', async () => {
    await rpc('save_catalog', { entity: 'category', row: { id: 'c1', name: 'ชา', sort: 0 } });
    await rpc('save_catalog', { entity: 'product', row: { id: 'p1', categoryId: 'c1', name: 'ชาไทย', price: 9900, soldOut: false, imageId: null, sort: 0, optionGroupIds: [] } });
    const o = order();
    await apply(createOp(o));
    const saved = await rpc<Order>('get_order', { id: o.id });
    expect(saved).toEqual({ ...o, businessDay: saved.businessDay, createdAt: saved.createdAt });
  });
  it('does not trust a clock that runs ahead', async () => {
    const o = order();
    const result = await apply(createOp(o, new Date(Date.now() + 86400000).toISOString()));
    expect(result.businessDay).toBe(businessDay(new Date(), '04:00'));
    expect(Date.parse((await rpc<Order>('get_order', { id: o.id })).createdAt)).toBeLessThanOrEqual(Date.now());
  });
  it('keeps the time of a sale made offline earlier', async () => {
    const at = new Date(Date.now() - 2 * 3600000).toISOString();
    const o = order();
    await apply(createOp(o, at));
    expect((await rpc<Order>('get_order', { id: o.id })).createdAt).toBe(at);
  });
  it('numbers other devices without gaps or repeats', async () => {
    const results = await Promise.all([apply(createOp(order({ queueNo: '' }))), apply(createOp(order({ queueNo: '' })))]);
    expect(results.map((r) => r.queueNo).sort()).toEqual(['B001', 'B002']);
    expect(await rpc('last_queue_no', { prefix: 'B', day: results[0]!.businessDay })).toEqual({ last: 2 });
    expect(await rpc('last_queue_no', { prefix: 'A', day: results[0]!.businessDay })).toEqual({ last: 0 });
  });
  it('stores a large order in one request', async () => {
    const lines = Array.from({ length: 60 }, (_, i) => ({ ...order().lines[0]!, id: `line${i}` }));
    const o = order({ lines, subtotal: 330000, total: 330000, received: 330000 });
    await apply(createOp(o));
    expect((await rpc<Order>('get_order', { id: o.id })).lines).toEqual(lines);
  });
});

describe('queue', () => {
  it('lists waiting and recently done orders, oldest first', async () => {
    const [a, b, old] = [order(), order({ queueNo: 'A002' }), order({ queueNo: 'A003' })];
    await apply(createOp(b, new Date(Date.now() - 60000).toISOString()));
    await apply(createOp(a, new Date(Date.now() - 120000).toISOString()));
    await apply(createOp(old));
    await apply(statusOp(old.id, 'done'));
    await env.DB.prepare('UPDATE orders SET done_at = ? WHERE id = ?').bind(new Date(Date.now() - 31 * 60000).toISOString(), old.id).run();
    await apply(statusOp(b.id, 'done'));
    const queue = await rpc<Order[]>('get_queue');
    expect(queue.map((o) => [o.id, o.status])).toEqual([[a.id, 'waiting'], [b.id, 'done']]);
    expect(queue[0]!.lines).toEqual(a.lines);
  });
  it('can move a done order back', async () => {
    const o = order();
    await apply(createOp(o));
    await apply(statusOp(o.id, 'done'));
    expect((await apply(statusOp(o.id, 'waiting'))).applied).toBe(true);
    expect(await rpc<Order>('get_order', { id: o.id })).toMatchObject({ status: 'waiting', doneAt: null });
  });
  it('does not revive a cancelled order', async () => {
    const o = order();
    await apply(createOp(o));
    await apply(cancelOp(o.id));
    expect((await apply(statusOp(o.id, 'done'))).applied).toBe(false);
    expect((await rpc<Order>('get_order', { id: o.id })).status).toBe('cancelled');
  });
  it('needs a reason to cancel and refunds once', async () => {
    const o = order();
    await apply(createOp(o));
    expect((await post('apply_op', { op: cancelOp(o.id, '  ') })).status).toBe(400);
    const [x, y] = await Promise.all([apply(cancelOp(o.id)), apply(cancelOp(o.id))]);
    expect([x.applied, y.applied].filter(Boolean)).toHaveLength(1);
    expect(await count(`SELECT COUNT(*) n FROM payments WHERE kind = 'refund'`)).toBe(1);
    expect(await count(`SELECT amount n FROM payments WHERE kind = 'refund'`)).toBe(5500);
    expect((await rpc<Order>('get_order', { id: o.id })).cancelReason).toBe('กดผิด');
  });
  it('refuses to change an unknown order', async () => {
    const res = await post('apply_op', { op: statusOp(crypto.randomUUID(), 'done') });
    expect([res.status, await res.json()]).toEqual([409, { code: 'ORDER_NOT_FOUND' }]);
  });
  it('changes its version with every order change', async () => {
    const v = async () => (await rpc<QueueVersion>('get_queue_version')).version;
    const before = await v();
    const o = order();
    await apply(createOp(o));
    const created = await v();
    await apply(statusOp(o.id, 'done'));
    expect(created).toBeGreaterThan(before);
    expect(await v()).toBeGreaterThan(created);
  });
  it('lists a whole day including cancelled orders, newest first', async () => {
    const [a, b] = [order(), order({ queueNo: 'A002' })];
    await apply(createOp(a, new Date(Date.now() - 1000).toISOString()));
    const { businessDay: day } = await apply(createOp(b));
    await apply(cancelOp(a.id));
    expect((await rpc<Order[]>('list_orders', { day })).map((o) => o.id)).toEqual([b.id, a.id]);
  });
});

describe('menu and devices', () => {
  it('returns the saved menu and hides archived rows', async () => {
    const group = { id: 'g1', name: 'ความหวาน', required: true, maxSelect: 1, defaultOptionIds: ['o9'], sort: 0 };
    const option = { id: 'o9', groupId: 'g1', name: 'ปกติ', priceDelta: 0, soldOut: false, sort: 0 };
    const product = { id: 'p9', categoryId: 'c9', name: 'โกโก้', price: 5000, soldOut: true, imageId: null, sort: 1, optionGroupIds: ['g1'] };
    await rpc('save_catalog', { entity: 'category', row: { id: 'c9', name: 'นม', sort: 5 } });
    await rpc('save_catalog', { entity: 'optionGroup', row: group });
    await rpc('save_catalog', { entity: 'option', row: option });
    const before = (await rpc<QueueVersion>('get_queue_version')).catalogVersion;
    await rpc('save_catalog', { entity: 'product', row: product });
    expect((await rpc<QueueVersion>('get_queue_version')).catalogVersion).toBeGreaterThan(before);
    const boot = await rpc<Bootstrap>('get_bootstrap');
    expect(boot.products).toContainEqual(product);
    expect(boot.optionGroups).toContainEqual(group);
    expect(boot.options).toContainEqual(option);
    await rpc('save_catalog', { entity: 'product', row: { ...product, archived: true } });
    expect((await rpc<Bootstrap>('get_bootstrap')).products.map((p) => p.id)).not.toContain('p9');
  });
  it('refuses bad menu data', async () => {
    for (const price of [-1, 45.5, '45']) {
      const row = { id: 'x', categoryId: 'c', name: 'x', price, soldOut: false, imageId: null, sort: 0, optionGroupIds: [] };
      expect((await post('save_catalog', { entity: 'product', row })).status).toBe(400);
    }
  });
  it('keeps exactly one main device, starting with the first', async () => {
    await rpc('register_device', { id: 'd1', name: 'แท็บเล็ต' });
    await rpc('register_device', { id: 'd2', name: 'มือถือ' });
    const main = async () => (await rpc<Bootstrap>('get_bootstrap')).devices.filter((d) => d.isMain).map((d) => d.id);
    expect(await main()).toEqual(['d1']);
    await rpc('set_main_device', { id: 'd2' });
    await rpc('register_device', { id: 'd1', name: 'แท็บเล็ตใหม่' });
    expect(await main()).toEqual(['d2']);
    expect((await post('set_main_device', { id: 'nope' })).status).toBe(409);
    expect(await main()).toEqual(['d2']);
  });
  it('saves settings and refuses invalid ones', async () => {
    const settings = { shopName: 'ชาตาม', promptpayId: '0899999999', dayCutoff: '05:30', warnMin: 3, lateMin: 8 };
    await rpc('save_settings', settings);
    expect((await rpc<Bootstrap>('get_bootstrap')).settings).toMatchObject(settings);
    for (const bad of [{ dayCutoff: '25:00' }, { promptpayId: '123' }, { warnMin: 9, lateMin: 8 }])
      expect((await post('save_settings', { ...settings, ...bad })).status).toBe(400);
    await rpc('save_settings', { shopName: 'ChaTam', promptpayId: '', dayCutoff: '04:00', warnMin: 5, lateMin: 10 });
  });
  it('ranks best sellers by cups', async () => {
    const line = (productId: string, qty: number) => ({ ...order().lines[0]!, id: crypto.randomUUID(), productId, qty, options: [] });
    const lines = [line('few', 1), line('many', 3)];
    await apply(createOp(order({ lines, subtotal: 18000, total: 18000, received: 18000 })));
    expect((await rpc<Bootstrap>('get_bootstrap')).bestSellers).toEqual(['many', 'few']);
  });
});
