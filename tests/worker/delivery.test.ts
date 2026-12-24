import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import type { Bootstrap, OpResult, SalesReport } from '../../src/domain/api';
import type { DeliveryDraft, DeliveryView } from '../../src/domain/delivery';
import type { Op, Order } from '../../src/domain/order';
import worker from '../../worker/index';
import { asOwner, cancelOp, createOp, order, post, rpc, send, statusOp } from './helpers';

const TODAY = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10); // ตัดวันตี 4 เวลาไทย
const draft = { day: TODAY, depart: '11:30', name: 'เมย์', phone: '0812345678', address: 'ซอย 1', mapUrl: 'https://maps.app.goo.gl/x', fee: 2000 };
const delivery = (over: Partial<DeliveryDraft> = {}, rest: Partial<Order> = {}) => {
  const d = { ...draft, ...over };
  return order({ service: 'delivery', payMethod: 'promptpay', received: null, total: 5500 + d.fee, delivery: { ...d, status: 'pending', reason: null, settledAt: null, position: 0 }, ...rest });
};
const apply = (op: unknown) => rpc<OpResult>('apply_op', { op });
const settle = (orderId: string, over: object): Op => ({ opId: crypto.randomUUID(), at: new Date().toISOString(), kind: 'set_delivery', orderId, status: 'pending', reason: null, ...over });
const get = (id: string) => rpc<Order>('get_order', { id });
const queue = async () => (await rpc<Order[]>('get_queue')).map((o) => o.id);

