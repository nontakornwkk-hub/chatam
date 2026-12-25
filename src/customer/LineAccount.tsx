import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from 'react';
import type { LineCustomer, LoginResult } from '../domain/line';
import { formatPhone, parsePhone, type PointRules } from '../domain/member';
import { formatBaht } from '../domain/money';
import { LineAvatar, PointsBar } from '../features/members/parts';
import { Dialog } from '../ui/Dialog';
import { Icon, type IconName } from '../ui/Icon';
import { LineMark } from '../ui/LineMark';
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
export function LineAccount({ code, rules }: { code: string; rules: PointRules | null }) {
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
  const row = 'mx-3 mt-3 flex min-h-18 w-[calc(100%-1.5rem)] items-center gap-3 rounded-[1.5rem] py-2.5 text-left transition-colors';
  if (!me) {
    return (
      <>
        {result && FAILED[result] && <p role="alert" className="mx-3 mt-3 rounded-2xl bg-amber-100 px-4 py-3 font-semibold text-amber-950">{FAILED[result]}</p>}
        <a className={`${row} bg-brand-soft px-3 active:bg-brand-tint`} href={`/api/shop/login/line?table=${encodeURIComponent(code)}`}>
          <LineMark className="size-12 rounded-[1.1rem] max-[359px]:hidden" />
          <span className="min-w-0 flex-1 leading-snug"><span className="block font-semibold">{rules ? 'สะสมแต้มด้วย LINE' : 'รับแจ้งเตือนด้วย LINE'}</span><span className="block text-sm text-stone-700">{rules ? `ครบ ${rules.redeemPoints} แต้ม ลด ${formatBaht(rules.redeemValue)} บาท` : 'ไม่ล็อกอินก็สั่งได้'}</span></span>
          <span className="grid min-h-11 shrink-0 place-items-center rounded-2xl bg-line px-4 font-semibold">ล็อกอิน</span>
        </a>
      </>
    );
  }
  const ready = rules && me.points !== null && me.points >= rules.redeemPoints;
  const note = me.state === 'new' ? 'อีกขั้นเดียว ใส่เบอร์เพื่อเริ่มสะสมแต้ม' : me.state === 'waiting' ? 'รอร้านยืนยันเบอร์'
    : ready ? `แลกลด ${formatBaht(rules.redeemValue)} บาทได้แล้ว` : rules && me.points !== null ? `อีก ${rules.redeemPoints - me.points} แต้ม ลด ${formatBaht(rules.redeemValue)} บาท` : formatPhone(me.phone!);
  return (
    <>
      <button className={`${row} px-3 ${me.state === 'member' ? 'bg-panel active:bg-stone-200' : 'bg-butter active:brightness-95'}`} aria-label={`บัญชี LINE ${me.name}`} onClick={() => { setOpen(true); void load(); }}>
        <LineAvatar name={me.name} picture={me.picture} className="size-12 bg-brand-tint text-xl" />
        <span className="min-w-0 flex-1 leading-snug"><span className="block truncate font-semibold">{me.name}</span><span className="block text-sm text-stone-700 tabular-nums">{note}</span></span>
        {me.points !== null ? <span className={`shrink-0 rounded-2xl px-3.5 py-1.5 text-center leading-tight ${ready ? 'bg-brand' : 'bg-white'}`}><b className="block text-xl tabular-nums">{me.points}</b><span className="text-sm">แต้ม</span></span> : <Icon name="down" className="mr-1 size-5 -rotate-90" />}
      </button>
      {open && <Account me={me} rules={rules} reload={load} onClose={() => setOpen(false)} />}
    </>
  );
}

/** บัตรดำใบเดียวบอกว่าใครล็อกอิน มีแต้มเท่าไร และใกล้แลกแค่ไหน */
function Pass({ me, rules }: { me: LineCustomer; rules: PointRules | null }) {
  return (
    <div className="space-y-4 rounded-[1.75rem] bg-rail p-5 text-white">
      <div className="flex items-center gap-4">
        <LineAvatar name={me.name} picture={me.picture} className="size-16 bg-brand text-2xl text-ink" />
        <div className="min-w-0"><p className="truncate text-xl font-bold">{me.name}</p><p className="text-sm text-stone-300 tabular-nums">{me.state === 'member' ? formatPhone(me.phone!) : 'เชื่อมกับ LINE นี้แล้ว'}</p></div>
      </div>
      {me.points !== null && <p className="flex items-baseline gap-2"><b className="text-5xl leading-none tabular-nums">{me.points}</b><span className="text-lg">แต้ม</span></p>}
      {me.points !== null && rules && <PointsBar points={me.points} rules={rules} dark />}
    </div>
  );
}

type AccountProps = { me: LineCustomer; rules: PointRules | null; reload: () => Promise<void>; onClose: () => void };
function Account({ me, rules, reload, onClose }: AccountProps) {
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
        <Pass me={me} rules={rules} />
        {me.state === 'member' && me.points !== null && (
          <ul className="space-y-2">
            {rules && <Fact icon="receipt">ซื้อครบ {formatBaht(rules.earnPer)} บาท ได้ 1 แต้ม</Fact>}
            <Fact icon="tag">แลกที่เคาน์เตอร์ แค่บอกเบอร์นี้</Fact>
          </ul>
        )}
        {me.state === 'waiting' && <p role="status" className="rounded-2xl bg-butter p-4"><b className="block text-lg">รอร้านยืนยัน {formatPhone(me.phone!)}</b>เบอร์นี้เป็นสมาชิกอยู่แล้ว บอกร้านให้กดยืนยัน แล้วแต้มเดิมจะขึ้นที่นี่</p>}
        {me.state === 'new' && <div><p className="text-lg font-bold">อีกขั้นเดียว</p><p className="text-stone-700">{rules ? 'ใส่เบอร์โทรเพื่อเก็บแต้มไว้กับคุณ' : 'ใส่เบอร์โทรเพื่อเป็นสมาชิกของร้าน'}</p></div>}
        {me.state !== 'member' && (
          <form onSubmit={join} className="space-y-3">
            <label className="block"><span className="mb-1 block font-semibold">{me.state === 'waiting' ? 'ใส่ผิด เปลี่ยนเบอร์' : 'เบอร์โทรของคุณ'}</span>
              <input className="field min-h-14 text-lg" type="tel" autoComplete="tel" maxLength={20} placeholder="081-234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
            <button className={`${me.state === 'waiting' ? 'btn-soft' : 'btn-main'} min-h-14 w-full text-lg`} disabled={!digits || busy}>{busy ? 'กำลังบันทึก…' : me.state === 'waiting' ? 'ใช้เบอร์นี้แทน' : rules ? 'เริ่มสะสมแต้ม' : 'เป็นสมาชิก'}</button>
            <p className="text-sm text-stone-600">ร้านเก็บชื่อ รูป LINE และเบอร์ไว้สะสมแต้ม แจ้งเตือน และดูประวัติซื้อเท่านั้น ขอลบได้ทุกเมื่อ</p>
          </form>
        )}
        {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
        <button className="btn-soft w-full" disabled={busy} onClick={() => void run('leave', {})}>ออกจากระบบ</button>
      </div>
    </Dialog>
  );
}

const Fact = ({ icon, children }: { icon: IconName; children: ReactNode }) => (
  <li className="flex items-center gap-3"><span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft"><Icon name={icon} className="size-5" /></span><span className="min-w-0">{children}</span></li>
);
