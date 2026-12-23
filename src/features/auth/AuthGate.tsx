import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { AuthError, getBackend } from '../../backend';
import { refreshCatalog } from '../../local/catalog';
import { db } from '../../local/db';

type State = 'loading' | 'ready' | 'login' | 'unreachable';

/** เครื่องที่เคยล็อกอินแล้วเปิดใช้ได้แม้ไม่มีเน็ตหรือล็อกอินหมดอายุ */
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('loading');

  const check = useCallback(async () => {
    const known = await db.getMeta('signedIn');
    if (known) setState('ready');
    try {
      await refreshCatalog(getBackend());
      setState('ready');
      void navigator.storage?.persist?.();
    } catch (e) {
      if (!known) setState(e instanceof AuthError ? 'login' : 'unreachable');
    }
  }, []);
  useEffect(() => void check(), [check]);

  if (state === 'ready') return children;
  return (
    <main className="grid h-full place-items-center p-6 text-center">
      <div className="max-w-sm space-y-4">
        <h1 className="text-4xl font-bold text-leaf-900">ChaTam</h1>
        {state === 'loading' && <p role="status">กำลังเปิดร้าน…</p>}
        {state === 'login' && (
          <>
            <p>ใส่อีเมลเจ้าของร้าน แล้วรับรหัสเข้าใช้ทางอีเมล</p>
            <button className="btn-main w-full" onClick={() => getBackend().signIn()}>เข้าสู่ระบบ</button>
          </>
        )}
        {state === 'unreachable' && (
          <>
            <p>เครื่องนี้ยังไม่เคยเข้าใช้ ต้องต่ออินเทอร์เน็ตในครั้งแรก</p>
            <button className="btn-main w-full" onClick={() => { setState('loading'); void check(); }}>ลองใหม่</button>
          </>
        )}
      </div>
    </main>
  );
}