beforeEach(async () => {
  await env.DB.batch(['order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'deliveries', 'delivery_rounds'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

it('stores the address and charges the fee', async () => {
  const o = delivery();
  await apply(createOp(o));
  expect(await get(o.id)).toMatchObject({ service: 'delivery', subtotal: 5500, total: 7500, delivery: { ...draft, status: 'pending' } });
  const day = (await get(o.id)).businessDay;
  const report = await rpc<SalesReport>('sales_report', { fromDay: day, toDay: day });
  expect(report).toMatchObject({ net: 7500, services: [{ service: 'delivery', amount: 7500 }] });
});
it('refuses a fee that is not in the total, and a delivery without an address', async () => {
  const code = async (o: Order) => (await (await post('apply_op', { op: createOp(o) })).json()) as { code: string };
  expect(await code(delivery({}, { total: 5500 }))).toEqual({ code: 'TOTAL_MISMATCH' });
  expect(await code(delivery({}, { delivery: undefined, total: 5500 }))).toEqual({ code: 'BAD_DELIVERY' });
  expect(await code(delivery({}, { service: 'takeaway' }))).toEqual({ code: 'BAD_DELIVERY' });
  expect(await code(delivery({ mapUrl: 'javascript:alert(1)' }))).toEqual({ code: 'INVALID' });
  expect(await code(delivery({ phone: '12' }))).toEqual({ code: 'INVALID' });
});
it('keeps a finished bill in the queue data until it is delivered and the day is over', async () => {
  const [today, stuck, old] = [delivery(), delivery({ day: '2020-01-01' }, { queueNo: 'A002' }), delivery({ day: '2020-01-01' }, { queueNo: 'A003' })];
  for (const o of [today, stuck, old]) { await apply(createOp(o)); await apply(statusOp(o.id, 'done')); }
  await apply(settle(today.id, { status: 'delivered' }));
  await apply(settle(stuck.id, { status: 'failed', reason: 'โทรไม่ติด' }));
  await apply(settle(old.id, { status: 'delivered' }));
  await env.DB.prepare(`UPDATE orders SET done_at = '2020-01-01T00:00:00.000Z'`).run();
  expect((await queue()).sort()).toEqual([today.id, stuck.id].sort());
  await apply(cancelOp(stuck.id));
  expect(await queue()).toEqual([today.id]);
});
it('records the result, moves to another round and reorders', async () => {
  const o = delivery();
  await apply(createOp(o));
  await apply(settle(o.id, { status: 'failed', reason: 'โทรไม่ติด' }));
  expect((await get(o.id)).delivery).toMatchObject({ status: 'failed', reason: 'โทรไม่ติด', settledAt: expect.any(String) });
  await apply(settle(o.id, { to: { day: TODAY, depart: '13:00' } }));
  expect((await get(o.id)).delivery).toMatchObject({ status: 'pending', reason: null, settledAt: null, depart: '13:00' });
  await apply({ opId: crypto.randomUUID(), at: new Date().toISOString(), kind: 'move_stop', orderId: o.id, position: 1.5 });
  expect((await get(o.id)).delivery!.position).toBe(1.5);
});
it('sends rules and rounds with the shop data', async () => {
  await rpc('save_delivery_rules', { times: ['13:00', '10:00', '13:00'], capacity: 8, fee: 2000 });
  const round = { day: TODAY, depart: '12:15' };
  const state = async () => (await rpc<Bootstrap>('get_bootstrap')).rounds!.find((r) => r.depart === '12:15');
  await rpc('set_round', { ...round, state: 'open' });
  expect((await rpc<Bootstrap>('get_bootstrap')).settings.delivery).toEqual({ times: ['10:00', '13:00'], capacity: 8, fee: 2000, phone: '', days: [0, 1, 2, 3, 4, 5, 6], closeMin: 0, freeOver: 0, km: null });
  expect(await state()).toEqual({ ...round, departedAt: null, returnedAt: null });
  await rpc('set_round', { ...round, state: 'out' });
  const left = (await state())!.departedAt;
  await rpc('set_round', { ...round, state: 'back' });
  expect(await state()).toEqual({ ...round, departedAt: left, returnedAt: expect.any(String) });
  await rpc('set_round', { ...round, state: 'open' });
  expect(await state()).toEqual({ ...round, departedAt: null, returnedAt: null });
  expect((await post('save_delivery_rules', { times: ['25:00'], capacity: 8, fee: 0 })).status).toBe(400);
});
it('keeps the days, the closing time and the fee by distance until they are changed', async () => {
  const base = { times: ['10:00'], capacity: 8, fee: 2000 };
  const more = { days: [1, 6], closeMin: 30, freeOver: 30000, km: { within: 3, perKm: 500, max: 10 } };
  const rules = async () => (await rpc<Bootstrap>('get_bootstrap')).settings.delivery;
  await rpc('save_delivery_rules', { ...base, ...more });
  await rpc('save_delivery_rules', base); // หน้าจอรุ่นเก่า
  expect(await rules()).toMatchObject({ ...base, ...more });
  expect((await post('save_delivery_rules', { ...base, days: [] })).status).toBe(400);
  await rpc('save_delivery_rules', { ...base, days: [0, 1, 2, 3, 4, 5, 6], closeMin: 0, freeOver: 0, km: null });
  expect(await rules()).toMatchObject({ km: null, freeOver: 0 });
});
it('remembers what is on the bike and who has the link', async () => {
  const o = delivery();
  const mark = (over: object) => apply({ opId: crypto.randomUUID(), at: new Date().toISOString(), kind: 'mark_stop', orderId: o.id, ...over });
  await apply(createOp(o));
  expect((await get(o.id)).delivery).toMatchObject({ loaded: false, linkSent: false });
  await mark({ loaded: true });
  await mark({ linkSent: true });
  expect((await get(o.id)).delivery).toMatchObject({ loaded: true, linkSent: true });
  await apply(settle(o.id, { to: { day: TODAY, depart: '13:00' } }));
  expect((await get(o.id)).delivery).toMatchObject({ loaded: false, linkSent: true });
});
it('removes only an empty round', async () => {
  const round = { day: TODAY, depart: '11:30' };
  await rpc('set_round', { ...round, state: 'open' });
  const o = delivery();
  await apply(createOp(o));
  expect(await (await post('remove_round', round)).json()).toEqual({ code: 'ROUND_IN_USE' });
  await apply(cancelOp(o.id));
  await rpc('remove_round', round);
  expect((await rpc<Bootstrap>('get_bootstrap')).rounds).toEqual([]);
});
it('forgets contact details after 30 days and keeps the sale', async () => {
  const [old, fresh] = [delivery({ day: new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10) }), delivery({}, { queueNo: 'A002' })];
  for (const o of [old, fresh]) await apply(createOp(o));
  await worker.scheduled({} as ScheduledController, asOwner);
  expect(await get(old.id)).toMatchObject({ total: 7500, delivery: { name: '', phone: '', address: '', mapUrl: '' } });
  expect((await get(fresh.id)).delivery).toMatchObject(draft);
});

const track = async (code: string) => {
  const res = await send('/api/shop/delivery', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) }, { DB: env.DB });
  return { status: res.status, body: (await res.json()) as DeliveryView & { code?: string } };
};
const codeOf = async (o: Order) => (await get(o.id)).delivery!.code!;

it('follows a bill from making to delivered through its own link', async () => {
  await rpc('save_delivery_rules', { times: ['11:30'], capacity: 8, fee: 2000, phone: '021234567' });
  const [first, second] = [delivery({ name: 'คนแรก', address: 'บ้านลับ' }), delivery({}, { queueNo: 'A002' })];
  for (const o of [first, second]) await apply(createOp(o));
  await env.DB.prepare('UPDATE deliveries SET position = CASE order_id WHEN ? THEN 1 ELSE 2 END').bind(first.id).run();
  const code = await codeOf(second);
  expect(code).toMatch(/^[0-9a-f]{32}$/);
  expect(code).not.toBe(await codeOf(first));
  const see = async () => (await track(code)).body;
  expect(await see()).toMatchObject({ state: 'making', ahead: null, depart: '11:30', queueNo: 'A002', total: 7500, phone: '021234567' });
  for (const o of [first, second]) await apply(statusOp(o.id, 'done'));
  expect(await see()).toMatchObject({ state: 'ready', ahead: null });
  await rpc('set_round', { day: TODAY, depart: '11:30', state: 'out' });
  expect(await see()).toMatchObject({ state: 'out', ahead: 1 });
  await apply(settle(first.id, { status: 'delivered' }));
  expect(await see()).toMatchObject({ state: 'out', ahead: 0 });
  await apply(settle(second.id, { status: 'delivered' }));
  expect(await see()).toMatchObject({ state: 'delivered', ahead: null, settledAt: expect.any(String) });
});
it('tells the customer when a delivery fails, waits for a new round or is cancelled', async () => {
  const o = delivery();
  await apply(createOp(o));
  const code = await codeOf(o);
  await apply(settle(o.id, { status: 'failed', reason: 'เหตุผลภายในร้าน' }));
  const failed = await track(code);
  expect(failed.body.state).toBe('failed');
  expect(JSON.stringify(failed.body)).not.toContain('เหตุผลภายในร้าน');
  await apply(settle(o.id, { status: 'pending' }));
  await rpc('set_round', { day: TODAY, depart: '11:30', state: 'back' });
  expect((await track(code)).body.state).toBe('held');
  await apply(cancelOp(o.id));
  expect((await track(code)).body.state).toBe('cancelled');
});
it('keeps contacts out of the public answer and closes old or unknown links', async () => {
  const [o, old] = [delivery({ name: 'ชื่อลับ', address: 'บ้านลับ' }), delivery({ day: '2020-01-01' }, { queueNo: 'A002' })];
  for (const x of [o, old]) await apply(createOp(x));
  const text = JSON.stringify((await track(await codeOf(o))).body);
  for (const secret of ['ชื่อลับ', 'บ้านลับ', '0812345678', 'maps.app.goo.gl', o.id]) expect(text).not.toContain(secret);
  for (const code of [await codeOf(old), 'nope', o.id]) expect(await track(code)).toMatchObject({ status: 409, body: { code: 'LINK_EXPIRED' } });
});
it('keeps the shop phone when an older screen saves the rounds', async () => {
  await rpc('save_delivery_rules', { times: [], capacity: 8, fee: 0, phone: '0812345678' });
  await rpc('save_delivery_rules', { times: [], capacity: 9, fee: 0 });
  expect((await rpc<Bootstrap>('get_bootstrap')).settings.delivery).toMatchObject({ capacity: 9, phone: '0812345678' });
  expect((await post('save_delivery_rules', { times: [], capacity: 9, fee: 0, phone: '12' })).status).toBe(400);
});
