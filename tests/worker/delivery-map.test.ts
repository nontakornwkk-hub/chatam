import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import type { Bootstrap } from '../../src/domain/api';
import type { DeliveryView, RiderStatus } from '../../src/domain/delivery';
import type { Order } from '../../src/domain/order';
import worker from '../../worker/index';
import { asOwner, createOp, order, post, rpc, send, statusOp } from './helpers';

const TODAY = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
const HOME = { lat: 13.7563, lng: 100.5018 };
const json = { 'content-type': 'application/json' };
const bill = (over: object = {}, rest: Partial<Order> = {}) => order({
  service: 'delivery', payMethod: 'promptpay', received: null, total: 5500,
  delivery: { day: TODAY, depart: '11:30', name: 'เมย์', phone: '0812345678', address: 'ซอย 1', mapUrl: '', fee: 0, status: 'pending', reason: null, settledAt: null, position: 0, ...over }, ...rest,
});
const add = async (o = bill()) => { await rpc('apply_op', { op: createOp(o) }); return { id: o.id, code: (await rpc<Order>('get_order', { id: o.id })).delivery!.code! }; };
/** ลูกค้าไม่ได้ล็อกอิน */
const shop = async (fn: string, body: object) => {
  const res = await send(`/api/shop/${fn}`, { method: 'POST', headers: json, body: JSON.stringify(body) }, { DB: env.DB });
  return { status: res.status, body: (await res.json()) as DeliveryView & { code?: string } };
};
const see = async (code: string) => (await shop('delivery', { code })).body;
const round = (state: string) => rpc('set_round', { day: TODAY, depart: '11:30', state });
const rider = () => rpc<RiderStatus>('rider_status');
const push = async (at: number, spot = HOME, key?: string) =>
  send(`/api/shop/gps/${key ?? (await rider()).key}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ id: 'rider', lat: String(spot.lat), lon: String(spot.lng), timestamp: String(at / 1000) }).toString() }, { DB: env.DB });

beforeEach(async () => {
  await env.DB.batch([...['order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'deliveries', 'delivery_rounds'].map((t) => `DELETE FROM ${t}`),
    'UPDATE rider SET seen_at = NULL, lat = NULL, lng = NULL, at = NULL'].map((q) => env.DB.prepare(q)));
});

it('lets the customer pin their home until the rider leaves', async () => {
  const { id, code } = await add();
  expect(await see(code)).toMatchObject({ pin: null, canPin: true });
  expect((await shop('pin', { code, ...HOME })).body).toMatchObject({ pin: HOME, canPin: true });
  expect((await rpc<Order>('get_order', { id })).delivery!.pin).toEqual(HOME);
  await rpc('apply_op', { op: statusOp(id, 'done') });
  await round('out');
  expect(await shop('pin', { code, lat: 13.8, lng: 100.6 })).toMatchObject({ status: 409, body: { code: 'PIN_LOCKED' } });
  expect(await see(code)).toMatchObject({ pin: HOME, canPin: false });
});
it('takes a first pin even on the way, but only inside Thailand and only for a live link', async () => {
  const { code } = await add();
  await round('out');
  expect((await shop('pin', { code, lat: 51.5, lng: -0.1 })).status).toBe(400);
  expect((await shop('pin', { code, ...HOME })).body).toMatchObject({ pin: HOME, canPin: false });
  expect((await shop('pin', { code: 'nope', ...HOME })).body.code).toBe('LINK_EXPIRED');
});
it('lets the owner set and remove a pin at any time', async () => {
  const { id, code } = await add();
  await round('out');
  await rpc('set_pin', { orderId: id, spot: HOME });
  expect((await see(code)).pin).toEqual(HOME);
  await rpc('set_pin', { orderId: id, spot: null });
  expect((await see(code)).pin).toBeNull();
  expect((await post('set_pin', { orderId: 'nope', spot: HOME })).status).toBe(409);
});
it('shows the rider only while this round is out', async () => {
  const [mine, later] = [await add(), await add(bill({ depart: '13:00' }, { queueNo: 'A002' }))];
  await push(Date.now());
  expect(await rider()).toMatchObject({ seenAt: expect.any(String), at: null }); // อยู่ร้าน ไม่เก็บตำแหน่ง
  await round('out');
  expect((await see(mine.code)).rider).toBeNull();
  const now = Date.now() + 1000;
  await push(now);
  expect((await see(mine.code)).rider).toMatchObject(HOME);
  expect((await see(later.code)).rider).toBeNull();
  await rpc('apply_op', { op: { opId: crypto.randomUUID(), at: new Date().toISOString(), kind: 'set_delivery', orderId: mine.id, status: 'delivered', reason: null } });
  expect((await see(mine.code)).rider).toBeNull();
  await round('back');
  expect((await rider()).at).toBeNull();
  await push(Date.now());
  expect((await rider()).at).toBeNull();
});
it('keeps only the newest point and answers 200 to anything, so the phone never gets stuck', async () => {
  const { code } = await add();
  await round('out');
  await env.DB.prepare('UPDATE delivery_rounds SET departed_at = ?').bind(new Date(Date.now() - 600_000).toISOString()).run();
  const now = Date.now();
  await push(now - 10_000);
  await push(now - 60_000, { lat: 14, lng: 101 }); // ค้างส่งตอนเน็ตหลุด
  await push(now - 3600_000, { lat: 14, lng: 101 });
  expect((await see(code)).rider).toMatchObject(HOME);
  expect((await push(now, { lat: 14, lng: 101 }, 'wrong')).status).toBe(200);
  expect((await push(NaN)).status).toBe(200);
  expect((await push(now + 3600_000, { lat: 14, lng: 101 })).status).toBe(200);
  expect((await see(code)).rider).toMatchObject(HOME);
});
it('cuts off a phone when the owner renews the key', async () => {
  const old = (await rider()).key;
  const fresh = await rpc<RiderStatus>('renew_rider_key');
  expect(fresh.key).toMatch(/^[0-9a-f]{32}$/);
  expect(fresh.key).not.toBe(old);
  await push(Date.now(), HOME, old);
  expect((await rider()).seenAt).toBeNull();
});
it('keeps the map settings and never shows the phone key to customers', async () => {
  await rpc('save_map', { key: 'AIza_test-1', shop: HOME });
  expect((await rpc<Bootstrap>('get_bootstrap')).settings.map).toEqual({ key: 'AIza_test-1', shop: HOME });
  const { code } = await add();
  const view = await see(code);
  expect(view.map).toEqual({ key: 'AIza_test-1', shop: HOME });
  expect(JSON.stringify(view)).not.toContain((await rider()).key);
  expect((await post('save_map', { key: '<script>', shop: null })).status).toBe(400);
  await rpc('save_map', { key: '', shop: null });
});
it('forgets old pins together with the contact details', async () => {
  const { id } = await add(bill({ day: '2020-01-01' }));
  await rpc('set_pin', { orderId: id, spot: HOME });
  await worker.scheduled({} as ScheduledController, asOwner);
  expect((await rpc<Order>('get_order', { id })).delivery!.pin).toBeNull();
});
