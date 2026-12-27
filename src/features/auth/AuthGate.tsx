import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { AuthError, getBackend } from '../../backend';
import { refreshCatalog } from '../../local/catalog';
import { db } from '../../local/db';
import { CodeForm } from './CodeForm';
import { GoogleMark, SignInPage } from './SignInPage';

type State = 'loading' | 'ready' | 'access' | 'code' | 'unreachable';
const main = 'btn-main min-h-16 w-full text-lg';

/** Cloudflare Access ส่งกลับมาที่ /?denied=1 เมื่อบัญชีที่เลือกไม่ใช่ของเจ้าของร้าน */
const asked = (what: 'denied' | 'login') => new URLSearchParams(window.location.search).has(what);

/** เครื่องที่เคยล็อกอินแล้วเปิดใช้ได้แม้ไม่มีเน็ตหรือล็อกอินหมดอายุ */
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>('loading');
  const [denied, setDenied] = useState(() => asked('denied'));
  /** กดเข้าสู่ระบบอีกครั้งจากในร้าน เซิร์ฟเวอร์ส่งกลับมาที่ /?login=1 */
  const [again, setAgain] = useState(() => asked('login'));

  const check = useCallback(async () => {
    const known = await db.getMeta('signedIn');
    if (known) setState('ready');
    try {
      await refreshCatalog(getBackend());
      setAgain(false);
      setState('ready');
      void navigator.storage?.persist?.();
    } catch (e) {
      if (!known) setState(e instanceof AuthError ? e.by : 'unreachable');
    }
  }, []);
  useEffect(() => {
    if (asked('denied') || asked('login')) window.history.replaceState(null, '', '/'); // โหลดซ้ำแล้วต้องไม่เห็นข้อความเดิม
    void check();
  }, [check]);

  if (denied) {
    return (
      <SignInPage title="บัญชีนี้เข้าร้านไม่ได้" detail="ใช้บัญชี Google ของเจ้าของร้าน">
        <button className={main} onClick={() => getBackend().switchAccount()}><GoogleMark />เลือกบัญชีอื่น</button>
        {state === 'ready' && <button className="btn-soft min-h-14 w-full" onClick={() => setDenied(false)}>กลับไปที่ร้าน</button>}
        <p className="text-center text-stone-600 lg:text-left">ถ้ายังเด้งกลับมาหน้านี้ ให้ออกจากบัญชีนั้นใน Google ก่อน</p>
      </SignInPage>
    );
  }
  if (state === 'code' || (state === 'ready' && again)) {
    return (
      <SignInPage title="เข้าร้าน" detail="ใส่รหัสร้านครั้งเดียว เครื่องนี้จะจำไว้">
        <CodeForm onIn={() => { setAgain(false); setState('loading'); void check(); }} />
        {state === 'ready' && <button className="btn-soft min-h-14 w-full" onClick={() => setAgain(false)}>กลับไปที่ร้าน</button>}
      </SignInPage>
    );
  }
  if (state === 'ready') return children;
  if (state === 'access') {
    return (
      <SignInPage title="เข้าสู่ระบบร้าน" detail="สำหรับเจ้าของร้านเท่านั้น">
        <button className={main} onClick={() => getBackend().signIn()}><GoogleMark />เข้าด้วย Google</button>
        <p className="text-center text-stone-600 lg:text-left">เครื่องนี้จะจำไว้ 1 เดือน</p>
      </SignInPage>
    );
  }
  if (state === 'unreachable') {
    return (
      <SignInPage title="ต่อเน็ตไม่ได้" detail="เครื่องนี้ยังไม่เคยเข้าร้าน ครั้งแรกต้องต่ออินเทอร์เน็ต">
        <button className={main} onClick={() => { setState('loading'); void check(); }}>ลองใหม่</button>
      </SignInPage>
    );
  }
  return (
    <main className="grid h-dvh place-items-center">
      <div className="text-center"><img src="/icon-192.png" alt="" className="mx-auto size-20 rounded-[28%]" /><p role="status" className="mt-4 text-stone-600">กำลังเปิดร้าน…</p></div>
    </main>
  );
}
