import { env } from 'cloudflare:test';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import app from '../../worker/index';
import { asOwner, count, rpc, send } from './helpers';

const CODE = '48302917';
const SHOP = 'https://chatam.example';
const live = { DB: env.DB, OWNER_EMAIL: 'owner@example.test' };
const headers = { 'content-type': 'application/json' };
const enter = (code: unknown, ip = '203.0.113.1', more: Record<string, string> = {}) =>
  send('/auth/code', { method: 'POST', headers: { ...headers, 'cf-connecting-ip': ip, ...more }, body: JSON.stringify({ code }) }, live, undefined, SHOP);
const cookieOf = (res: Response) => res.headers.get('set-cookie')?.split(';')[0] ?? '';
const as = (cookie: string, fn = 'get_bootstrap', args: unknown = {}) =>
  send(`/api/rpc/${fn}`, { method: 'POST', headers: { ...headers, cookie }, body: JSON.stringify(args) }, live, undefined, SHOP);
const codeOf = async (res: Response) => [res.status, (await res.json<{ code?: string }>()).code];

beforeEach(async () => {
  await env.DB.batch(['shop_code', 'owner_sessions', 'code_tries'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  await rpc('save_shop_code', { code: CODE });
});
afterEach(() => { vi.useRealTimers(); });

it('lets a device in with the shop code, and keeps it in', async () => {
  const res = await enter(CODE);
  expect(res.status).toBe(200);
  expect(res.headers.get('set-cookie')).toMatch(/HttpOnly/);
  expect(res.headers.get('set-cookie')).toMatch(/Secure/);
  expect(res.headers.get('set-cookie')).toMatch(/SameSite=Strict/);
  expect((await as(cookieOf(res))).status).toBe(200);
});
it('refuses a wrong code, no code and a made-up session', async () => {
  const res = await enter('59413028');
  expect(res.headers.get('set-cookie')).toBeNull();
  expect(await codeOf(res)).toEqual([409, 'WRONG_CODE']);
  expect((await enter(undefined)).status).toBe(400);
  for (const cookie of ['', 'chatam_owner=', `chatam_owner=${'0'.repeat(64)}`]) expect((await as(cookie)).status).toBe(401);
});
it('refuses everyone while no code has been set', async () => {
  await env.DB.prepare('DELETE FROM shop_code').run();
  expect(await codeOf(await enter(''))).toEqual([409, 'WRONG_CODE']);
});
it('keeps neither the code nor a usable session in the database', async () => {
  const token = cookieOf(await enter(CODE)).split('=')[1]!;
  const { results } = await env.DB.prepare('SELECT hash, salt FROM shop_code').all();
  expect(JSON.stringify(results)).not.toContain(CODE);
  expect(await count('SELECT COUNT(*) n FROM owner_sessions WHERE token = ?', token)).toBe(0);
});
it('never sends the code to the shop pages', async () => {
  const { hash } = (await env.DB.prepare('SELECT hash FROM shop_code').first<{ hash: string }>())!;
  expect(JSON.stringify(await rpc('get_bootstrap'))).not.toContain(hash);
  expect(await rpc('shop_code')).toEqual({ set: true, devices: 1 });
});
it('stops guessing after five wrong codes, even with the right one, for 15 minutes', async () => {
  for (let i = 0; i < 5; i += 1) expect(await codeOf(await enter(`wrong code ${i}`))).toEqual([409, 'WRONG_CODE']);
  expect(await codeOf(await enter(CODE))).toEqual([409, 'LOCKED']);
  expect((await enter(CODE, '203.0.113.2')).status).toBe(200);
  vi.useFakeTimers({ now: Date.now() + 15 * 60_000 + 1000, toFake: ['Date'] });
  expect((await enter(CODE)).status).toBe(200);
});
it('stops one network after twenty wrong codes in a day, long before it can lock everyone out', async () => {
  const start = Date.now();
  for (let round = 0; round < 4; round += 1) {
    vi.useFakeTimers({ now: start + round * 16 * 60_000, toFake: ['Date'] });
    for (let i = 0; i < 5; i += 1) expect(await codeOf(await enter('59413028'))).toEqual([409, 'WRONG_CODE']);
  }
  vi.setSystemTime(start + 5 * 16 * 60_000);
  expect(await codeOf(await enter(CODE))).toEqual([409, 'LOCKED_DAY']);
  expect((await enter(CODE, '203.0.113.2')).status).toBe(200);
});
it('counts guesses sent at the same moment', async () => {
  const codes = await Promise.all(Array.from({ length: 12 }, async (_, i) => (await codeOf(await enter(`wrong code ${i}`)))[1]));
  expect(codes.filter((c) => c === 'WRONG_CODE')).toHaveLength(5);
});
it('counts one home network as one guesser', async () => {
  for (let i = 0; i < 5; i += 1) await enter('wrong code', `2001:db8:1:2:${i}::1`);
  expect(await codeOf(await enter(CODE, '2001:db8:1:2:ffff::9'))).toEqual([409, 'LOCKED']);
  expect((await enter(CODE, '2001:db8:1:3::1')).status).toBe(200);
});
it('stops guessing that is spread over many networks, while signed-in devices keep working', async () => {
  const cookie = cookieOf(await enter(CODE, '198.51.100.1'));
  await env.DB.prepare("UPDATE code_tries SET tries = 100 WHERE who = 'all'").run();
  expect(await codeOf(await enter(CODE, '198.51.100.2'))).toEqual([409, 'LOCKED_DAY']);
  vi.useFakeTimers({ now: Date.now() + 86400_000 + 1000, toFake: ['Date'] });
  expect((await enter(CODE, '198.51.100.2')).status).toBe(200);
  expect((await as(cookie)).status).toBe(200);
});
it('forgets earlier mistakes after the right code', async () => {
  for (let i = 0; i < 4; i += 1) await enter('wrong code');
  expect((await enter(CODE)).status).toBe(200);
  for (let i = 0; i < 4; i += 1) await enter('wrong code');
  expect((await enter(CODE)).status).toBe(200);
});
it('signs out every other device when the code changes', async () => {
  const [ipad, phone] = [cookieOf(await enter(CODE)), cookieOf(await enter(CODE))];
  const res = await as(ipad, 'save_shop_code', { code: '70524139' });
  expect(res.status).toBe(200);
  expect([(await as(phone)).status, (await as(cookieOf(res))).status]).toEqual([401, 200]);
  expect(await codeOf(await enter(CODE))).toEqual([409, 'WRONG_CODE']);
});
it('signs out the other devices and stays in on this one', async () => {
  const [ipad, phone] = [cookieOf(await enter(CODE)), cookieOf(await enter(CODE))];
  const res = await as(ipad, 'leave_others');
  expect(res.status).toBe(200);
  expect([(await as(phone)).status, (await as(cookieOf(res))).status]).toEqual([401, 200]);
  expect(await rpc('shop_code')).toEqual({ set: true, devices: 1 });
});
it('signs out this device', async () => {
  const cookie = cookieOf(await enter(CODE));
  const res = await send('/auth/leave', { method: 'POST', headers: { ...headers, cookie }, body: '{}' }, live, undefined, SHOP);
  expect(await res.json()).toEqual({ access: false });
  expect((await as(cookie)).status).toBe(401);
});
it('stays signed in while it is used, and ends after 400 idle days', async () => {
  const day = 86400_000;
  const start = Date.now();
  const cookie = cookieOf(await enter(CODE));
  vi.useFakeTimers({ now: start + 390 * day, toFake: ['Date'] });
  const used = await as(cookie);
  expect([used.status, cookieOf(used)]).toEqual([200, cookie]);
  vi.setSystemTime(start + 700 * day);
  expect((await as(cookie)).status).toBe(200);
  vi.setSystemTime(start + 1101 * day);
  expect((await as(cookie)).status).toBe(401);
});
it('refuses weak codes and the shop phone', async () => {
  await rpc('save_settings', { ...(await rpc<{ settings: object }>('get_bootstrap')).settings, promptpayId: '0812345678' });
  for (const code of ['48302', '123456', '0812345678', 'fries and tea']) expect(await codeOf(await send('/api/rpc/save_shop_code', { method: 'POST', headers, body: JSON.stringify({ code }) }))).toEqual([409, 'WEAK_CODE']);
});
it('refuses strangers and other sites', async () => {
  for (const fn of ['shop_code', 'save_shop_code', 'leave_others']) expect((await as('', fn, { code: CODE })).status).toBe(401);
  expect((await enter(CODE, '203.0.113.9', { origin: 'https://evil.example' })).status).toBe(403);
  const plain = await send('/auth/code', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ code: CODE }) }, live, undefined, SHOP);
  expect(plain.status).toBe(415);
});
it('asks for the code when a device without a login opens the login address', async () => {
  const to = async (bindings: object, origin: string) => (await send('/auth/start', {}, bindings, undefined, origin)).headers.get('location');
  expect([await to(live, SHOP), await to(asOwner, 'http://localhost')]).toEqual(['/?login=1', '/']);
});
it('clears old sessions and guesses every night', async () => {
  await enter(CODE);
  await env.DB.batch([env.DB.prepare("UPDATE owner_sessions SET expires_at = '2020-01-01'"), env.DB.prepare("UPDATE code_tries SET until = '2020-01-01'")]);
  await app.scheduled({} as ScheduledController, live);
  expect(await count('SELECT (SELECT COUNT(*) FROM owner_sessions) + (SELECT COUNT(*) FROM code_tries) n')).toBe(0);
});
it('still takes a code with letters that was set before the number pad', async () => {
  // ค่าแฮชของ 'fries and tea' ด้วยเกลือ 'salt' ที่รุ่นก่อนบันทึกไว้
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode('fries and tea'), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('salt'), iterations: 25_000 }, key, 256);
  const hash = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare("UPDATE shop_code SET hash = ?, salt = 'salt'").bind(hash).run();
  expect((await enter('fries and tea')).status).toBe(200);
});
