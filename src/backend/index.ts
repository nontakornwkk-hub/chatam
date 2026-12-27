import type { QueueVersion } from '../domain/api';
import { AuthError, type Backend, type Connection, OfflineError, RejectedError } from './types';

export * from './types';

/** ออกจาก Cloudflare Access แล้วกลับมาที่หน้าของร้าน */
const leaveTo = (path: string) => window.location.assign(`/cdn-cgi/access/logout?returnTo=${encodeURIComponent(window.location.origin + path)}`);
const POLL_MS = 3000;
const TIMEOUT_MS = 15000;

export async function request(path: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  let body: unknown;
  try {
    // ไม่ตามการเปลี่ยนเส้นทาง เพื่อแยกล็อกอินหมดอายุออกจากเน็ตหลุด
    res = await fetch(path, { ...init, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.type !== 'opaqueredirect' && res.headers.get('content-type')?.includes('application/json')) body = await res.json();
  } catch (e) {
    throw new OfflineError(String(e));
  }
  if (res.type === 'opaqueredirect') throw new AuthError('AUTH', 'access');
  if (res.status === 401) throw new AuthError('AUTH', 'code');
  if (body === undefined) throw new OfflineError(`HTTP ${res.status}`);
  if (res.ok) return body;
  const code = (body as { code?: unknown }).code;
  if ((res.status === 400 || res.status === 409) && typeof code === 'string') throw new RejectedError(code);
  throw new OfflineError(`HTTP ${res.status}`);
}

export function createBackend(): Backend {
  const post = (path: string, args: Record<string, unknown>) => request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) });
  const call = <T>(fn: string, args: Record<string, unknown> = {}) => post(`/api/rpc/${fn}`, args) as Promise<T>;

  return {
    call,
    async uploadImage(id, file) {
      await request(`/api/images/${id}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: file });
    },
    onQueueChange(cb, onConnection) {
      let last: QueueVersion | null = null;
      let connection: Connection | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let stopped = false;
      let busy = false;
      const report = (next: Connection) => {
        if (next !== connection) onConnection?.((connection = next));
      };
      const tick = async () => {
        if (stopped || busy || document.hidden) return;
        busy = true;
        clearTimeout(timer);
        try {
          const now = await call<QueueVersion>('get_queue_version');
          if (stopped) return;
          report('online');
          const change = { queue: last?.version !== now.version, catalog: last?.catalogVersion !== now.catalogVersion };
          if (change.queue || change.catalog) await cb(change);
          last = now; // จำหลังโหลดสำเร็จเท่านั้น ถ้าพลาดจะลองใหม่รอบหน้า
        } catch (e) {
          if (!stopped) report(e instanceof AuthError ? 'login' : 'offline');
        } finally {
          busy = false;
          if (!stopped && !document.hidden) timer = setTimeout(tick, POLL_MS);
        }
      };
      const wake = () => {
        clearTimeout(timer);
        void tick();
      };
      document.addEventListener('visibilitychange', wake);
      window.addEventListener('online', wake);
      window.addEventListener('offline', wake);
      wake();
      return () => {
        stopped = true;
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', wake);
        window.removeEventListener('online', wake);
        window.removeEventListener('offline', wake);
      };
    },
    signIn: () => window.location.assign('/auth/start'),
    switchAccount: () => leaveTo('/auth/start'),
    async enter(code) {
      await post('/auth/code', { code });
    },
    async signOut() {
      // ติดหน้าล็อกอินของ Cloudflare หรือถามไม่ได้ ก็ยังต้องออกจากที่นั่น
      const { access } = (await post('/auth/leave', {}).catch(() => ({ access: true }))) as { access: boolean };
      if (access) leaveTo('/');
      else window.location.assign('/');
    },
  };
}

let shared: Backend | undefined;
export const getBackend = () => (shared ??= createBackend());
