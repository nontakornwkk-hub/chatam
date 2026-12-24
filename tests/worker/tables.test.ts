import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import type { Bootstrap, OpResult, QueueVersion } from '../../src/domain/api';
import type { Order } from '../../src/domain/order';
import { createOp, order, post, rpc } from './helpers';

const apply = (op: unknown) => rpc<OpResult>('apply_op', { op });
const find = (id: string) => rpc<Order>('get_order', { id });
const row = { id: 't1', name: '1', kind: 'camp', seats: 6, sort: 0 };
const setTable = (orderId: string, table: unknown) => ({ opId: crypto.randomUUID(), at: new Date().toISOString(), kind: 'set_table', orderId, table });

beforeEach(async () => {
  await env.DB.batch(['order_tables', 'shop_tables', 'order_item_options', 'order_items', 'payments', 'orders', 'applied_ops'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

it('saves tables, tells other devices, and hides deleted ones', async () => {
  const before = await rpc<QueueVersion>('get_queue_version');
  await rpc('save_catalog', { entity: 'table', row: { ...row, id: 't2', name: '2', kind: 'bar', seats: 3, sort: 1 } });
  await rpc('save_catalog', { entity: 'table', row });
  expect((await rpc<Bootstrap>('get_bootstrap')).tables).toEqual([{ ...row, x: null, z: null }, { id: 't2', name: '2', kind: 'bar', seats: 3, sort: 1, x: null, z: null }]);
  expect((await rpc<QueueVersion>('get_queue_version')).catalogVersion).toBeGreaterThan(before.catalogVersion);
  await rpc('save_catalog', { entity: 'table', row: { ...row, archived: true } });
  expect((await rpc<Bootstrap>('get_bootstrap')).tables?.map((t) => t.id)).toEqual(['t2']);
});
it('refuses unknown kinds and too many seats', async () => {
  for (const bad of [{ kind: 'sofa' }, { seats: 7 }, { seats: 0 }, { kind: 'bar', seats: 5 }, { name: ' ' }])
    expect((await post('save_catalog', { entity: 'table', row: { ...row, ...bad } })).status).toBe(400);
});
it('remembers where tables stand, also after they are edited', async () => {
  await rpc('save_catalog', { entity: 'table', row });
  await rpc('save_catalog', { entity: 'tableLayout', row: { spots: [{ id: 't1', x: -3.5, z: 6 }, { id: 'gone', x: 1, z: 1 }] } });
  await rpc('save_catalog', { entity: 'table', row: { ...row, name: 'ริมน้ำ' } });
  expect((await rpc<Bootstrap>('get_bootstrap')).tables).toEqual([{ ...row, name: 'ริมน้ำ', x: -3.5, z: 6 }]);
  expect((await post('save_catalog', { entity: 'tableLayout', row: { spots: [{ id: 't1', x: 900, z: 6 }] } })).status).toBe(400);
});
it('keeps the table with the bill, under the name it had then', async () => {
  const o = order({ service: 'dine_in', table: { id: 't1', name: '1' } });
  await apply(createOp(o));
  await rpc('save_catalog', { entity: 'table', row: { ...row, name: 'ริมน้ำ' } });
  expect((await find(o.id)).table).toEqual({ id: 't1', name: '1' });
});
it('has no table on takeaway bills or bills from an older version', async () => {
  const away = order({ table: { id: 't1', name: '1' } });
  await apply(createOp(away));
  const old = order({ queueNo: 'A002', service: 'dine_in' });
  await apply(createOp(old));
  expect([(await find(away.id)).table, (await find(old.id)).table]).toEqual([null, null]);
});
it('moves a bill to another table and back to none', async () => {
  const o = order({ service: 'dine_in' });
  await apply(createOp(o));
  expect(await apply(setTable(o.id, { id: 't2', name: '2' }))).toMatchObject({ applied: true });
  await apply(setTable(o.id, { id: 't3', name: '3' }));
  expect((await rpc<Order[]>('get_queue'))[0]?.table).toEqual({ id: 't3', name: '3' });
  await apply(setTable(o.id, null));
  expect((await find(o.id)).table).toBeNull();
  expect((await post('apply_op', { op: setTable('missing', null) })).status).toBe(409);
});
