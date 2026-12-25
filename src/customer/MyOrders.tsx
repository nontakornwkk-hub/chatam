import { toDataURL } from 'qrcode';
import { useEffect, useState } from 'react';
import { formatBaht } from '../domain/money';
import type { CustomerOrder, CustomerState } from '../domain/table-order';
import { Icon } from '../ui/Icon';
import { Steps } from '../ui/Steps';
import { problemOf, shopCall } from './api';
import { LineButton } from './LineButton';

const STEPS = ['จ่ายเงิน', 'เช็กเงิน', 'กำลังทำ', 'เสร็จ'];
const STATES: Record<CustomerState, { title: string; text: string; tone: string; /** ไม่มีคือจบโดยไม่ได้ของ */ step?: number }> = {
  pay: { title: 'รอจ่ายเงิน', text: '', tone: 'bg-brand-tint', step: 0 },
  checking: { title: 'ร้านกำลังเช็กเงิน', text: 'เมื่อร้านยืนยันแล้ว เลขคิวจะขึ้นที่นี่', tone: 'bg-butter', step: 1 },
  making: { title: 'กำลังทำ', text: 'ร้านได้รับเงินและออเดอร์แล้ว', tone: 'bg-sky', step: 2 },
  done: { title: 'เสร็จแล้ว', text: '', tone: 'bg-mint', step: 3 },
  declined: { title: 'ร้านไม่รับออเดอร์นี้', text: 'ถ้าโอนเงินไปแล้ว แจ้งที่เคาน์เตอร์ได้เลย', tone: 'bg-red-100' },
  cancelled: { title: 'ร้านยกเลิกออเดอร์นี้', text: 'สอบถามที่เคาน์เตอร์ได้เลย', tone: 'bg-red-100' },
  withdrawn: { title: 'ยกเลิกแล้ว', text: '', tone: 'bg-panel' },
  expired: { title: 'หมดเวลาจ่ายแล้ว', text: 'สั่งใหม่ได้เลย ถ้าโอนไปแล้วให้แจ้งร้าน', tone: 'bg-panel' },
};

export function MyOrders({ orders, onChange, onMenu }: { orders: CustomerOrder[]; onChange: () => Promise<void>; onMenu: () => void }) {
  return (
    <>
      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        <h2 className="px-2 text-xl font-semibold">ออเดอร์ของคุณ</h2>
        {orders.length === 0 && <p role="status" className="p-8 text-center text-stone-600">กำลังโหลดออเดอร์…</p>}
        {orders.map((o) => <Card key={o.id} order={o} onChange={onChange} />)}
      </main>
      <div className="p-3 pt-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]"><button className="btn-dark min-h-14 w-full text-lg" onClick={onMenu}>สั่งเพิ่ม</button></div>
    </>
  );
}

function Card({ order: o, onChange }: { order: CustomerOrder; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = STATES[o.state];
  const act = async (fn: 'claim' | 'withdraw') => {
    setBusy(true);
    setError(null);
    try { await shopCall(fn, { id: o.id }); } catch (e) { setError(problemOf(e)); }
    await onChange().catch(() => {});
    setBusy(false);
  };
  return (
    <article aria-label={`ออเดอร์ ${formatBaht(o.total)} บาท`} className={`space-y-4 rounded-[1.75rem] p-4 ${s.tone}`}>
      <div role="status" className="flex items-start justify-between gap-3">
        <div><h3 className="text-xl font-bold">{s.title}</h3>{o.reason && <p className="font-semibold">{o.reason}</p>}{s.text && <p>{s.text}</p>}</div>
        {o.queueNo && <p className="shrink-0 rounded-2xl bg-ink px-4 py-2 text-center text-white"><span className="block text-sm">คิว</span><span className="text-2xl font-bold">{o.queueNo}</span></p>}
      </div>
      {s.step !== undefined && <Steps names={STEPS} at={s.step} />}
      {o.state === 'pay' && (o.payMethod === 'cash'
        ? <p className="rounded-2xl bg-white p-4 text-center text-lg">จ่ายเงินสด <b className="text-2xl">{formatBaht(o.total)} บาท</b><br />ที่เคาน์เตอร์ บอกว่าโต๊ะ {o.table}</p>
        : <Transfer order={o} busy={busy} onPaid={() => void act('claim')} />)}
      {o.line && <LineButton line={o.line} code={o.id} when="ทำเสร็จ" />}
      <ul className="space-y-1 rounded-2xl bg-white p-3">
        {o.lines.map((l) => (
          <li key={l.id} className="flex gap-2"><b className="min-w-6">{l.qty}</b><span className="min-w-0">{l.name}{l.options.length > 0 && <span className="block text-sm text-stone-700">{l.options.map((x) => x.name).join(', ')}</span>}{l.note && <span className="block text-sm text-amber-900">“{l.note}”</span>}</span></li>
        ))}
        {o.note && <li className="text-sm text-amber-900">“{o.note}”</li>}
        <li className="flex justify-between border-t border-stone-200 pt-2 font-bold"><span>รวม</span><span>{formatBaht(o.total)} บาท</span></li>
      </ul>
      {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
      {o.state === 'pay' && <button className={`${leaving ? 'btn-danger' : 'btn-soft text-red-700'} w-full`} disabled={busy} onClick={() => (leaving ? void act('withdraw') : setLeaving(true))}>{leaving ? 'ยืนยันยกเลิก' : 'ยกเลิกออเดอร์นี้'}</button>}
    </article>
  );
}

/** ลูกค้าใช้เครื่องเดียวกันทั้งดู QR และโอน จึงต้องบันทึกรูปไปเปิดในแอปธนาคาร */
function Transfer({ order: o, busy, onPaid }: { order: CustomerOrder; busy: boolean; onPaid: () => void }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => { if (o.payload) void toDataURL(o.payload, { width: 720, margin: 3 }).then(setSrc); }, [o.payload]);
  if (!o.payload) return <p className="rounded-2xl bg-white p-4 text-center">ตอนนี้โอนไม่ได้ จ่ายที่เคาน์เตอร์ได้เลย</p>;
  return (
    <div className="space-y-3 rounded-2xl bg-white p-4 text-center">
      <p className="text-lg">โอนพร้อมเพย์ <b className="text-2xl">{formatBaht(o.total)} บาท</b></p>
      {src && <img src={src} alt={`QR พร้อมเพย์ ${formatBaht(o.total)} บาท`} className="mx-auto w-full max-w-60" />}
      <p className="text-stone-700">บันทึกรูปนี้ แล้วเปิดแอปธนาคาร เลือกสแกนจากรูป<br />ถ้าปุ่มบันทึกไม่ทำงาน ให้กดค้างที่รูป</p>
      {src && <a className="btn-soft min-h-14 w-full" href={src} download={`promptpay-${o.total / 100}.png`}><Icon name="download" />บันทึกรูป QR</a>}
      <button className="btn-main min-h-14 w-full text-lg" disabled={busy} onClick={onPaid}>โอนแล้ว แจ้งร้าน</button>
    </div>
  );
}
