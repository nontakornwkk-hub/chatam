import { env } from 'cloudflare:test';
import { sign } from 'hono/jwt';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { asOwner, OWNER, send } from './helpers';

const FNS = ['get_bootstrap', 'apply_op', 'get_queue_version', 'get_queue', 'get_order', 'list_orders', 'last_queue_no', 'save_catalog',
  'save_settings', 'register_device', 'set_main_device', 'sales_report'];
const json = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' };
const TEAM = 'shop-test';
const prod = { DB: env.DB, OWNER_EMAIL: OWNER, ACCESS_TEAM: TEAM, ACCESS_AUD: 'app-1' };
const makeKey = async (kid: string) => {
  const pair = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const jwk = async (k: CryptoKey) => ({ ...(await crypto.subtle.exportKey('jwk', k)) as JsonWebKey, kid, alg: 'RS256' });
  return { secret: await jwk(pair.privateKey), open: await jwk(pair.publicKey) };
};
const [real, fake, next] = await Promise.all([makeKey('k1'), makeKey('k1'), makeKey('k2')]);
const signedIn = (email: string, over: object = {}, key = real) => {
  const now = Math.floor(Date.now() / 1000);
  return sign({ email, aud: ['app-1'], iss: `https://${TEAM}.cloudflareaccess.com`, iat: now, exp: now + 60, ...over }, key.secret, 'RS256');
};
let published: object[];
const certs = vi.fn(async (url: string | URL | Request) => {
  expect(String(url)).toBe(`https://${TEAM}.cloudflareaccess.com/cdn-cgi/access/certs`);
  return Response.json({ keys: published });
});
beforeEach(() => { published = [real.open]; certs.mockClear(); vi.stubGlobal('fetch', certs); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('access', () => {
  it.each(FNS)('%s refuses strangers', async (fn) => {
    const path = `/api/rpc/${fn}`;
    expect((await send(path, json, prod)).status).toBe(401);
    expect((await send(path, json, prod, await signedIn('other@example.test'))).status).toBe(401);
    expect((await send(path, json, { DB: env.DB, OWNER_EMAIL: OWNER }, await signedIn(OWNER))).status).toBe(401);
  });
  it('refuses images to strangers', async () => expect((await send('/api/images/x', {}, prod)).status).toBe(401));
  it('lets the owner in through Access, whatever the letter case', async () =>
    expect((await send('/api/rpc/get_bootstrap', json, prod, await signedIn('Owner@Example.test'), 'https://chatam.example')).status).toBe(200));
  it('refuses a login that is forged, expired, or for another app or team', async () => {
    const now = Math.floor(Date.now() / 1000);
    const bad = await Promise.all([signedIn(OWNER, {}, fake), signedIn(OWNER, { exp: now - 1 }), signedIn(OWNER, { exp: undefined }), signedIn(OWNER, { aud: ['app-2'] }), signedIn(OWNER, { iss: 'https://evil.cloudflareaccess.com' }),
      sign({ email: OWNER, aud: ['app-1'], iss: `https://${TEAM}.cloudflareaccess.com`, exp: now + 60 }, 'guess', 'HS256')]);
    for (const token of [...bad, 'not-a-token']) expect((await send('/api/rpc/get_bootstrap', json, prod, token)).status).toBe(401);
  });
  it('reads the public keys once, and again when Cloudflare changes them', async () => {
    const team = { ...prod, ACCESS_TEAM: TEAM };
    const status = async (key: typeof real) => (await send('/api/rpc/get_queue_version', json, team, await signedIn(OWNER, {}, key))).status;
    expect([await status(real), await status(real)]).toEqual([200, 200]);
    expect(certs.mock.calls.length).toBeLessThanOrEqual(1);
    published = [real.open, next.open];
    vi.useFakeTimers({ now: Date.now() + 2 * 60_000, toFake: ['Date'] });
    expect(await status(next)).toBe(200);
  });
  it('says it is unavailable, not signed out, when the keys cannot be read', async () => {
    vi.useFakeTimers({ now: Date.now() + 86400_000, toFake: ['Date'] });
    certs.mockImplementationOnce(async () => new Response('', { status: 500 }));
    expect((await send('/api/rpc/get_bootstrap', json, prod, await signedIn(OWNER))).status).toBe(503);
  });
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
