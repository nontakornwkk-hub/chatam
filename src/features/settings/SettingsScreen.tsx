import { type FormEvent, type ReactNode, useState } from 'react';
import { getBackend } from '../../backend';
import type { Catalog } from '../../domain/api';
import { isPromptPayId } from '../../domain/promptpay';
import { useCatalog, useDeviceId } from '../../local/catalog';
import { signOutLocally } from '../../local/sign-out';
import { useSyncState } from '../../local/sync';
import { Dialog } from '../../ui/Dialog';
import { saveAndRefresh } from '../menu/save';
import { useOfflineReady } from '../shell/use-offline-ready';
import { PointsForm } from './PointsForm';

export function SettingsScreen() {
  const catalog = useCatalog();
  const deviceId = useDeviceId();
  if (!catalog || !deviceId) return null;
  return <Sections catalog={catalog} deviceId={deviceId} />;
}

/** ทุกหมวดอยู่ในหน้าตลอด แค่ซ่อนไว้ สลับหมวดแล้วสิ่งที่พิมพ์ค้างจึงไม่หาย */
function Sections({ catalog, deviceId }: { catalog: Catalog; deviceId: string }) {
  const { points } = catalog.settings;
  const sections: [string, ReactNode][] = [
    ['ร้านและคิว', <ShopForm catalog={catalog} />],
    ...(points ? [['สมาชิกและแต้ม', <PointsForm rules={points} />] as [string, ReactNode]] : []),
    ['เครื่องนี้', <><DeviceForm catalog={catalog} deviceId={deviceId} /><SignOut /></>],
  ];
  const [picked, setPicked] = useState('ร้านและคิว');
  return (
    <div className="flex h-full flex-col gap-3 lg:flex-row lg:items-start">
      <div role="group" aria-label="หมวดการตั้งค่า" className="flex shrink-0 gap-2 overflow-x-auto lg:w-60 lg:flex-col lg:rounded-[1.75rem] lg:bg-panel lg:p-2">
        {sections.map(([name]) => <button key={name} className="chip lg:min-h-14 lg:justify-start" aria-pressed={picked === name} onClick={() => setPicked(name)}>{name}</button>)}
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto lg:h-full">
        {sections.map(([name, content]) => <div key={name} hidden={picked !== name} className="max-w-3xl space-y-3">{content}</div>)}
      </div>
    </div>
  );
}

