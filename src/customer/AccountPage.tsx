import { type FormEvent, lazy, Suspense, useState } from 'react';
import type { LineCustomer } from '../domain/line';
import { formatPhone, needOf, parsePhone, type PointRules, rewardText } from '../domain/member';
import { type Address, MAX_ADDRESSES } from '../domain/shop';
import type { ShopMenu } from '../domain/table-order';
import { LineAvatar } from '../features/members/parts';
import { ToggleRow } from '../features/settings/parts';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { LineMark } from '../ui/LineMark';
import { problemOf, shopCall } from './api';
import { Foot, Page, Pill, Problem } from './ui';
import { loginUrl } from './use-me';

const PinPicker = lazy(() => import('../map/PinPicker').then((m) => ({ default: m.PinPicker })));

type Props = { code: string; menu: ShopMenu; me: LineCustomer | null; reload: () => Promise<void>; onBack: () => void };
export function AccountPage(props: Props) {
  // เริ่มจากข้อมูลล่าสุดเมื่อสถานะสมาชิกเปลี่ยน ชื่อไม่นับ ไม่งั้นคำว่าบันทึกแล้วหายทันทีที่เปลี่ยนชื่อ
  return props.me ? <Account key={`${props.me.phone}${props.me.state}`} {...props} me={props.me} /> : <Page title="บัญชีของฉัน" onBack={props.onBack}><LoginCard code={props.code} rules={props.menu.points} /></Page>;
}

export function LoginCard({ code, rules }: { code: string; rules: PointRules | null }) {
  return (
    <section className="space-y-4 rounded-[2rem] bg-brand-tint p-5 text-center">
      <LineMark className="mx-auto size-16 rounded-[1.35rem]" />
      <div><h2 className="text-xl font-bold">{rules ? 'สะสมแต้มด้วย LINE' : 'เข้าสู่ระบบด้วย LINE'}</h2><p className="text-stone-700">{rules ? `ครบ ${needOf(rules)} แต้ม ${rewardText(rules)}` : 'ไม่ต้องกรอกชื่อและที่อยู่ใหม่ทุกครั้ง'}</p></div>
      <a className="btn min-h-14 w-full bg-line text-lg" href={loginUrl(code)}>เข้าสู่ระบบด้วย LINE</a>
      <p className="text-sm text-stone-700">ไม่เข้าสู่ระบบก็สั่งได้</p>
    </section>
  );
}

/** เบอร์ใหม่ใช้ได้เลย เบอร์ของสมาชิกเดิมต้องรอร้านยืนยัน */
export function PhoneForm({ me, rules, reload }: { me: LineCustomer; rules: PointRules | null; reload: () => Promise<void> }) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const digits = parsePhone(phone);
  const waiting = me.state === 'waiting';
  const join = async (e: FormEvent) => {
    e.preventDefault();
    if (!digits || busy) return;
    setBusy(true);
    setError(null);
    try { await shopCall('join', { phone: digits }); await reload(); } catch (x) { setError(problemOf(x)); }
    setBusy(false);
  };
  return (
    <form onSubmit={(e) => void join(e)} className="space-y-3 rounded-[1.75rem] bg-butter p-4">
      {waiting ? <p role="status"><b className="block text-lg">รอร้านยืนยัน {formatPhone(me.phone!)}</b>เบอร์นี้เป็นสมาชิกอยู่แล้ว บอกร้านให้กดยืนยัน แล้วแต้มเดิมจะขึ้นที่นี่</p>
        : <p><b className="block text-lg">อีกขั้นเดียว</b>{rules ? 'ใส่เบอร์โทรเพื่อเก็บแต้มไว้กับคุณ' : 'ใส่เบอร์โทรเพื่อเป็นสมาชิกของร้าน'}</p>}
      <label className="block"><span className="mb-1 block font-semibold">{waiting ? 'ใส่ผิด เปลี่ยนเบอร์' : 'เบอร์โทรของคุณ'}</span><input className="field min-h-14 text-lg" type="tel" autoComplete="tel" maxLength={20} placeholder="081-234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      <button className={`${waiting ? 'btn-soft' : 'btn-main'} min-h-14 w-full text-lg`} disabled={!digits || busy}>{busy ? 'กำลังบันทึก…' : waiting ? 'ใช้เบอร์นี้แทน' : rules ? 'เริ่มสะสมแต้ม' : 'เป็นสมาชิก'}</button>
      {error && <Problem>{error}</Problem>}
    </form>
  );
}

