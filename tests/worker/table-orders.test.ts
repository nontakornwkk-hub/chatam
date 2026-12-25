import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import type { OpResult } from '../../src/domain/api';
import type { Order } from '../../src/domain/order';
import type { CustomerOrder, ShopMenu, TableOrder, TableView } from '../../src/domain/table-order';
import type { TableAsk } from '../../src/domain/shop';
import { cancelOp, count, JPEG, post, rpc, send, statusOp } from './helpers';

const stranger = { DB: env.DB, OWNER_EMAIL: 'owner@example.test' };
const shopPost = (fn: string, args: unknown, headers: Record<string, string> = {}) =>
  send(`/api/shop/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(args) }, stranger, undefined, 'https://shop.example.test');
const shop = async <T>(fn: string, args: unknown): Promise<T> => {
  const res = await shopPost(fn, args);
  if (res.status !== 200) throw new Error(`${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
};
const code = async (table = 't1') => (await rpc<{ tableId: string; code: string }[]>('table_links')).find((l) => l.tableId === table)!.code;
const tea = (over = {}) => ({ productId: 'tea', optionIds: ['s50'], qty: 2, note: '', ...over });
const wish = async (over = {}) => ({ code: await code(), id: crypto.randomUUID(), lines: [tea()], note: '', total: 9000, ...over });
const place = async (over = {}) => { const w = await wish(over); await shop('order', w); return w.id; };
const mine = async (id: string) => (await shop<CustomerOrder[]>('orders', { ids: [id] }))[0]!;
const open = () => rpc<TableOrder[]>('list_table_orders');
const accept = (id: string) => rpc<OpResult>('accept_table_order', { id, deviceId: 'd1' });

beforeEach(async () => {
  await env.DB.batch(['table_asks', 'slips', 'table_orders', 'table_links', 'order_tables', 'shop_tables', 'order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'products', 'product_option_groups', 'option_groups', 'options', 'categories'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.prepare(`UPDATE settings SET promptpay_id = '0812345678', qr_open = 1`).run();
  await rpc('save_catalog', { entity: 'category', row: { id: 'c', name: 'ชา', sort: 0 } });
  await rpc('save_catalog', { entity: 'optionGroup', row: { id: 'sweet', name: 'ความหวาน', required: true, maxSelect: 1, defaultOptionIds: [], sort: 0 } });
  await rpc('save_catalog', { entity: 'option', row: { id: 's50', groupId: 'sweet', name: '50%', priceDelta: 500, soldOut: false, sort: 0 } });
  await rpc('save_catalog', { entity: 'option', row: { id: 's0', groupId: 'sweet', name: '0%', priceDelta: 0, soldOut: true, sort: 1 } });
  await rpc('save_catalog', { entity: 'option', row: { id: 'other', groupId: 'x', name: 'กลุ่มอื่น', priceDelta: 0, soldOut: false, sort: 1 } });
  await rpc('save_catalog', { entity: 'product', row: { id: 'tea', categoryId: 'c', name: 'ชาไทย', price: 4000, soldOut: false, imageId: null, sort: 0, optionGroupIds: ['sweet'] } });
  for (const n of ['1', '2']) await rpc('save_catalog', { entity: 'table', row: { id: `t${n}`, name: n, kind: 'camp', seats: 6, sort: 0 } });
});

it('shows customers the menu and nothing private', async () => {
  const menu = await shop<ShopMenu>('menu', { code: await code() });
  expect(menu).toMatchObject({ open: true, table: '1', promptpay: true });
  expect(Object.keys(menu).sort()).toEqual(['bestSellers', 'categories', 'login', 'online', 'open', 'optionGroups', 'options', 'phone', 'points', 'products', 'promptpay', 'seats', 'shopName', 'table']);
  expect(JSON.stringify(menu)).not.toContain('0812345678');
});
it('keeps everything else closed to strangers', async () => {
  for (const fn of ['get_bootstrap', 'list_table_orders', 'accept_table_order', 'table_links', 'decline_table_order', 'set_qr_open']) expect((await post(fn, {}, stranger)).status).toBe(401);
  for (const path of ['/api/shop/../rpc/get_queue', '/api/shop/x/y', '/api/images/a']) expect((await send(path, { method: 'POST' }, stranger)).status).toBe(401);
  expect((await shopPost('get_queue', {})).status).toBe(404);
  expect((await shopPost('menu', { code: await code() }, { origin: 'https://evil.example' })).status).toBe(403);
  expect((await send('/api/shop/images/secret', {}, stranger)).status).toBe(404);
});
it('sends nothing to the kitchen until the owner accepts, and takes the money later', async () => {
  const id = await place();
  expect(await count('SELECT COUNT(*) n FROM orders')).toBe(0);
  expect(await mine(id)).toMatchObject({ state: 'checking', total: 9000, queueNo: null, paid: false });
  expect(await open()).toMatchObject([{ id, kind: 'table', table: { id: 't1', name: '1' }, claimed: false, total: 9000 }]);

  const [a, b] = await Promise.all([accept(id), accept(id)]); // สองเครื่องกดพร้อมกัน
  expect(a.queueNo).toBe('B001');
  expect(b.queueNo).toBe('B001');
  expect(await count('SELECT COUNT(*) n FROM payments')).toBe(0);
  expect(await open()).toEqual([]);
  expect((await rpc<Order[]>('get_queue'))[0]).toMatchObject({ id, source: 'table', service: 'dine_in', table: { id: 't1', name: '1' }, total: 9000, unpaid: true, received: null });
  expect(await mine(id)).toMatchObject({ state: 'making', queueNo: 'B001' });
  await rpc('apply_op', { op: statusOp(id, 'done') });
  expect(await mine(id)).toMatchObject({ state: 'done', paid: false });
  // ทำเสร็จนานแล้วแต่ยังไม่จ่าย ต้องไม่หายจากเครื่องของร้าน
  await env.DB.prepare(`UPDATE orders SET done_at = '2026-01-01T00:00:00.000Z'`).run();
  expect(await rpc<Order[]>('get_queue')).toHaveLength(1);
  await rpc('settle_bills', { ids: [id], payMethod: 'cash', total: 9000 });
  expect((await mine(id)).paid).toBe(true);
  expect(await rpc<Order[]>('get_queue')).toEqual([]);
});
it('finishes an acceptance that broke off halfway', async () => {
  const id = await place();
  await env.DB.prepare(`UPDATE table_orders SET status = 'accepted'`).run();
  expect((await open()).map((o) => o.id)).toEqual([id]);
  await accept(id);
  expect(await count(`SELECT COUNT(*) n FROM orders WHERE pay_method = 'cash' AND unpaid = 1`)).toBe(1);
});
it('works out prices itself and refuses what is not on the menu', async () => {
  for (const bad of [{ total: 100 }, { lines: [tea({ productId: 'gone' })] }, { lines: [tea({ optionIds: [] })] }, { lines: [tea({ optionIds: ['s0'] })], total: 8000 }, { lines: [tea({ optionIds: ['s50', 'other'] })] }]) {
    const res = await shopPost('order', await wish(bad));
    expect([res.status, await res.json()]).toEqual([409, { code: 'MENU_CHANGED' }]);
  }
  for (const bad of [{ lines: [] }, { lines: [tea({ qty: 21 })] }, { lines: [tea({ qty: -1 })] }, { id: 'x' }]) expect((await shopPost('order', await wish(bad))).status).toBe(400);
  expect(await open()).toEqual([]);
});
it('keeps one order when the phone sends it twice', async () => {
  const w = await wish();
  await shop('order', w);
  await shop('order', w);
  expect(await open()).toHaveLength(1);
});
it('stops at a few waiting orders per table', async () => {
  for (let i = 0; i < 5; i++) await place();
  expect(await (await shopPost('order', await wish())).json()).toEqual({ code: 'TOO_MANY' });
  await place({ code: await code('t2') });
});
it('lets customers back out until the shop takes the order', async () => {
  const [a, b] = [await place(), await place()];
  await shop('withdraw', { id: a });
  expect((await mine(a)).state).toBe('withdrawn');
  expect((await post('accept_table_order', { id: a, deviceId: 'd' })).status).toBe(409);
  await accept(b);
  expect((await shopPost('withdraw', { id: b })).status).toBe(409);
});
it('tells the customer why an order was declined', async () => {
  const id = await place();
  await rpc('decline_table_order', { id, reason: 'ของหมด' });
  expect(await mine(id)).toMatchObject({ state: 'declined', reason: 'ของหมด' });
  expect(await open()).toEqual([]);
});
it('drops orders nobody answered', async () => {
  const id = await place();
  await env.DB.prepare(`UPDATE table_orders SET created_at = '2026-01-01T00:00:00.000Z'`).run();
  expect(await open()).toEqual([]);
  expect((await mine(id)).state).toBe('expired');
});
it('pauses, and an old QR stops working after a new one is made', async () => {
  await rpc('set_qr_open', { open: false });
  expect((await shop<ShopMenu>('menu', { code: await code() })).open).toBe(false);
  expect(await (await shopPost('order', await wish())).json()).toEqual({ code: 'CLOSED' });
  const [old, other] = [await code(), await code('t2')];
  await rpc('renew_table_link', { tableId: 't1' });
  expect(await (await shopPost('menu', { code: old })).json()).toEqual({ code: 'BAD_LINK' });
  expect(await code('t2')).toBe(other);
});
it('adds up the table and settles it once', async () => {
  const c = await code();
  const table = (ids: string[] = []) => shop<TableView>('table', { code: c, ids });
  const ask = (kind: string, over = {}) => shopPost('ask', { code: c, id: crypto.randomUUID(), kind, ...over });
  expect(await (await ask('bill')).json()).toEqual({ code: 'NOTHING_DUE' });
  const [a, b, other] = [await place(), await place(), await place({ code: await code('t2') })];
  expect(await table()).toMatchObject({ total: 0, payload: null, asks: [] });
  for (const id of [a, b, other]) await accept(id);
  const seen = await table();
  expect(seen).toMatchObject({ total: 18000, payload: expect.stringContaining('180.00') });
  expect(seen.orders.map((o) => o.id).sort()).toEqual([a, b].sort());

  await Promise.all([ask('staff'), ask('staff'), ask('bill')]);
  expect((await table()).asks.sort()).toEqual(['bill', 'staff']);
  expect((await ask('slip', { bills: [a, b], slip: 'bm90IGEgcGljdHVyZQ==' })).status).toBe(400);
  // บิลที่มาหลังโอนไม่นับรวมในสลิป และบิลของโต๊ะอื่นใส่มาไม่ได้
  const slipId = crypto.randomUUID();
  expect((await ask('slip', { id: slipId, bills: [a, other], slip: JPEG })).status).toBe(200);
  expect(await (await ask('slip', { bills: [b], slip: JPEG })).json()).toEqual({ code: 'SLIP_WAITING' });
  const asks = await rpc<TableAsk[]>('list_table_asks');
  expect(asks.find((x) => x.kind === 'slip')).toMatchObject({ id: slipId, bills: [a], total: 9000, table: { name: '1' } });
  expect((await send(`/api/slips/${slipId}`)).headers.get('content-type')).toBe('image/jpeg');
  expect((await send(`/api/slips/${slipId}`, {}, stranger)).status).toBe(401);

  await rpc('close_table_ask', { id: slipId, refused: true });
  expect((await table()).refused).toBe(true);
  expect(await (await post('settle_bills', { ids: [a, b], payMethod: 'cash', total: 9000 })).json()).toEqual({ code: 'BILLS_CHANGED' });
  await rpc('settle_bills', { ids: [a, b], payMethod: 'promptpay', total: 18000 });
  expect((await post('settle_bills', { ids: [a, b], payMethod: 'promptpay', total: 18000 })).status).toBe(409);
  expect(await count(`SELECT COUNT(*) n FROM payments WHERE method = 'promptpay' AND amount = 9000`)).toBe(2);
  expect(await table([a])).toMatchObject({ total: 0, asks: ['staff'], orders: [{ id: a, paid: true }] });
});
it('gives back nothing when an unpaid bill is cancelled', async () => {
  const id = await place();
  await accept(id);
  await rpc('apply_op', { op: cancelOp(id) });
  expect(await count('SELECT COUNT(*) n FROM payments')).toBe(0);
  expect((await shop<TableView>('table', { code: await code(), ids: [] })).total).toBe(0);
  expect((await post('settle_bills', { ids: [id], payMethod: 'cash', total: 9000 })).status).toBe(409);
});