function ShopForm({ catalog }: { catalog: Catalog }) {
  const s = catalog.settings;
  const [form, setForm] = useState({ shopName: s.shopName, promptpayId: s.promptpayId, dayCutoff: s.dayCutoff, warnMin: String(s.warnMin), lateMin: String(s.lateMin) });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (key: keyof typeof form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className="mb-1 block font-semibold">{label}</span>
      <input className="field" value={form[key]} onChange={(e) => { setForm({ ...form, [key]: e.target.value }); setMessage(null); }} {...props} />
    </label>
  );
  const problem = () => {
    if (!form.shopName.trim()) return 'ใส่ชื่อร้าน';
    if (form.promptpayId.trim() && !isPromptPayId(form.promptpayId)) return 'หมายเลขพร้อมเพย์ไม่ถูกต้อง ใช้เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก';
    const [warn, late] = [Number(form.warnMin), Number(form.lateMin)];
    if (!Number.isInteger(warn) || !Number.isInteger(late) || warn < 1 || late > 240 || warn >= late) return 'เวลาเตือนต้องเป็นจำนวนนาที และสีเหลืองต้องมาก่อนสีแดง';
    return null;
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const wrong = problem();
    if (wrong) return setMessage({ ok: false, text: wrong });
    setBusy(true);
    const failed = await saveAndRefresh(() => getBackend().call('save_settings', {
      shopName: form.shopName.trim(), promptpayId: form.promptpayId.trim(), dayCutoff: form.dayCutoff, warnMin: Number(form.warnMin), lateMin: Number(form.lateMin) }));
    setBusy(false);
    setMessage(failed ? { ok: false, text: failed } : { ok: true, text: 'บันทึกแล้ว' });
  };
  return (
    <form onSubmit={save} className="card space-y-4 p-5" noValidate>
      <h2 className="text-xl font-semibold">ร้านและคิว</h2>
      {field('shopName', 'ชื่อร้าน', { maxLength: 80 })}
      {field('promptpayId', 'หมายเลขพร้อมเพย์', { inputMode: 'tel', autoComplete: 'off' })}
      {field('dayCutoff', 'เริ่มนับวันใหม่เวลา', { type: 'time', required: true })}
      <div className="grid grid-cols-2 gap-3">
        {field('warnMin', 'คิวเป็นสีเหลืองที่ (นาที)', { inputMode: 'numeric' })}
        {field('lateMin', 'คิวเป็นสีแดงที่ (นาที)', { inputMode: 'numeric' })}
      </div>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-2xl p-3 font-semibold ${message.ok ? 'bg-mint' : 'bg-red-100 text-red-900'}`}>{message.text}</p>}
      <button className="btn-main min-h-14 w-full text-lg" disabled={busy}>บันทึกการตั้งค่า</button>
    </form>
  );
}

function DeviceForm({ catalog, deviceId }: { catalog: Catalog; deviceId: string }) {
  const me = catalog.devices.find((d) => d.id === deviceId);
  const [name, setName] = useState(me?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: string, args: Record<string, unknown>) => setError(await saveAndRefresh(() => getBackend().call(fn, args)));
  return (
    <section className="card space-y-4 p-5">
      <h2 className="text-xl font-semibold">เครื่องนี้</h2>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run('register_device', { id: deviceId, name: name.trim() }); }}>
        <label className="flex-1"><span className="mb-1 block font-semibold">ชื่อเครื่อง</span><input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <button className="btn-soft" disabled={!name.trim() || name.trim() === me?.name}>เปลี่ยนชื่อ</button>
      </form>
      {me?.isMain ? (
        <OfflineState />
      ) : (
        <>
          <p>เครื่องหลักตอนนี้คือ {catalog.devices.find((d) => d.isMain)?.name ?? 'ยังไม่มี'} เฉพาะเครื่องหลักที่ขายได้ตอนไม่มีเน็ต ก่อนเปลี่ยน ให้เครื่องหลักเดิมต่อเน็ตและส่งบิลให้ครบ</p>
          <button className="btn-soft w-full" onClick={() => void run('set_main_device', { id: deviceId })}>ตั้งเครื่องนี้เป็นเครื่องหลัก</button>
        </>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
    </section>
  );
}

/** บอกตามจริงว่าเครื่องนี้เก็บแอปไว้แล้วหรือยัง */
function OfflineState() {
  const ready = useOfflineReady();
  return (
    <p role="status" className={`rounded-2xl p-4 ${ready === 'ready' ? 'bg-mint' : ready === 'missing' ? 'bg-amber-100 text-amber-950' : 'bg-white'}`}>
      <strong>เครื่องนี้เป็นเครื่องหลัก</strong><br />
      {ready === 'ready' ? 'พร้อมขายเงินสดตอนไม่มีเน็ตแล้ว'
        : ready === 'missing' ? 'ยังขายตอนไม่มีเน็ตไม่ได้ ต่อเน็ตแล้วเปิดแอปใหม่ ถ้ายังไม่ได้ให้เปิดด้วย Chrome หรือ Safari' : 'กำลังเช็กว่าพร้อมขายตอนไม่มีเน็ตไหม…'}
    </p>
  );
}

function SignOut() {
  const { online, pending, failed } = useSyncState();
  const [asking, setAsking] = useState(false);
  const unsent = pending + failed;
  const leave = async () => {
    await signOutLocally();
    getBackend().signOut();
  };
  return (
    <section className="card p-5">
      <button className="btn-soft w-full text-red-700" disabled={!online} onClick={() => setAsking(true)}>ออกจากระบบ</button>
      {!online && <p className="mt-2 text-center text-stone-600">ต้องต่ออินเทอร์เน็ตก่อนออกจากระบบ</p>}
      {asking && (
        <Dialog title="ออกจากระบบเครื่องนี้" onClose={() => setAsking(false)}>
          <p className="mb-4">เครื่องนี้จะขายไม่ได้จนกว่าจะเข้าสู่ระบบอีกครั้ง</p>
          {unsent > 0 && <p role="alert" className="mb-4 rounded-2xl bg-amber-100 p-3 font-semibold">มี {unsent} รายการที่ยังไม่ส่ง รายการจะอยู่ในเครื่องนี้ และส่งต่อเมื่อเข้าสู่ระบบที่เครื่องนี้อีกครั้ง ระหว่างนั้นยอดขายจะไม่ครบ</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-soft" onClick={() => setAsking(false)}>ยกเลิก</button>
            <button className="btn-danger" disabled={!online} onClick={() => void leave()}>ยืนยันออก</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
