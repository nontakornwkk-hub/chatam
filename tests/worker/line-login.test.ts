import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Bootstrap } from '../../src/domain/api';
import type { LineClaim, LineCustomer, PastBill } from '../../src/domain/line';
import type { Member } from '../../src/domain/member';
import type { Quote, Slots } from '../../src/domain/shop';
import type { CustomerOrder, ShopMenu, TableOrder } from '../../src/domain/table-order';
import app from '../../worker/index';
import { asOwner, count, statusOp } from './helpers';

const ORIGIN = 'https://shop.example.test';
const SECRET = 'fedcba9876543210fedcba9876543210';
const TOKEN = 'made-up-token-for-tests-only-0000000000000000000000';
const TEXTS = { outOn: true, doneOn: true, outText: 'ออกจากร้านแล้ว', doneText: 'ทำเสร็จแล้ว' };
const PHONE = '0812345678';
let code: string;
/** คนที่กำลังล็อกอินใน LINE จำลอง */
let who: { sub: string; name: string; picture?: string };
let line: { tokenStatus: number; nonce: string | null; friend: boolean };
let forms: Record<string, string>[];
let pushed: string[];

async function fetchApp(path: string, init: RequestInit = {}, bindings: object = { DB: env.DB }, origin = ORIGIN) {
  const ctx = createExecutionContext();
  const res = await app.fetch(new Request(origin + path, { redirect: 'manual', ...init }), bindings, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}
const json = (args: object, cookie = '') => ({ method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(args) });
const rpc = async <T>(fn: string, args: object = {}) => (await fetchApp(`/api/rpc/${fn}`, json(args), asOwner, 'http://localhost')).json() as Promise<T>;
const shop = async <T>(fn: string, args: object, cookie = '') => (await fetchApp(`/api/shop/${fn}`, json(args, cookie))).json() as Promise<T>;
const cookieOf = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`) && !c.startsWith(`${name}=;`));

async function start() {
  const res = await fetchApp(`/api/shop/login/line?table=${code}`);
  const url = new URL(res.headers.get('location')!);
  return { url, state: url.searchParams.get('state')!, nonce: url.searchParams.get('nonce')!, set: cookieOf(res, 'chatam_login')! };
}
const back = (query: Record<string, string>, set = '') => fetchApp(`/api/shop/login/back?${new URLSearchParams(query)}`, { headers: { cookie: set.split(';')[0]! } });
async function login(sub = 'U1', name = 'เมย์') {
  who = { sub, name, picture: `https://profile.line-scdn.net/${sub}` };
  const s = await start();
  line.nonce = s.nonce;
  const res = await back({ code: 'c', state: s.state }, s.set);
  expect(res.headers.get('location')).toBe(`/t/${code}?line=ok`);
  return cookieOf(res, 'chatam_customer')!.split(';')[0]!;
}
const me = async (cookie: string) => (await shop<{ me: LineCustomer | null }>('me', {}, cookie)).me;
async function place(cookie = '') {
  const id = crypto.randomUUID();
  await shop('order', { code, id, lines: [{ productId: 'tea', optionIds: [], qty: 1, note: '' }], note: '', payMethod: 'cash', total: 4000 }, cookie);
  return id;
}
const accept = (id: string) => rpc('accept_table_order', { id, deviceId: 'd1' });
const pay = (id: string, total = 4000) => rpc('settle_bills', { ids: [id], payMethod: 'cash', total });
const members = async () => (await rpc<{ members: Member[] }>('list_members')).members;
const claims = () => rpc<LineClaim[]>('line_claims');
const setup = () => rpc('save_line', { loginId: '1234567890', loginSecret: SECRET, ...TEXTS });

