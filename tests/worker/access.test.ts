import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { asOwner, OWNER, send } from './helpers';

const FNS = ['get_bootstrap', 'apply_op', 'get_queue_version', 'get_queue', 'get_order', 'list_orders', 'last_queue_no', 'save_catalog',
  'save_settings', 'register_device', 'set_main_device', 'sales_report'];
const json = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' };
const prod = { DB: env.DB, OWNER_EMAIL: OWNER };
const signedIn = (email: string) => ({ aud: 'x', getIdentity: async () => ({ email }) });

describe('access', () => {
  it.each(FNS)('%s refuses strangers', async (fn) => {
    const path = `/api/rpc/${fn}`;
    expect((await send(path, json, prod)).status).toBe(401);
    expect((await send(path, json, prod, signedIn('other@example.test'))).status).toBe(401);
    expect((await send(path, json, { DB: env.DB }, signedIn(OWNER))).status).toBe(401);
  });
  it('refuses images to strangers', async () => expect((await send('/api/images/x', {}, prod)).status).toBe(401));
  it('lets the owner in through Access, whatever the letter case', async () =>
    expect((await send('/api/rpc/get_bootstrap', json, prod, signedIn('Owner@Example.test'), 'https://chatam.example')).status).toBe(200));
  it('ignores the local owner outside localhost', async () => {
    expect((await send('/api/rpc/get_bootstrap', json, asOwner, undefined, 'https://chatam.example')).status).toBe(401);
    expect((await send('/api/rpc/get_bootstrap', json, asOwner, undefined, 'http://localhost.evil.example')).status).toBe(401);
    expect((await send('/api/rpc/get_bootstrap', json, asOwner, undefined, 'http://127.0.0.1:5173')).status).toBe(200);
  });
  it('refuses writes from other sites or with another content type', async () => {
    const from = (headers: Record<string, string>) => send('/api/rpc/get_bootstrap', { method: 'POST', headers, body: '{}' });
    expect((await from({ 'content-type': 'application/json', origin: 'https://evil.example' })).status).toBe(403);
    expect((await from({ 'content-type': 'text/plain' })).status).toBe(415);
    expect((await from({ 'content-type': 'application/json', origin: 'http://localhost' })).status).toBe(200);
  });
  it('answers 404 for an unknown function and 400 for broken JSON', async () => {
    expect((await send('/api/rpc/toString', json)).status).toBe(404);
    expect((await send('/api/rpc/get_order', { ...json, body: '{' })).status).toBe(400);
  });
  it('sends the login page back to the app', async () => {
    const res = await send('/auth/start');
    expect([res.status, res.headers.get('location')]).toEqual([302, '/']);
  });
  it('stores small photos and refuses everything else', async () => {
    const put = (body: Uint8Array, id = 'img1') => send(`/api/images/${id}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body });
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    expect((await put(jpeg)).status).toBe(200);
    const got = await send('/api/images/img1');
    expect(got.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(jpeg);
    expect((await put(new TextEncoder().encode('<svg onload=alert(1)>'))).status).toBe(400);
    const big = new Uint8Array(100 * 1024 + 1); big.set(jpeg);
    expect((await put(big)).status).toBe(400);
    expect((await send('/api/images/none')).status).toBe(404);
  });
});
