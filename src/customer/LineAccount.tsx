import { type FormEvent, useCallback, useEffect, useState } from 'react';
import type { LineCustomer, LoginResult } from '../domain/line';
import { formatPhone, parsePhone } from '../domain/member';
import { Avatar } from '../features/members/parts';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { problemOf, shopCall } from './api';

const FAILED: Partial<Record<LoginResult, string>> = {
  cancelled: 'ยังไม่ได้เข้าสู่ระบบ สั่งต่อได้เลย หรือกดอีกครั้งเมื่อพร้อม',
  again: 'LINE เปิดกลับมาคนละเบราว์เซอร์ กดเข้าสู่ระบบอีกครั้งจากหน้านี้',
  failed: 'เข้าสู่ระบบด้วย LINE ไม่สำเร็จ ลองอีกครั้ง หรือสั่งต่อโดยไม่ล็อกอินได้',
};
/** ผลจากการล็อกอินติดมากับลิงก์ อ่านครั้งเดียวแล้วเอาออก */
function takeResult(): LoginResult | null {
  const result = new URLSearchParams(window.location.search).get('line') as LoginResult | null;
  if (result) window.history.replaceState(null, '', window.location.pathname);
  return result;
}

/** ล็อกอินหรือไม่ก็สั่งได้ แถวนี้จึงไม่ขวางเมนู */
export function LineAccount({ code }: { code: string }) {
  const [me, setMe] = useState<LineCustomer | null | undefined>();
  const [result] = useState(takeResult);
  const [open, setOpen] = useState(result === 'ok');
  const load = useCallback(() => shopCall<{ me: LineCustomer | null }>('me', {}).then((r) => setMe(r.me), () => {}), []);
  // แต้มเข้าตอนร้านรับเงิน กลับมาที่หน้านี้แล้วต้องเห็นยอดใหม่
  useEffect(() => {
    const look = () => { if (!document.hidden) void load(); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [load]);

  if (me === undefined) return null;
  const row = 'mx-3 mt-3 flex min-h-16 w-[calc(100%-1.5rem)] items-center gap-3 rounded-[1.4rem] border border-stone-200 bg-white px-3 py-2 text-left active:bg-stone-100';
  if (!me) {
    return (
      <>
        {result && FAILED[result] && <p role="alert" className="mx-3 mt-3 rounded-2xl bg-amber-100 px-4 py-3 font-semibold text-amber-950">{FAILED[result]}</p>}
        <a className={row} href={`/api/shop/login/line?table=${encodeURIComponent(code)}`}>
          <LineMark />
          <span className="min-w-0 flex-1"><span className="block font-semibold">เข้าสู่ระบบด้วย LINE</span><span className="block text-sm text-stone-600">สะสมแต้มและรับแจ้งเตือน ไม่บังคับ</span></span>
          <Icon name="down" className="size-5 -rotate-90" />
        </a>
      </>
    );
  }
  const note = me.state === 'new' ? 'ใส่เบอร์โทรเพื่อเริ่มสะสมแต้ม' : me.state === 'waiting' ? 'รอร้านยืนยันเบอร์' : formatPhone(me.phone!);
  return (
    <>
      <button className={row} aria-label={`บัญชี LINE ${me.name}`} onClick={() => { setOpen(true); void load(); }}>
        <Avatar name={me.name} picture={me.picture} className="size-12 bg-brand-tint text-xl" />
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{me.name}</span><span className="block text-sm text-stone-600 tabular-nums">{note}</span></span>
        {me.points !== null ? <span className="shrink-0 text-right leading-tight"><b className="block text-xl tabular-nums">{me.points}</b><span className="text-sm text-stone-600">แต้ม</span></span> : <Icon name="down" className="size-5 -rotate-90" />}
      </button>
      {open && <Account me={me} reload={load} onClose={() => setOpen(false)} />}
    </>
  );
}

/** สัญลักษณ์กล่องข้อความสีเขียวของ LINE */
export const LineMark = ({ className = 'size-12' }: { className?: string }) => (
  <span aria-hidden className={`grid shrink-0 place-items-center rounded-2xl bg-[#06c755] text-white ${className}`}>
    <svg viewBox="0 0 24 24" className="size-3/5" fill="currentColor"><path d="M12 3C6.5 3 2 6.6 2 11c0 4 3.6 7.3 8.4 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.2 1c0 .3-.2 1.1 1 .6s6.3-3.7 8.6-6.4C22 14 22 12.5 22 11c0-4.4-4.5-8-10-8z" /></svg>
  </span>
);

function Account({ me, reload, onClose }: { me: LineCustomer; reload: () => Promise<void>; onClose: () => void }) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const digits = parsePhone(phone);
  const run = async (fn: 'join' | 'leave', args: object) => {
    setBusy(true);
    setError(null);
    try { await shopCall(fn, args); await reload(); setPhone(''); } catch (e) { setError(problemOf(e)); }
    setBusy(false);
  };
  const join = (e: FormEvent) => { e.preventDefault(); if (digits && !busy) void run('join', { phone: digits }); };
  return (
    <Dialog title="บัญชีของคุณ" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-2 rounded-[1.75rem] bg-brand-soft p-5 text-center">
          <Avatar name={me.name} picture={me.picture} className="size-24 bg-brand-tint text-4xl" />
          <p className="max-w-full truncate text-xl font-bold">{me.name}</p>
          <p className="flex items-center gap-1.5 text-sm"><Icon name="check" className="size-4" />เชื่อมกับ LINE นี้แล้ว</p>
        </div>
        {me.state === 'member' && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-panel p-4">
            <span><span className="block font-semibold">{me.points === null ? 'เป็นสมาชิกแล้ว' : 'แต้มของคุณ'}</span><span className="text-sm text-stone-600 tabular-nums">{formatPhone(me.phone!)}</span></span>
            {me.points !== null && <b className="text-3xl tabular-nums">{me.points}</b>}
          </div>
        )}
        {me.state === 'member' && me.points !== null && <p className="text-sm text-stone-700">แต้มเข้าเมื่อร้านได้รับเงิน บอกเบอร์ที่เคาน์เตอร์เพื่อแลกแต้ม</p>}
        {me.state === 'waiting' && <p role="status" className="rounded-2xl bg-butter p-4"><b className="block">รอร้านยืนยัน {formatPhone(me.phone!)}</b>เบอร์นี้เป็นสมาชิกอยู่แล้ว บอกร้านให้กดยืนยัน แล้วแต้มเดิมจะขึ้นที่นี่</p>}
        {me.state !== 'member' && (
          <form onSubmit={join} className="space-y-3">
            <label className="block"><span className="mb-1 block font-semibold">{me.state === 'waiting' ? 'ใส่ผิด เปลี่ยนเบอร์' : 'เบอร์โทรของคุณ'}</span>
              <input className="field min-h-14 text-lg" type="tel" autoComplete="tel" maxLength={20} placeholder="081-234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
            <button className={`${me.state === 'waiting' ? 'btn-soft' : 'btn-main'} min-h-14 w-full text-lg`} disabled={!digits || busy}>{busy ? 'กำลังบันทึก…' : me.state === 'waiting' ? 'ใช้เบอร์นี้แทน' : 'เริ่มสะสมแต้ม'}</button>
            <p className="text-sm text-stone-600">ร้านเก็บชื่อ รูป LINE และเบอร์ไว้สะสมแต้ม แจ้งเตือน และดูประวัติซื้อเท่านั้น ขอลบได้ทุกเมื่อ</p>
          </form>
        )}
        {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
        <button className="btn-soft w-full" disabled={busy} onClick={() => void run('leave', {})}>ออกจากระบบ</button>
      </div>
    </Dialog>
  );
}