beforeEach(async () => {
  [line, forms, pushed] = [{ tokenStatus: 200, nonce: null, friend: true }, [], []];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const { pathname: path } = new URL(url);
    if (init.body instanceof URLSearchParams) forms.push(Object.fromEntries(init.body));
    if (path === '/oauth2/v2.1/token') return Response.json({ access_token: 'x', id_token: 'signed' }, { status: line.tokenStatus });
    if (path === '/oauth2/v2.1/verify') return Response.json({ ...who, nonce: line.nonce });
    if (path.startsWith('/v2/bot/profile/')) return Response.json({}, { status: line.friend ? 200 : 404 });
    if (path === '/v2/bot/richmenu/list') return Response.json({ richmenus: [] });
    if (path === '/v2/bot/info') return Response.json({ basicId: '@123abc', displayName: 'ChaTam', pictureUrl: 'https://profile.line-scdn.net/shop' });
    if (path.endsWith('/push')) pushed.push((JSON.parse(init.body as string) as { to: string }).to);
    return Response.json({ active: true, success: true, type: 'limited', value: 300, totalUsage: 1 });
  }));
  await env.DB.batch(['line_customers', 'line_sessions', 'line_links', 'members', 'table_orders', 'table_links', 'order_tables', 'shop_tables', 'order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'products', 'categories'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await env.DB.prepare('UPDATE settings SET points_on = 1, points_earn_per = 1000, qr_open = 1').run();
  await rpc('remove_line');
  await rpc('save_catalog', { entity: 'category', row: { id: 'c', name: 'ชา', sort: 0 } });
  await rpc('save_catalog', { entity: 'product', row: { id: 'tea', categoryId: 'c', name: 'ชาไทย', price: 4000, soldOut: false, imageId: null, sort: 0, optionGroupIds: [] } });
  await rpc('save_catalog', { entity: 'table', row: { id: 't1', name: '1', kind: 'camp', seats: 4, sort: 0 } });
  code = (await rpc<{ code: string }[]>('table_links'))[0]!.code;
});
afterEach(() => vi.unstubAllGlobals());

