import { env } from 'cloudflare:test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Order } from '../../src/domain/order';
import type { Quote, Slots } from '../../src/domain/shop';
import type { CustomerOrder, ShopMenu, TableOrder } from '../../src/domain/table-order';
import { clearOldContacts } from '../../worker/delivery';
import { cancelOp, count, JPEG, post, rpc, send, statusOp } from './helpers';

const TEL = '0811111111';
const shopPost = (fn: string, args: unknown) => send(`/api/shop/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) }, { DB: env.DB }, undefined, 'https://shop.example.test');
const shop = async <T>(fn: string, args: unknown): Promise<T> => {
  const res = await shopPost(fn, args);
  if (res.status !== 200) throw new Error(`${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
};
const refusal = async (args: unknown) => ((await (await shopPost('order', args)).json()) as { code?: string }).code;
const tea = (qty = 2) => [{ productId: 'tea', optionIds: [], qty, note: '' }];
const slots = () => shop<Slots>('slots', {});
const wish = (over = {}) => ({ code: 'shop', id: crypto.randomUUID(), kind: 'pickup', lines: tea(), note: '', payMethod: 'cash', total: 8000, slot: { day: '2026-12-25', time: '10:30' }, contact: { name: 'มินตรา', phone: TEL }, ...over });
const place = async (over = {}) => { const w = wish(over); await shop('order', w); return w.id; };
const accept = (id: string) => rpc('accept_table_order', { id, deviceId: 'd1' });
const mine = async (id: string) => (await shop<CustomerOrder[]>('orders', { ids: [id] }))[0]!;
const bill = (id: string) => rpc<Order>('get_order', { id });
const home = { name: 'มินตรา', phone: TEL, address: '12 ถนนไทยจังโหลน', note: 'รั้วสีเขียว' };

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2026-12-25T03:05:00Z'), toFake: ['Date'] }); // 10:05 น.
  await env.DB.batch(['slips', 'road_cache', 'table_orders', 'deliveries', 'delivery_rounds', 'order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'products', 'categories'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.prepare(`UPDATE settings SET promptpay_id = '0812345678', shop_lat = 6.64, shop_lng = 100.42`).run();
  await rpc('save_pickup', { on: true, ship: true, from: '10:00', to: '12:00', step: 30, capacity: 5, pieceMin: 2 });
  await rpc('save_promos', { promos: [{ code: 'TEA10', kind: 'baht', value: 1000, min: 8000, max: 1, ends: '2026-12-31' }, { code: 'OLD', kind: 'percent', value: 50, min: 0, max: 0, ends: '2026-12-24' }] });
  await rpc('save_delivery_rules', { times: ['11:30', '17:00'], capacity: 2, fee: 2000, days: [0, 1, 2, 3, 4, 5, 6], closeMin: 30, freeOver: 0, km: null });
  await rpc('save_catalog', { entity: 'category', row: { id: 'c', name: 'ชา', sort: 0 } });
  await rpc('save_catalog', { entity: 'product', row: { id: 'tea', categoryId: 'c', name: 'ชาไทย', price: 4000, soldOut: false, imageId: null, sort: 0, optionGroupIds: [], detail: 'หอมชาแท้', badge: 'new' } });
});
afterEach(() => vi.useRealTimers());

it('opens the online shop without giving away anything private', async () => {
  const menu = await shop<ShopMenu>('menu', { code: 'shop' });
  expect(menu).toMatchObject({ open: true, table: '', online: { fee: 2000, slots: { pickup: [{ time: '10:30', left: 5 }, { time: '11:00' }, { time: '11:30' }, { time: '12:00' }], delivery: [{ time: '11:30' }, { time: '17:00' }] } } });
  expect(menu.products[0]).toMatchObject({ detail: 'หอมชาแท้', badge: 'new' });
  expect(JSON.stringify(menu)).not.toMatch(/0812345678|TEA10/);
});
it('offers tomorrow once today is over', async () => {
  vi.setSystemTime(new Date('2026-12-25T12:00:00Z'));
  expect((await slots()).pickup[0]).toMatchObject({ day: '2026-12-26', time: '10:00' });
});
it('counts what is already in a round, and the wait before it', async () => {
  const id = await place();
  expect((await slots()).pickup[0]).toMatchObject({ left: 3, orders: 1, pieces: 2 });
  await accept(id);
  expect((await slots()).pickup[0]).toMatchObject({ left: 3, orders: 1, pieces: 2 });
  vi.setSystemTime(Date.now() + 1000);
  const later = await place({ lines: tea(1), total: 4000 });
  expect(await mine(later)).toMatchObject({ ahead: 1, readyAt: '2026-12-25T03:34:00.000Z' });
  expect(await refusal(wish({ lines: tea(3), total: 12000 }))).toBe('SLOT_FULL');
  await rpc('apply_op', { op: statusOp(id, 'done') });
  expect((await slots()).pickup[0]).toMatchObject({ left: 2, orders: 1, pieces: 1 });
  await rpc('apply_op', { op: cancelOp(id) });
  expect((await slots()).pickup[0]!.left).toBe(4);
  expect(await refusal(wish({ slot: { day: '2026-12-25', time: '10:00' } }))).toBe('SLOT_GONE');
});
it('takes a pickup order to pay on arrival', async () => {
  const id = await place();
  expect((await rpc<TableOrder[]>('list_table_orders'))[0]).toMatchObject({ kind: 'pickup', claimed: false, contact: { name: 'มินตรา', phone: TEL }, slot: { time: '10:30' } });
  await accept(id);
  expect(await bill(id)).toMatchObject({ source: 'online', service: 'takeaway', unpaid: true, pickup: { at: '2026-12-25T03:30:00.000Z', name: 'มินตรา', phone: TEL } });
  await rpc('settle_bills', { ids: [id], payMethod: 'cash', total: 8000 });
  expect(await bill(id)).toMatchObject({ payMethod: 'cash', received: 8000 });
  expect((await bill(id)).unpaid).toBeUndefined();
});
it('takes a transfer with its slip, even when the round filled up meanwhile', async () => {
  expect((await shopPost('order', wish({ payMethod: 'promptpay' }))).status).toBe(400);
  await place({ lines: tea(5), total: 20000 });
  const id = await place({ payMethod: 'promptpay', slip: JPEG, contact: { name: 'เมย์', phone: '0822222222' } });
  expect((await shopPost('withdraw', { id })).status).toBe(409);
  await accept(id);
  expect(await bill(id)).toMatchObject({ payMethod: 'promptpay', slip: id });
  expect(await count(`SELECT COUNT(*) n FROM payments WHERE order_id = ? AND kind = 'sale' AND amount = 8000`, id)).toBe(1);
});
it('works out codes itself and uses each only as often as allowed', async () => {
  const quote = (promo: string, qty = 2) => shop<Quote>('quote', { kind: 'pickup', lines: tea(qty), promo });
  expect(await quote('tea10')).toMatchObject({ subtotal: 8000, discount: 1000, total: 7000, promo: { amount: 1000, problem: null }, payload: expect.stringContaining('70.00') });
  expect([(await quote('tea10', 1)).promo?.problem, (await quote('old')).promo?.problem, (await quote('x')).promo?.problem]).toEqual(['min', 'ended', 'none']);
  expect(await refusal(wish({ total: 7000 }))).toBe('PRICE_CHANGED');
  const id = await place({ promo: 'tea10', total: 7000 });
  expect((await quote('TEA10')).promo?.problem).toBe('used');
  await accept(id);
  expect(await bill(id)).toMatchObject({ subtotal: 8000, discount: 1000, total: 7000, promo: 'TEA10' });
  expect((await quote('TEA10')).promo?.problem).toBe('used');
  await rpc('apply_op', { op: cancelOp(id) });
  expect((await quote('TEA10')).promo?.problem).toBeNull();
});
it('keeps a paid order whose price changed on the way, and says so', async () => {
  await place({ payMethod: 'promptpay', slip: JPEG, total: 7000 });
  expect((await rpc<TableOrder[]>('list_table_orders'))[0]).toMatchObject({ total: 8000, note: '(ลูกค้าเห็นยอด 70.00 บาทตอนโอน)' });
});
it('delivers only what is paid, with a fee by distance', async () => {
  const slot = { day: '2026-12-25', time: '11:30' };
  const ship = { kind: 'delivery', slot, contact: home, payMethod: 'promptpay', slip: JPEG, total: 10000 };
  expect((await shopPost('order', wish({ ...ship, payMethod: 'cash' }))).status).toBe(400);
  const id = await place(ship);
  await accept(id);
  const { delivery } = await bill(id);
  expect(delivery).toMatchObject({ day: slot.day, depart: '11:30', address: home.address, pinNote: home.note, fee: 2000, status: 'pending' });
  await rpc('apply_op', { op: statusOp(id, 'done') });
  expect(await mine(id)).toMatchObject({ state: 'making', track: delivery!.code });

  await rpc('save_delivery_rules', { times: ['11:30'], capacity: 2, fee: 2000, km: { within: 1, perKm: 500, max: 5 } });
  const quote = (pin: object | null) => shop<Quote>('quote', { kind: 'delivery', lines: tea(), pin });
  expect(await quote(null)).toMatchObject({ needPin: true, payload: null });
  const near = await quote({ lat: 6.65, lng: 100.42 });
  expect(near.meters).toBeGreaterThan(1400);
  expect(near).toMatchObject({ fee: 2500, total: 10500, far: false });
  expect(await quote({ lat: 6.9, lng: 100.42 })).toMatchObject({ far: true, payload: null });
  expect(await count('SELECT COUNT(*) n FROM road_cache')).toBe(2);
});
it('takes orders without asking for a name or phone, and forgets the address later', async () => {
  const pickup = await place({ contact: null });
  await accept(pickup);
  expect(await bill(pickup)).toMatchObject({ pickup: { name: 'ลูกค้าออนไลน์', phone: '' } });
  const ship = { kind: 'delivery', slot: { day: '2026-12-25', time: '11:30' }, payMethod: 'promptpay', slip: JPEG, total: 10000 };
  const id = await place({ ...ship, contact: { address: home.address, note: home.note } });
  await accept(id);
  expect((await bill(id)).delivery).toMatchObject({ name: 'ลูกค้าออนไลน์', phone: '', address: home.address });
  expect((await shopPost('order', wish({ ...ship, contact: null }))).status).toBe(400);
  await env.DB.batch([env.DB.prepare(`UPDATE deliveries SET day = '2020-01-01'`), env.DB.prepare(`UPDATE orders SET pickup_at = '2020-01-01T00:00:00.000Z' WHERE pickup_at IS NOT NULL`)]);
  await clearOldContacts(env.DB);
  expect((await bill(id)).delivery).toMatchObject({ name: '', address: '', pinNote: '' });
  expect((await bill(pickup)).pickup).toMatchObject({ name: '' });
});
it('stops one phone from flooding the shop', async () => {
  for (let i = 0; i < 3; i++) await place({ lines: tea(1), total: 4000 });
  expect(await refusal(wish({ lines: tea(1), total: 4000 }))).toBe('TOO_MANY');
  await place({ lines: tea(1), total: 4000, contact: { name: 'x', phone: '0833333333' } });
});
it('refuses settings that make no sense', async () => {
  expect((await post('save_pickup', { on: true, ship: true, from: '10:00', to: '12:00', step: 0, capacity: 5, pieceMin: 2 })).status).toBe(400);
  expect((await post('save_promos', { promos: [{ code: 'A1', kind: 'percent', value: 101, min: 0, max: 0, ends: '' }] })).status).toBe(400);
});