function Account({ menu, me, reload, onBack }: Props & { me: LineCustomer }) {
  const [name, setName] = useState(me.name);
  const [addresses, setAddresses] = useState(me.addresses);
  const [alerts, setAlerts] = useState(me.alerts);
  const [editing, setEditing] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: 'profile' | 'leave', args: object, done: string) => {
    setBusy(true);
    setMessage(null);
    try { await shopCall(fn, args); await reload(); setMessage({ ok: true, text: done }); } catch (e) { setMessage({ ok: false, text: problemOf(e) }); }
    setBusy(false);
  };
  const dirty = name.trim() !== me.name || alerts !== me.alerts || JSON.stringify(addresses) !== JSON.stringify(me.addresses);
  const member = me.state === 'member';
  const heading = 'px-1 pb-1.5 text-stone-700';
  return (
    <Page title="บัญชีของฉัน" onBack={onBack}>
      <div className="space-y-4 pb-24">
        <div className="flex items-center gap-3 px-1">
          <LineAvatar name={me.name} picture={me.picture} className="size-14 bg-brand-tint text-2xl" />
          <p className="min-w-0 leading-snug"><b className="block truncate text-lg">คุณ{me.name}</b><span className="flex items-center gap-1.5 text-sm text-stone-600"><span aria-hidden className="size-1.5 rounded-full bg-green-700" />{member ? 'สมาชิก · ' : ''}เชื่อม LINE แล้ว</span></p>
        </div>
        {!member && <PhoneForm me={me} rules={menu.points} reload={reload} />}
        <section aria-label="ข้อมูลสมาชิก" className="space-y-3">
          <h2 className="px-1 text-lg font-semibold">ข้อมูลสมาชิก</h2>
          <label className="block"><span className={`block ${heading}`}>ชื่อที่ใช้เรียก</span><input className="min-h-12 w-full rounded-[1.25rem] bg-panel px-4" maxLength={60} value={name} onChange={(e) => { setName(e.target.value); setMessage(null); }} /></label>
          {member && <div><p className={heading}>เบอร์โทร</p><p className="flex min-h-12 items-center justify-between gap-3 rounded-[1.25rem] bg-panel py-1.5 pr-2 pl-4 tabular-nums">{formatPhone(me.phone!)}<Pill className="bg-mint text-green-900">ยืนยันแล้ว</Pill></p><p className="px-1 pt-1.5 text-sm text-stone-600">อยากเปลี่ยนเบอร์ แจ้งที่ร้านได้เลย แต้มเดิมไม่หาย</p></div>}
        </section>
        <section aria-label="ที่อยู่จัดส่ง">
          <h2 className={heading}>ที่อยู่จัดส่ง</h2>
          <ul className="divide-y divide-stone-200 rounded-[1.5rem] bg-panel">
            {addresses.map((a, i) => (
              <li key={a.id} className="flex items-center gap-3 px-3.5 py-3 leading-snug"><p className="min-w-0 flex-1"><b className="block font-semibold">{a.label}{i === 0 && ' · ค่าเริ่มต้น'}</b><span className="block text-sm wrap-break-word text-stone-600">{a.text}</span></p>
                <button type="button" aria-label={`แก้ไข ${a.label}`} className="min-h-11 shrink-0 rounded-[1rem] bg-white px-3 text-sm font-medium active:bg-stone-200" onClick={() => setEditing(a)}>แก้ไข</button></li>
            ))}
            {addresses.length < MAX_ADDRESSES && <li><button type="button" className="min-h-14 w-full font-medium" onClick={() => setEditing({ id: crypto.randomUUID(), label: addresses.length === 0 ? 'บ้าน' : 'ที่ทำงาน', text: '', pin: null, note: '' })}>+ เพิ่มที่อยู่</button></li>}
          </ul>
        </section>
        {alerts !== null && <div className="overflow-hidden rounded-[1.5rem] *:bg-panel"><ToggleRow label="แจ้งสถานะออเดอร์ทาง LINE" detail="ตอนทำเสร็จหรือออกจัดส่ง" checked={alerts} onChange={(v) => { setAlerts(v); setMessage(null); }} /></div>}
        {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-2xl p-3 font-semibold ${message.ok ? 'bg-mint' : 'bg-red-100 text-red-900'}`}>{message.text}</p>}
        <button type="button" className="btn-soft w-full" disabled={busy} onClick={() => void run('leave', {}, '')}>ออกจากระบบ</button>
        <p className="px-1 text-sm text-stone-600">ร้านเก็บชื่อ รูป LINE เบอร์ และที่อยู่ไว้สะสมแต้ม ส่งของ และแจ้งเตือนเท่านั้น ขอลบได้ทุกเมื่อ</p>
      </div>
      <Foot><button type="button" className="btn-dark min-h-14 w-full rounded-[1.5rem] text-lg shadow-xl disabled:bg-stone-500 disabled:opacity-100" disabled={!dirty || !name.trim() || busy} onClick={() => void run('profile', { name: name.trim(), alerts, addresses }, 'บันทึกแล้ว')}>{busy ? 'กำลังบันทึก…' : 'บันทึกข้อมูล'}</button></Foot>
      {editing && (
        <AddressDialog address={editing} known={addresses.some((a) => a.id === editing.id)} first={addresses[0]?.id === editing.id || addresses.length === 0} shop={menu.online?.map.shop ?? null} onClose={() => setEditing(null)}
          onRemove={() => { setAddresses(addresses.filter((a) => a.id !== editing.id)); setEditing(null); setMessage(null); }}
          onSave={(a, first) => { const rest = addresses.filter((x) => x.id !== a.id); setAddresses(first ? [a, ...rest] : addresses.some((x) => x.id === a.id) ? addresses.map((x) => (x.id === a.id ? a : x)) : [...addresses, a]); setEditing(null); setMessage(null); }} />
      )}
    </Page>
  );
}

function AddressDialog({ address, known, first, shop, onSave, onRemove, onClose }: { address: Address; known: boolean; first: boolean; shop: { lat: number; lng: number } | null; onSave: (a: Address, first: boolean) => void; onRemove: () => void; onClose: () => void }) {
  const [a, setA] = useState(address);
  const [main, setMain] = useState(first);
  const [pinning, setPinning] = useState(false);
  const ok = a.label.trim() !== '' && a.text.trim() !== '';
  return (
    <Dialog sheet title={known ? 'แก้ที่อยู่' : 'เพิ่มที่อยู่'} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ ...a, label: a.label.trim(), text: a.text.trim(), note: a.note.trim() }, main); }}>
        <label className="block"><span className="mb-1 block font-semibold">ชื่อที่อยู่</span><input className="field" maxLength={20} value={a.label} onChange={(e) => setA({ ...a, label: e.target.value })} /></label>
        <label className="block"><span className="mb-1 block font-semibold">ที่อยู่</span><textarea className="field min-h-24 resize-none py-3" maxLength={300} placeholder="บ้านเลขที่ ซอย ถนน" value={a.text} onChange={(e) => setA({ ...a, text: e.target.value })} /></label>
        <label className="block"><span className="mb-1 block font-semibold">จุดสังเกต</span><input className="field" maxLength={120} autoComplete="off" placeholder="เช่น รั้วเขียว ตรงข้ามร้านซ่อมรถ" value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} /></label>
        <button type="button" className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left font-semibold ${a.pin ? 'bg-mint' : 'bg-butter'}`} onClick={() => setPinning(true)}><Icon name="navigate" />{a.pin ? 'ปักหมุดแล้ว แตะเพื่อแก้' : 'ปักหมุดบนแผนที่'}</button>
        {!first && <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-5" checked={main} onChange={(e) => setMain(e.target.checked)} />ใช้เป็นค่าเริ่มต้น</label>}
        <div className="flex gap-2">{known && <button type="button" className="btn-soft min-h-14 text-red-700" onClick={onRemove}>ลบ</button>}<button className="btn-main min-h-14 flex-1" disabled={!ok}>ใช้ที่อยู่นี้</button></div>
      </form>
      {pinning && <Suspense><PinPicker title="ปักหมุดที่ส่ง" confirm="ยืนยันจุดนี้" here spot={a.pin} shop={shop} onSave={(pin) => { setA({ ...a, pin }); return Promise.resolve(null); }} onClose={() => setPinning(false)} /></Suspense>}
    </Dialog>
  );
}
