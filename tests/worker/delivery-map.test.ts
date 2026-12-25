import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bootstrap } from '../../src/domain/api';
import type { DeliveryView, RiderStatus } from '../../src/domain/delivery';
import type { Order } from '../../src/domain/order';
import type { Leg } from '../../src/domain/route';
import { clearOldContacts } from '../../worker/delivery';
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
const push = (spot = HOME) => rpc<RiderStatus>('rider_at', spot);

beforeEach(async () => {
  await env.DB.batch([...['order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'deliveries', 'delivery_rounds', 'delivery_routes'].map((t) => `DELETE FROM ${t}`),
    'UPDATE route_usage SET n = 0', 'UPDATE rider SET lat = NULL, lng = NULL, at = NULL'].map((q) => env.DB.prepare(q)));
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
it('keeps the landmark for the owner and never shows it on the link', async () => {
  const { id, code } = await add();
  expect((await see(code)).noted).toBe(false);
  const res = await shop('pin', { code, ...HOME, hint: ' รั้วเขียว ' });
  expect(res.body.noted).toBe(true);
  expect(JSON.stringify(res.body)).not.toContain('รั้วเขียว');
  const note = async () => (await rpc<Order>('get_order', { id })).delivery!.pinNote;
  expect(await note()).toBe('รั้วเขียว');
  await shop('pin', { code, ...HOME, hint: '' }); // ย้ายหมุดโดยไม่พิมพ์ใหม่ ของเดิมต้องอยู่
  expect(await note()).toBe('รั้วเขียว');
  expect((await shop('pin', { code, ...HOME, hint: 'ก'.repeat(121) })).status).toBe(400);
  await env.DB.prepare("UPDATE deliveries SET day = date('now', '-40 days')").run();
  await clearOldContacts(env.DB);
  expect(await note()).toBe('');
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
  expect(await push()).toEqual({ at: null }); // อยู่ร้าน ไม่เก็บตำแหน่ง
  await round('out');
  expect((await see(mine.code)).rider).toBeNull();
  await push();
  expect((await see(mine.code)).rider).toMatchObject(HOME);
  expect((await see(later.code)).rider).toBeNull();
  await rpc('apply_op', { op: { opId: crypto.randomUUID(), at: new Date().toISOString(), kind: 'set_delivery', orderId: mine.id, status: 'delivered', reason: null } });
  expect((await see(mine.code)).rider).toBeNull();
  await round('back');
  expect((await rider()).at).toBeNull();
  expect((await push()).at).toBeNull();
});
it('takes positions only from the owner and only inside Thailand', async () => {
  await add();
  await round('out');
  const res = await send('/api/rpc/rider_at', { method: 'POST', headers: json, body: JSON.stringify(HOME) }, { DB: env.DB });
  expect(res.status).toBe(401);
  expect((await post('rider_at', { lat: 51.5, lng: -0.1 })).status).toBe(400);
  expect((await rider()).at).toBeNull();
  expect((await push()).at).not.toBeNull();
});
it('keeps the map settings', async () => {
  await rpc('save_map', { shop: HOME });
  expect((await rpc<Bootstrap>('get_bootstrap')).settings.map).toEqual({ shop: HOME });
  const { code } = await add();
  const view = await see(code);
  expect(view.map).toEqual({ shop: HOME });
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
describe('a fee by distance', () => {
  const save = (km: object | null) => rpc('save_delivery_rules', { times: [], capacity: 9, fee: 2000, km });
  beforeEach(async () => { await save({ within: 3, perKm: 500, max: 10 }); await rpc('save_map', { shop: START }); });
  afterEach(async () => { await save(null); await rpc('save_map', { shop: null }); });
  const road = (meters: number) => vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ features: [{
    properties: { time: 600, legs: [{ time: 600, distance: meters }] }, geometry: { type: 'LineString', coordinates: [[100.49, 13.74], [100.5, 13.75]] } }] })));
  const pin = (code: string) => send('/api/shop/pin', { method: 'POST', headers: json, body: JSON.stringify({ code, ...HOME }) }, { DB: env.DB, GEOAPIFY_KEY: 'secret-key' });
  const of = async (id: string) => (await rpc<Order>('get_order', { id })).delivery!;

  it('keeps the pin and the distance from the sale', async () => {
    const { id } = await add(bill({ pin: HOME, meters: 2100 }));
    expect(await of(id)).toMatchObject({ pin: HOME, meters: 2100, pinMeters: 2100 });
  });
  it('measures again when the customer moves the pin, and never changes the sale', async () => {
    const { id, code } = await add(bill({ pin: START, meters: 2100 }));
    road(6400);
    const view = await (await pin(code)).text();
    expect(view).not.toContain('6400');
    expect(await of(id)).toMatchObject({ pin: HOME, meters: 2100, pinMeters: 6400, fee: 0 });
  });
  it('does not measure when every home costs the same', async () => {
    await save(null);
    const { id, code } = await add();
    const asked = road(6400);
    await pin(code);
    expect(asked).not.toHaveBeenCalled();
    expect(await of(id)).toMatchObject({ pin: HOME, pinMeters: null });
  });
  it('takes a paid bill even when its pin makes no sense', async () => {
    const { id } = await add(bill({ pin: { lat: 48.8, lng: 2.3 }, meters: -5 }));
    expect(await of(id)).toMatchObject({ pin: null, meters: null });
  });
});
it('forgets old pins together with the contact details', async () => {
  const { id } = await add(bill({ day: '2020-01-01' }));
  await rpc('set_pin', { orderId: id, spot: HOME });
  await worker.scheduled({} as ScheduledController, asOwner);
  expect((await rpc<Order>('get_order', { id })).delivery!.pin).toBeNull();
});