it('offers the login only when both codes are in, and never shows them', async () => {
  const offered = async () => (await shop<ShopMenu>('menu', { code })).login;
  expect(await offered()).toBe(false);
  expect((await fetchApp(`/api/shop/login/line?table=${code}`)).headers.get('location')).toBe(`/t/${code}?line=failed`);
  await rpc('save_line', { loginId: '1234567890', ...TEXTS });
  expect(await offered()).toBe(false);
  await setup();
  expect(await offered()).toBe(true);
  const { settings } = await rpc<Bootstrap>('get_bootstrap');
  expect(settings.line).toMatchObject({ hasLoginId: true, hasLoginSecret: true, loginOk: false });
  expect(JSON.stringify(settings)).not.toMatch(new RegExp(`${SECRET}|1234567890`));
  await login();
  expect((await rpc<Bootstrap>('get_bootstrap')).settings.line!.loginOk).toBe(true);
  await rpc('remove_line');
  expect(await offered()).toBe(false);
});
it('shows the picture of the connected shop account and keeps it up to date', async () => {
  await rpc('save_line', { secret: SECRET, token: TOKEN, ...TEXTS });
  const picture = async () => (await rpc<Bootstrap>('get_bootstrap')).settings.line!.picture;
  expect(await picture()).toBe('https://profile.line-scdn.net/shop');
  await env.DB.prepare(`UPDATE settings SET line_picture = 'https://old.example'`).run();
  await rpc('check_line');
  expect(await picture()).toBe('https://profile.line-scdn.net/shop');
});
it('signs a customer in with LINE and shows their own picture', async () => {
  await setup();
  const { url, set } = await start();
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: '1234567890', redirect_uri: `${ORIGIN}/api/shop/login/back`, scope: 'profile openid', code_challenge_method: 'S256' });
  expect(url.search).toContain('scope=profile%20openid');
  expect(set).toMatch(/HttpOnly/i);
  const cookie = await login();
  expect(forms[0]).toMatchObject({ grant_type: 'authorization_code', client_secret: SECRET });
  expect(await me(cookie)).toEqual({ name: 'เมย์', picture: 'https://profile.line-scdn.net/U1', state: 'new', phone: null, points: null, addresses: [], alerts: null });
  expect(await count('SELECT COUNT(*) n FROM line_sessions WHERE token = ?', cookie.split('=')[1])).toBe(0);
  await shop('leave', {}, cookie);
  expect(await me(cookie)).toBeNull();
});
it('refuses a login that was not started here, was cancelled, or LINE does not confirm', async () => {
  await setup();
  who = { sub: 'U1', name: 'x' };
  const s = await start();
  line.nonce = s.nonce;
  const result = async (query: Record<string, string>, set = s.set) => {
    const res = await back(query, set);
    expect(cookieOf(res, 'chatam_customer')).toBeUndefined();
    return res.headers.get('location');
  };
  expect(await result({ code: 'c', state: s.state }, '')).toBe(`/t/${code}?line=again`);
  expect(await result({ code: 'c', state: 'f'.repeat(64) + code })).toBe(`/t/${code}?line=again`);
  expect(await result({ error: 'ACCESS_DENIED', state: s.state })).toBe(`/t/${code}?line=cancelled`);
  line.nonce = 'someone-else';
  expect(await result({ code: 'c', state: s.state })).toBe(`/t/${code}?line=failed`);
  line.tokenStatus = 400;
  expect(await result({ code: 'c', state: s.state })).toBe(`/t/${code}?line=failed`);
  for (const state of ['', 'x', `${'f'.repeat(64)}//evil.example`]) expect((await back({ code: 'c', state }, s.set)).status).toBe(400);
  expect((await fetchApp('/api/shop/login/line?table=//evil.example')).status).toBe(400);
  expect(await count('SELECT COUNT(*) n FROM line_customers')).toBe(0);
});
it('does not let a customer into the shop side', async () => {
  await setup();
  const cookie = await login();
  for (const fn of ['line_claims', 'answer_claim', 'unlink_line', 'list_members']) expect((await fetchApp(`/api/rpc/${fn}`, json({}, cookie), { DB: env.DB, OWNER_EMAIL: 'owner@example.test' })).status).toBe(401);
  expect((await fetchApp('/api/shop/join', json({ phone: PHONE }))).status).toBe(409);
});
it('makes a new phone a member at once and gives points when the money is in', async () => {
  await setup();
  const cookie = await login();
  const before = await place(cookie);
  await accept(before);
  await shop('join', { phone: PHONE }, cookie);
  expect((await me(cookie))!.points).toBe(0);
  await pay(before);
  expect(await me(cookie)).toMatchObject({ state: 'member', phone: PHONE, points: 4 });
  const id = await place(cookie);
  expect((await rpc<TableOrder[]>('list_table_orders'))[0]!.customer).toEqual({ name: 'เมย์', picture: 'https://profile.line-scdn.net/U1', waiting: false });
  expect((await me(cookie))!.points).toBe(4);
  await accept(id);
  await pay(id);
  expect((await me(cookie))!.points).toBe(8);
  await accept(await place());
  expect((await me(cookie))!.points).toBe(8);
  expect(await members()).toMatchObject([{ phone: PHONE, name: 'เมย์', points: 8, bills: 2, line: { name: 'เมย์', picture: 'https://profile.line-scdn.net/U1' } }]);
});
it('asks the owner before joining a phone that already has points', async () => {
  await setup();
  await rpc('save_member', { id: 'm1', phone: PHONE, name: 'พี่เมย์' });
  const cookie = await login();
  await shop('join', { phone: PHONE }, cookie);
  expect(await me(cookie)).toMatchObject({ state: 'waiting', phone: PHONE, points: null });
  const early = await place(cookie);
  await accept(early);
  await pay(early);
  expect((await members())[0]).toMatchObject({ points: 0, line: null });
  const [claim] = await claims();
  expect(claim).toEqual({ userId: 'U1', name: 'เมย์', picture: 'https://profile.line-scdn.net/U1', memberName: 'พี่เมย์', phone: PHONE });
  expect(await rpc('answer_claim', { userId: 'U1', phone: '0899999999', accept: true })).toEqual({ code: 'CLAIM_GONE' });
  await rpc('answer_claim', { userId: 'U1', phone: PHONE, accept: true });
  expect(await claims()).toEqual([]);
  expect(await me(cookie)).toMatchObject({ state: 'member', points: 4 });

  const other = await login('U2', 'คนอื่น');
  await shop('join', { phone: PHONE }, other);
  await rpc('answer_claim', { userId: 'U2', phone: PHONE, accept: false });
  expect(await me(other)).toMatchObject({ state: 'new', phone: null });
  expect((await me(cookie))!.state).toBe('member');
  await rpc('unlink_line', { id: 'm1' });
  expect((await me(cookie))!.state).toBe('new');
});
it('puts the LINE name and phone on an online order, and limits each account', async () => {
  await setup();
  await rpc('save_pickup', { on: true, ship: false, from: '04:00', to: '03:50', step: 10, capacity: 50, pieceMin: 2 });
  const cookie = await login();
  const buy = async () => {
    const id = crypto.randomUUID();
    const { pickup } = await shop<Slots>('slots', {});
    const { day, time } = pickup[2]!;
    const res = await shop<{ code?: string }>('order', { code: 'shop', id, kind: 'pickup', lines: [{ productId: 'tea', optionIds: [], qty: 1, note: '' }], note: '', payMethod: 'cash', total: 4000, slot: { day, time } }, cookie);
    return res.code ?? id;
  };
  const contactOf = async (id: string) => (await rpc<TableOrder[]>('list_table_orders')).find((o) => o.id === id)!.contact;
  expect(await contactOf(await buy())).toMatchObject({ name: 'เมย์', phone: '' });
  await shop('join', { phone: PHONE }, cookie);
  expect(await contactOf(await buy())).toMatchObject({ name: 'เมย์', phone: PHONE });
  await buy();
  expect(await buy()).toBe('TOO_MANY');
});
it('forgets the LINE account together with the member', async () => {
  await setup();
  const cookie = await login();
  await shop('join', { phone: PHONE }, cookie);
  await place(cookie);
  await rpc('delete_member', { id: (await members())[0]!.id });
  expect(await me(cookie)).toBeNull();
  for (const sql of ['SELECT COUNT(*) n FROM line_customers', 'SELECT COUNT(*) n FROM line_sessions', 'SELECT COUNT(*) n FROM table_orders WHERE line_user IS NOT NULL']) expect(await count(sql)).toBe(0);
});
it('tells a signed-in friend the food is done without asking, and leaves others the button', async () => {
  await rpc('save_line', { secret: SECRET, token: TOKEN, loginId: '1234567890', loginSecret: SECRET, ...TEXTS });
  const cookie = await login();
  const linked = async (id: string) => (await shop<CustomerOrder[]>('orders', { ids: [id] }))[0]!.line!.linked;
  const id = await place(cookie);
  expect(await linked(id)).toBe(true);
  await accept(id);
  await rpc('apply_op', { op: statusOp(id, 'done') });
  expect(pushed).toEqual(['U1']);
  line.friend = false;
  expect(await linked(await place(cookie))).toBe(false);
  expect(await linked(await place())).toBe(false);
});
it('keeps the name, addresses and alert switch of a signed-in customer', async () => {
  await rpc('save_line', { secret: SECRET, token: TOKEN, loginId: '1234567890', loginSecret: SECRET, ...TEXTS });
  const cookie = await login();
  const addresses = [{ id: 'a', label: 'บ้าน', text: '12 ถนนไทยจังโหลน', pin: { lat: 6.64, lng: 100.42 }, note: '' }];
  await shop('profile', { name: 'มินตรา', alerts: false, addresses }, cookie);
  expect(await me(cookie)).toMatchObject({ name: 'มินตรา', alerts: false, addresses });
  const id = await place(cookie);
  expect((await shop<CustomerOrder[]>('orders', { ids: [id] }))[0]!.line!.linked).toBe(false);
  await login(); // ชื่อใน LINE ต้องไม่ทับชื่อที่ตั้งเอง
  expect((await me(cookie))!.name).toBe('มินตรา');
  expect((await fetchApp('/api/shop/profile', json({ name: 'x', alerts: true, addresses: [] }))).status).toBe(409);
  expect(await shop('history', {})).toEqual([]);
});
it('gives a free drink for ten points, and never spends the same points twice', async () => {
  await setup();
  await rpc('save_point_rules', { on: true, earnPer: 1000, redeemPoints: 100, redeemValue: 5000, mode: 'cup', cups: 2 });
  await rpc('save_pickup', { on: true, ship: true, from: '04:00', to: '03:50', step: 10, capacity: 500, pieceMin: 0 });
  const cookie = await login();
  await shop('join', { phone: PHONE }, cookie);
  for (let i = 0; i < 2; i++) { const id = await place(cookie); await accept(id); await pay(id); }
  expect((await me(cookie))!.points).toBe(2);
  const lines = [{ productId: 'tea', optionIds: [], qty: 2, note: '' }];
  const quote = () => shop<Quote>('quote', { kind: 'pickup', lines, usePoints: true }, cookie);
  expect(await quote()).toMatchObject({ reward: 4000, total: 4000, earned: 1 });
  const { pickup: [slot] } = await shop<Slots>('slots', {});
  const id = crypto.randomUUID();
  expect(await shop('order', { code: 'shop', id, kind: 'pickup', lines, note: '', payMethod: 'cash', total: 4000, usePoints: true, slot, contact: { name: 'เมย์', phone: PHONE } }, cookie)).toEqual({ ok: true });
  expect(await quote()).toMatchObject({ reward: 0, total: 8000 });
  await accept(id);
  expect((await me(cookie))!.points).toBe(0);
  await pay(id);
  expect((await me(cookie))!.points).toBe(1);
  expect((await shop<PastBill[]>('history', {}, cookie))[0]).toMatchObject({ id, used: 2, earned: 1, total: 4000 });
  await rpc('save_point_rules', { on: true, earnPer: 1000, redeemPoints: 100, redeemValue: 5000, mode: 'baht', cups: 10 });
});
it('gives no points while the shop has them turned off', async () => {
  await setup();
  await env.DB.prepare('UPDATE settings SET points_on = 0').run();
  const cookie = await login();
  await shop('join', { phone: PHONE }, cookie);
  await accept(await place(cookie));
  expect(await me(cookie)).toMatchObject({ state: 'member', points: null });
  expect(await count('SELECT COALESCE(SUM(points_earned), 0) n FROM orders')).toBe(0);
});
