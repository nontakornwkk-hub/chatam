import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bootstrap } from '../../src/domain/api';
import type { DeliveryView, RiderStatus } from '../../src/domain/delivery';
import type { Order } from '../../src/domain/order';
import type { Leg } from '../../src/domain/route';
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
  await env.DB.batch([...['order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'deliveries', 'delivery_rounds', 'delivery_routes'].map((t) => `DELETE FROM ${t}`),
    'UPDATE route_usage SET n = 0', 'UPDATE rider SET seen_at = NULL, lat = NULL, lng = NULL, at = NULL'].map((q) => env.DB.prepare(q)));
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
  await rpc('save_map', { shop: HOME });
  expect((await rpc<Bootstrap>('get_bootstrap')).settings.map).toEqual({ shop: HOME });
  const { code } = await add();
  const view = await see(code);
  expect(view.map).toEqual({ shop: HOME });
  expect(JSON.stringify(view)).not.toContain((await rider()).key);
  expect((await post('save_map', { shop: { lat: 48.8, lng: 2.3 } })).status).toBe(400);
  await rpc('save_map', { shop: null });
});
/** บริการเส้นทางปลอม ไปทางตะวันออกแล้วขึ้นเหนือ */
const routes = (status = 200) => vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
  const [a, b] = new URL(String(input)).searchParams.get('waypoints')!.split('|').map((p) => p.split(',').map(Number)) as [[number, number], [number, number]];
  return Promise.resolve(Response.json({ features: [{ properties: { time: 600 }, geometry: { type: 'MultiLineString', coordinates: [[[a[1], a[0]], [b[1], a[0]], [b[1], b[0]]]] } }] }, { status }));
});
afterEach(() => { vi.restoreAllMocks(); });
const START = { lat: 13.74, lng: 100.49 };
const seeRoute = async (code: string) => {
  const res = await send('/api/shop/delivery', { method: 'POST', headers: json, body: JSON.stringify({ code }) }, { DB: env.DB, GEOAPIFY_KEY: 'secret-key' });
  return (await res.json()) as DeliveryView;
};
const drive = (spot: typeof HOME) => env.DB.prepare('UPDATE rider SET lat = ?, lng = ?, at = ?').bind(spot.lat, spot.lng, new Date().toISOString()).run();
const wait = (ms: number) => env.DB.prepare("UPDATE delivery_routes SET asked_at = strftime('%Y-%m-%dT%H:%M:%fZ', asked_at, ?1), made_at = strftime('%Y-%m-%dT%H:%M:%fZ', made_at, ?1)").bind(`-${ms / 1000} seconds`).run();

