import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Bootstrap } from '../../src/domain/api';
import type { DeliveryView } from '../../src/domain/delivery';
import type { LineCheck } from '../../src/domain/line';
import type { Order } from '../../src/domain/order';
import type { CustomerOrder } from '../../src/domain/table-order';
import app from '../../worker/index';
import { asOwner, count, createOp, order, statusOp } from './helpers';

const TODAY = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
const SECRET = '0123456789abcdef0123456789abcdef';
const TOKEN = 'made-up-token-for-tests-only-0000000000000000000000';
const TEXTS = { outOn: true, doneOn: true, outText: 'ออกจากร้านแล้ว', doneText: 'ทำเสร็จแล้ว' };
const ORIGIN = 'http://localhost';
let sent: { path: string; host: string; body: { areas?: { action: { uri: string } }[]; to?: string; messages?: { text: string }[]; endpoint?: string } }[];
let menus: { richMenuId: string; name: string }[];
let line: { active: boolean; success: boolean; status: number; endpoint?: number; upload?: number };

/** รอให้งานหลังตอบเสร็จก่อน จึงตรวจข้อความที่ส่งได้ */
async function call(path: string, body: string, headers: Record<string, string> = {}, bindings: object = asOwner) {
  const ctx = createExecutionContext();
  const res = await app.fetch(new Request(ORIGIN + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body }), bindings, ctx);
  await waitOnExecutionContext(ctx);
  return { status: res.status, body: await res.json() };
}
const rpc = async <T>(fn: string, args: object = {}) => (await call(`/api/rpc/${fn}`, JSON.stringify(args))).body as T;
const shop = async <T>(fn: string, args: object) => (await call(`/api/shop/${fn}`, JSON.stringify(args), {}, { DB: env.DB })).body as T;
async function hook(events: object[], secret = SECRET) {
  const body = JSON.stringify({ destination: 'x', events });
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))));
  return (await call('/api/shop/line', body, { 'x-line-signature': signature }, { DB: env.DB })).status;
}
const says = (text: string, userId = 'U1') => ({ type: 'message', replyToken: 'r1', source: { type: 'user', userId }, message: { type: 'text', text } });
const pushes = () => sent.filter((s) => s.path.endsWith('/push'));
const replies = () => sent.filter((s) => s.path.endsWith('/reply')).map((s) => s.body.messages![0]!.text);
const connect = () => rpc('save_line', { secret: SECRET, token: TOKEN, ...TEXTS });
const settings = async () => (await rpc<Bootstrap>('get_bootstrap')).settings;
const round = (state: string) => rpc('set_round', { day: TODAY, depart: '11:30', state });
async function delivery() {
  const o = order({ service: 'delivery', payMethod: 'promptpay', received: null, delivery: { day: TODAY, depart: '11:30', name: 'เมย์', phone: '0812345678', address: 'ซอย 1', mapUrl: '', fee: 0, status: 'pending', reason: null, settledAt: null, position: 0 } });
  await rpc('apply_op', { op: createOp(o) });
  return { id: o.id, code: (await rpc<Order>('get_order', { id: o.id })).delivery!.code! };
}

beforeEach(async () => {
  sent = [];
  menus = [{ richMenuId: 'other', name: 'ของร้านเอง' }];
  line = { active: true, success: true, status: 200 };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const { pathname: path, host } = new URL(url);
    sent.push({ path: `${init.method === 'DELETE' ? 'DELETE ' : ''}${path}`, body: typeof init.body === 'string' ? JSON.parse(init.body) as object : {}, host });
    if (line.status !== 200) return Response.json({ message: 'no' }, { status: line.status });
    if (path === '/v2/bot/richmenu/list') return Response.json({ richmenus: menus });
    if (path === '/v2/bot/richmenu') { menus.push({ richMenuId: `m${sent.length}`, name: 'chatam-menu' }); return Response.json({ richMenuId: menus.at(-1)!.richMenuId }); }
    if (init.method === 'DELETE') menus = menus.filter((m) => !path.endsWith(`/${m.richMenuId}`));
    if (path.endsWith('/content') && line.upload) return Response.json({ message: 'bad image' }, { status: line.upload });
    if (path === '/v2/bot/info') return Response.json({ userId: 'B', basicId: '@123abc', displayName: 'ChaTam' });
    if (path.endsWith('/webhook/test')) return Response.json({ success: line.success });
    if (path.endsWith('/webhook/endpoint') && line.endpoint) return Response.json({ message: 'Invalid webhook endpoint URL' }, { status: line.endpoint });
    if (path.endsWith('/webhook/endpoint')) return Response.json({ endpoint: '', active: line.active });
    if (path.endsWith('/consumption')) return Response.json({ totalUsage: 12 });
    if (path.endsWith('/quota')) return Response.json({ type: 'limited', value: 300 });
    return Response.json({});
  }));
  await rpc('remove_line');
  await env.DB.batch(['order_item_options', 'order_items', 'payments', 'order_tables', 'orders', 'applied_ops', 'deliveries', 'delivery_rounds', 'table_orders'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});
