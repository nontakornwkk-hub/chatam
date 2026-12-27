import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError, createBackend, OfflineError, RejectedError } from './index';

const backend = createBackend();
const reply = (res: Response | Error) => vi.stubGlobal('fetch', vi.fn(async () => { if (res instanceof Error) throw res; return res.type === 'opaqueredirect' ? res : res.clone(); }));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const failure = () => backend.call('get_queue').then(() => 'ok', (e: Error) => e);
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('errors', () => {
  it('returns the data on success', async () => { reply(json(200, [1])); expect(await backend.call('get_queue')).toEqual([1]); });
  it('treats temporary failures as offline', async () => {
    for (const res of [new TypeError('Failed to fetch'), json(429, {}), json(500, {}), json(503, { code: 'UNAVAILABLE' }), json(403, {}),
      new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }), new Response('<html>', { status: 400, headers: { 'content-type': 'text/html' } })]) {
      reply(res);
      expect(await failure()).toBeInstanceOf(OfflineError);
    }
  });
  it('recognises an expired login', async () => {
    reply(json(401, { code: 'NOT_OWNER' }));
    expect(await failure()).toBeInstanceOf(AuthError);
    expect(await failure()).toMatchObject({ by: 'code' });
    const redirect = new Response(null); Object.defineProperty(redirect, 'type', { value: 'opaqueredirect' });
    reply(redirect);
    expect(await failure()).toBeInstanceOf(AuthError);
    expect(await failure()).toMatchObject({ by: 'access' });
  });
  it('passes on why data was refused', async () => {
    for (const status of [400, 409]) {
      reply(json(status, { code: 'TOTAL_MISMATCH' }));
      expect(await failure()).toMatchObject({ code: 'TOTAL_MISMATCH' });
      reply(json(status, { code: 'TOTAL_MISMATCH' }));
      expect(await failure()).toBeInstanceOf(RejectedError);
    }
  });
});

describe('watching for changes', () => {
  let version = 1; let catalogVersion = 1; let hidden = false;
  beforeEach(() => {
    vi.useFakeTimers();
    version = 1; catalogVersion = 1; hidden = false;
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { version, catalogVersion })));
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  });
  it('asks every 3 seconds and reports only real changes', async () => {
    const seen: unknown[] = [];
    const stop = backend.onQueueChange((c) => void seen.push(c));
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([{ queue: true, catalog: true }]); // ครั้งแรกถือว่าเปลี่ยน กันข้อมูลที่ตกหล่นก่อนเริ่มฟัง
    await vi.advanceTimersByTimeAsync(6000);
    expect(seen).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(3);
    version = 2;
    await vi.advanceTimersByTimeAsync(3000);
    catalogVersion = 2;
    await vi.advanceTimersByTimeAsync(3000);
    expect(seen.slice(1)).toEqual([{ queue: true, catalog: false }, { queue: false, catalog: true }]);
    stop();
    await vi.advanceTimersByTimeAsync(9000);
    expect(fetch).toHaveBeenCalledTimes(5);
  });
  it('stops while hidden and asks at once when shown', async () => {
    const stop = backend.onQueueChange(() => {});
    await vi.advanceTimersByTimeAsync(0);
    hidden = true; document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(30000);
    expect(fetch).toHaveBeenCalledTimes(1);
    hidden = false; document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    stop();
  });
  it('tries again when loading the change failed', async () => {
    let calls = 0;
    const stop = backend.onQueueChange(async () => { if (++calls === 1) throw new OfflineError('x'); });
    await vi.advanceTimersByTimeAsync(9000);
    expect(calls).toBe(2);
    stop();
  });
  it('reports the connection state', async () => {
    const states: string[] = [];
    const stop = backend.onQueueChange(() => {}, (s) => states.push(s));
    await vi.advanceTimersByTimeAsync(0);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('x'); }));
    await vi.advanceTimersByTimeAsync(3000);
    vi.stubGlobal('fetch', vi.fn(async () => json(401, {})));
    await vi.advanceTimersByTimeAsync(3000);
    expect(states).toEqual(['online', 'offline', 'login']);
    stop();
  });
});