it('shows the way and the time only to the next stop, and asks for it once', async () => {
  const [first, second] = [await add(bill({ position: 1 })), await add(bill({ position: 2 }, { queueNo: 'A002' }))];
  await env.DB.batch([first, second].map((o, i) => env.DB.prepare('UPDATE deliveries SET position = ? WHERE order_id = ?').bind(i + 1, o.id)));
  for (const o of [first, second]) await rpc('set_pin', { orderId: o.id, spot: HOME });
  await round('out');
  await drive(START);
  const asked = routes();
  const view = await seeRoute(first.code);
  expect(view.route).toMatchObject({ seconds: 600 });
  expect(view.route!.path.at(-1)).toEqual([HOME.lng, HOME.lat]);
  expect(JSON.stringify(view)).not.toContain('secret-key');
  expect((await seeRoute(second.code)).route).toBeNull();
  await drive({ lat: 13.74, lng: 100.496 });
  expect((await seeRoute(first.code)).route!.seconds).toBeLessThan(500);
  expect(asked).toHaveBeenCalledTimes(1);
  await round('back');
  expect(await env.DB.prepare('SELECT COUNT(*) n FROM delivery_routes').first('n')).toBe(0);
});
it('asks again after a wrong turn or three minutes, never within 30 seconds', async () => {
  const { id, code } = await add();
  await rpc('set_pin', { orderId: id, spot: HOME });
  await round('out');
  await drive(START);
  const asked = routes();
  await seeRoute(code);
  await drive({ lat: 13.73, lng: 100.49 });
  expect((await seeRoute(code)).route).toMatchObject({ rough: true, path: [] });
  expect(asked).toHaveBeenCalledTimes(1);
  await wait(31_000);
  expect((await seeRoute(code)).route!.rough).toBeUndefined();
  expect(asked).toHaveBeenCalledTimes(2);
  await wait(181_000);
  await drive({ lat: 13.73, lng: 100.49 });
  await seeRoute(code);
  expect(asked).toHaveBeenCalledTimes(3);
});
it('falls back to a rough time when the way cannot be worked out', async () => {
  const { id, code } = await add();
  await rpc('set_pin', { orderId: id, spot: HOME });
  await round('out');
  await drive(START);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const asked = routes(500);
  expect(await seeRoute(code)).toMatchObject({ rider: START, route: { rough: true, path: [] } });
  expect((await see(code)).route).toMatchObject({ rough: true }); // ไม่มีคีย์
  expect(asked).toHaveBeenCalledTimes(1);
  await wait(31_000);
  await env.DB.prepare('UPDATE route_usage SET n = 2000').run();
  expect((await seeRoute(code)).route).toMatchObject({ rough: true }); // ครบเพดานของวัน
  expect(asked).toHaveBeenCalledTimes(1);
  await env.DB.batch([env.DB.prepare('UPDATE route_usage SET n = 0'), env.DB.prepare('UPDATE rider SET at = ?').bind(new Date(Date.now() - 100_000).toISOString())]);
  expect((await seeRoute(code)).route).toBeNull(); // สัญญาณเก่า
  expect(asked).toHaveBeenCalledTimes(1);
});
describe('the way through a whole round', () => {
  const FAR = { lat: 13.77, lng: 100.52 };
  const ask = async (points: object[], over: object = { GEOAPIFY_KEY: 'secret-key' }) => {
    const res = await send('/api/rpc/round_way', { method: 'POST', headers: json, body: JSON.stringify({ points }) }, { ...asOwner, ...over });
    return { status: res.status, body: (await res.json()) as { legs: Leg[] | null } };
  };
  const used = () => env.DB.prepare('SELECT n FROM route_usage').first('n');
  const answer = (legs: number) => vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ features: [{
    properties: { time: 900, legs: Array.from({ length: legs }, () => ({ time: 450, distance: 1800.4, steps: [
      { from_index: 0, instruction: { type: 'StartAt', streets: ['ถนนพระราม 1'] } }, { from_index: 1, instruction: { type: 'SharpLeft', streets: ['ถนนพญาไท', '1'] } }] })) },
    geometry: { type: 'MultiLineString', coordinates: Array.from({ length: legs }, () => [[100.49, 13.74], [100.5, 13.75]]) } }] })));

  it('gives one leg per stop and counts each one', async () => {
    const asked = answer(2);
    const { body } = await ask([START, HOME, FAR]);
    expect(body.legs).toEqual(Array(2).fill({ path: [[100.49, 13.74], [100.5, 13.75]], seconds: 450, meters: 1800, turns: [{ at: 1, kind: 'left', street: 'ถนนพญาไท' }] }));
    expect(new URL(String(asked.mock.calls[0]![0])).searchParams.get('waypoints')).toBe('13.74,100.49|13.7563,100.5018|13.77,100.52');
    expect(await used()).toBe(2);
  });
  it('answers without a way when it has no key, no quota left or a strange reply', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const asked = answer(1);
    expect((await ask([START, HOME], {})).body.legs).toBeNull();
    await env.DB.prepare('UPDATE route_usage SET n = 1999, day = ?').bind(new Date().toISOString().slice(0, 10)).run();
    expect((await ask([START, HOME, FAR])).body.legs).toBeNull();
    expect(asked).not.toHaveBeenCalled();
    await env.DB.prepare('UPDATE route_usage SET n = 0').run();
    expect((await ask([START, HOME, FAR])).body.legs).toBeNull(); // ตอบมาช่วงเดียว
    expect((await ask([START])).status).toBe(400);
  });
  it('is only for the owner', async () => {
    const res = await send('/api/rpc/round_way', { method: 'POST', headers: json, body: JSON.stringify({ points: [START, HOME] }) }, { DB: env.DB });
    expect(res.status).toBe(401);
  });
});
it('forgets old pins together with the contact details', async () => {
  const { id } = await add(bill({ day: '2020-01-01' }));
  await rpc('set_pin', { orderId: id, spot: HOME });
  await worker.scheduled({} as ScheduledController, asOwner);
  expect((await rpc<Order>('get_order', { id })).delivery!.pin).toBeNull();
});