afterEach(() => vi.unstubAllGlobals());

it('connects from the settings page and never gives the codes back', async () => {
  await connect();
  expect(sent.find((s) => s.body.endpoint)?.body.endpoint).toBe(`${ORIGIN}/api/shop/line`);
  const s = await settings();
  expect(s.line).toMatchObject({ hasSecret: true, hasToken: true, name: 'ChaTam', ready: true });
  expect(JSON.stringify(s)).not.toMatch(new RegExp(`${SECRET}|${TOKEN}`));
  expect(await rpc<LineCheck>('check_line')).toEqual({ problem: null, used: 12, limit: 300, menu: false });
  await rpc('save_line', { ...TEXTS, outText: 'ไปแล้วนะ' });
  expect((await settings()).line).toMatchObject({ hasToken: true, outText: 'ไปแล้วนะ' });
  await rpc('remove_line');
  expect((await settings()).line).toMatchObject({ hasSecret: false, hasToken: false, ready: false });
});
it('keeps the working codes when a new one is wrong, and says what is missing', async () => {
  await connect();
  line.status = 401;
  expect(await call('/api/rpc/save_line', JSON.stringify({ token: `${TOKEN}x`, ...TEXTS }))).toMatchObject({ status: 409, body: { code: 'LINE_TOKEN' } });
  expect(await env.DB.prepare('SELECT line_token FROM settings').first('line_token')).toBe(TOKEN);
  line = { active: false, success: true, status: 200 };
  expect((await rpc<LineCheck>('check_line')).problem).toBe('webhook');
  expect((await settings()).line!.ready).toBe(false);
  line = { active: true, success: false, status: 200 };
  expect((await rpc<LineCheck>('check_line')).problem).toBe('secret');
});
it('says the local copy cannot be reached, instead of failing', async () => {
  await connect();
  line.endpoint = 400;
  expect(await rpc<LineCheck>('check_line')).toEqual({ problem: 'local', used: 12, limit: 300, menu: false });
  expect((await settings()).line).toMatchObject({ ready: false, name: 'ChaTam' });
});
it('puts the menu in LINE, replaces only its own, and takes it out again', async () => {
  await connect();
  const make = async (tiles: number, origin = 'https://localhost') => {
    const ctx = createExecutionContext();
    const res = await app.fetch(new Request(`${origin}/api/rpc/save_line_menu`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tiles, image: btoa('jpeg') }) }), asOwner, ctx);
    await waitOnExecutionContext(ctx);
    return (await res.json()) as object;
  };
  expect(await make(2, 'http://localhost')).toEqual({ code: 'LINE_LOCAL' });
  // รูปมีสามปุ่มแต่ร้านยังไม่เปิดให้เข้าด้วย LINE
  expect(await make(3)).toEqual({ code: 'LINE_MENU_OLD' });
  expect(menus).toHaveLength(1);
  expect(await make(2)).toEqual({ ok: true });
  await rpc('save_line', { ...TEXTS, loginId: '1234567890', loginSecret: SECRET });
  await rpc('save_point_rules', { on: true, earnPer: 1000, redeemPoints: 100, redeemValue: 5000, mode: 'baht', cups: 10 });
  sent = [];
  expect(await make(3)).toEqual({ ok: true });
  expect(sent.find((s) => s.body.areas)!.body.areas!.map((a) => a.action.uri)).toEqual(['', '?open=orders', '?open=points'].map((q) => `https://localhost/t/shop${q}`));
  expect(sent.find((s) => s.path.endsWith('/content'))!.host).toBe('api-data.line.me');
  expect(menus.map((m) => m.name)).toEqual(['ของร้านเอง', 'chatam-menu']);
  expect((await rpc<LineCheck>('check_line')).menu).toBe(true);
  // รูปส่งไม่ผ่าน ของเดิมต้องยังอยู่ และไม่เหลือเมนูครึ่ง ๆ
  const before = [...menus];
  line.upload = 400;
  expect(await make(3)).not.toHaveProperty('ok');
  expect(menus).toEqual(before);
  await rpc('remove_line_menu');
  expect(menus.map((m) => m.name)).toEqual(['ของร้านเอง']);
});
it('is for the owner only, and refuses messages LINE did not sign', async () => {
  await connect();
  const { id, code } = await delivery();
  for (const fn of ['save_line', 'check_line', 'remove_line', 'save_line_menu', 'remove_line_menu']) expect((await call(`/api/rpc/${fn}`, '{}', {}, { DB: env.DB })).status).toBe(401);
  expect(await hook([says(`รับแจ้งเตือน ${code}`)], 'f'.repeat(32))).toBe(401);
  expect((await call('/api/shop/line', '{"events":[]}', {}, { DB: env.DB })).status).toBe(401);
  expect(await count('SELECT COUNT(*) n FROM line_links WHERE order_id = ?', id)).toBe(0);
  await rpc('remove_line');
  expect(await hook([says(`รับแจ้งเตือน ${code}`)])).toBe(401);
});
it('tells a delivery customer once when the round leaves', async () => {
  const { code } = await delivery();
  expect((await shop<DeliveryView>('delivery', { code })).line).toBeNull();
  await connect();
  expect((await shop<DeliveryView>('delivery', { code })).line).toEqual({ id: '@123abc', linked: false });
  expect(await hook([says(`รับแจ้งเตือน ${code}`)])).toBe(200);
  expect(replies()[0]).toContain('ชาไทย x1');
  expect((await shop<DeliveryView>('delivery', { code })).line!.linked).toBe(true);
  await round('out');
  await round('open');
  await round('out');
  expect(pushes()).toHaveLength(1);
  expect(pushes()[0]!.body.to).toBe('U1');
  expect(pushes()[0]!.body.messages![0]!.text).toBe(`ร้านของฉัน บิล A001\nออกจากร้านแล้ว\nดูตำแหน่งคนส่ง ${ORIGIN}/t/d/${code}`.replace('ร้านของฉัน', (await settings()).shopName));
});
it('answers at once instead of using the quota when the round already left', async () => {
  await connect();
  const { code } = await delivery();
  await round('out');
  await hook([says(`รับแจ้งเตือน ${code}`)]);
  expect(replies()[0]).toContain('ออกจากร้านแล้ว');
  await round('out');
  expect(pushes()).toHaveLength(0);
});
it('tells a table customer when the food is done, even when they asked before paying', async () => {
  await connect();
  const o = order({ service: 'dine_in', source: 'table', queueNo: '' });
  await env.DB.prepare(`INSERT INTO table_orders (id, table_id, table_name, lines, note, total, pay_method, created_at) VALUES (?, 't1', '1', ?, '', 5500, 'cash', ?)`)
    .bind(o.id, JSON.stringify(o.lines), new Date().toISOString()).run();
  const mine = async () => (await shop<CustomerOrder[]>('orders', { ids: [o.id] }))[0]!;
  expect((await mine()).line).toEqual({ id: '@123abc', linked: false });
  await hook([says(`รับแจ้งเตือน ${o.id}`)]);
  expect((await mine()).line!.linked).toBe(true);
  await rpc('accept_table_order', { id: o.id, payMethod: 'cash', deviceId: 'd1' });
  for (const status of ['done', 'waiting', 'done'] as const) await rpc('apply_op', { op: statusOp(o.id, status) });
  expect(pushes()).toHaveLength(1);
  expect((await mine()).line).toBeNull();
});
it('stays quiet when turned off, blocked, or chatting about something else', async () => {
  await connect();
  const { code } = await delivery();
  await hook([says('ร้านเปิดกี่โมง')]);
  expect(replies()).toEqual([]);
  await hook([says('รับแจ้งเตือน 00000000000000000000000000000000')]);
  expect(replies()[0]).toContain('ไม่พบออเดอร์นี้');
  await hook([says(`รับแจ้งเตือน ${code}`), { type: 'unfollow', source: { userId: 'U1' } }]);
  await round('out');
  await round('open');
  await hook([says(`รับแจ้งเตือน ${code}`)]);
  await rpc('save_line', { ...TEXTS, outOn: false });
  expect((await shop<DeliveryView>('delivery', { code })).line).toBeNull();
  await round('out');
  expect(pushes()).toHaveLength(0);
});
it('still sends the round out when LINE is down or the free messages ran out', async () => {
  await connect();
  const { code } = await delivery();
  await hook([says(`รับแจ้งเตือน ${code}`)]);
  line.status = 429;
  expect(await round('out')).toEqual({ ok: true });
  expect((await shop<DeliveryView>('delivery', { code })).state).toBe('out');
});
