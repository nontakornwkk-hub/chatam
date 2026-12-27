import { type FormEvent, useEffect, useState } from 'react';
import { AuthError, getBackend, RejectedError } from '../../backend';
import { type DebtPayment, type Member, memberName } from '../../domain/member';
import { bahtExact, formatBaht, parseBaht } from '../../domain/money';
import { type PayMethod, paidParts } from '../../domain/order';
import { isPromptPayId } from '../../domain/promptpay';
import { useCatalog } from '../../local/catalog';
import { Dialog } from '../../ui/Dialog';
import { PayPanel } from '../sell/PayPanel';

const when = (at: string) => new Date(at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });

/** ยอดค้าง ปุ่มรับชำระ และเงินที่จ่ายมาแล้ว ไม่แสดงเลยถ้าไม่เคยติดหนี้ */
export function DebtCard({ member: m, onChange }: { member: Member; onChange: () => void }) {
  const [paid, setPaid] = useState<DebtPayment[]>([]);
  const [paying, setPaying] = useState(false);
  const [undoing, setUndoing] = useState<DebtPayment | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stale = false;
    getBackend().call<DebtPayment[]>('debt_payments', { memberId: m.id }).then((p) => { if (!stale) setPaid(p); }, () => {});
    return () => { stale = true; };
  }, [m.id, m.debt]);
  const undo = async (p: DebtPayment) => {
    setFailed(false);
    try {
      await getBackend().call('cancel_debt_payment', { id: p.id });
      setUndoing(null);
      onChange();
    } catch {
      setFailed(true);
    }
  };
  if (m.debt === 0 && paid.length === 0) return null;
  return (
    <section aria-label="ติดหนี้" className="card space-y-3 p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 leading-tight"><span className="block text-stone-600">{m.debt < 0 ? 'จ่ายเกินไว้ หักจากหนี้ครั้งหน้า' : 'ยอดค้าง'}</span><b className="text-3xl tabular-nums">{bahtExact(Math.abs(m.debt))}</b></p>
        {m.debt > 0 && <button className="btn-main min-h-14 shrink-0" onClick={() => setPaying(true)}>รับชำระหนี้</button>}
      </div>
      {paid.length > 0 && (
        <ul aria-label="เงินที่จ่ายหนี้แล้ว" className="divide-y divide-stone-200">
          {paid.map((p) => (
            <li key={p.id} className="flex min-h-12 items-center gap-3 py-1">
              <span className="min-w-0 flex-1 leading-snug">{when(p.at)}<span className="block text-sm text-stone-600">{[p.cash > 0 && `เงินสด ${formatBaht(p.cash)}`, p.promptpay > 0 && `พร้อมเพย์ ${formatBaht(p.promptpay)}`].filter(Boolean).join(' · ')}</span></span>
              <span className="font-semibold tabular-nums">{formatBaht(p.cash + p.promptpay)}</span>
              {p.today && <button className="btn-soft px-3" aria-label={`ยกเลิกรับชำระ ${formatBaht(p.cash + p.promptpay)} บาท`} onClick={() => setUndoing(p)}>ยกเลิก</button>}
            </li>
          ))}
        </ul>
      )}
      {paying && <RepayDialog member={m} onClose={() => setPaying(false)} onPaid={() => { setPaying(false); onChange(); }} />}
      {undoing && (
        <Dialog title="ยกเลิกรับชำระหนี้?" onClose={() => setUndoing(null)}>
          <p className="mb-4">ยอดค้างของ {memberName(m)} จะเพิ่มกลับ {formatBaht(undoing.cash + undoing.promptpay)} บาท ถ้ารับเงินมาแล้วต้องคืนลูกค้าเอง</p>
          {failed && <p role="alert" className="mb-4 rounded-2xl bg-red-100 p-3 font-semibold text-red-900">ยกเลิกไม่สำเร็จ เช็กเน็ตแล้วลองอีกครั้ง</p>}
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1" onClick={() => setUndoing(null)}>ไม่ยกเลิก</button>
            <button className="btn-danger min-h-14 flex-1" onClick={() => void undo(undoing)}>ยกเลิกรายการ</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function RepayDialog({ member: m, onClose, onPaid }: { member: Member; onClose: () => void; onPaid: () => void }) {
  const promptpayId = useCatalog()?.settings.promptpayId ?? '';
  const [id] = useState(() => crypto.randomUUID()); // กดซ้ำจึงไม่นับซ้ำ
  const [amount, setAmount] = useState(m.debt);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typed = parseBaht(text ?? '');
  const valid = typed !== null && typed > 0 && typed <= m.debt;
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (valid) { setAmount(typed); setText(null); }
  };
  const pay = async (payMethod: PayMethod, received: number | null) => {
    setBusy(true);
    setError(null);
    const { cash, promptpay } = paidParts({ payMethod, received, total: amount });
    try {
      await getBackend().call('pay_debt', { id, memberId: m.id, cash, promptpay });
      onPaid();
    } catch (e) {
      setError(e instanceof AuthError ? 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่แล้วลองอีกครั้ง' : e instanceof RejectedError ? 'ยอดค้างเพิ่งเปลี่ยน ปิดหน้านี้แล้วดูยอดใหม่' : 'ยังบันทึกไม่ได้ เช็กเน็ตแล้วกดอีกครั้ง เงินจะไม่ถูกนับซ้ำ');
      setBusy(false);
    }
  };
  return (
    <Dialog title={`รับชำระหนี้ ${memberName(m)}`} onClose={busy ? () => {} : onClose} wide tall>
      {error && <p role="alert" className="mb-3 rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
      {text !== null ? (
        <form onSubmit={save} className="space-y-4">
          <label className="block"><span className="mb-1 block font-semibold">ลูกค้าจ่ายครั้งนี้กี่บาท</span>
            <input className="field text-xl" inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <p className="text-stone-600">ค้างอยู่ {formatBaht(m.debt)} บาท{valid && ` จ่ายแล้วเหลือ ${formatBaht(m.debt - typed)} บาท`}</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn-soft min-h-14" onClick={() => { setAmount(m.debt); setText(null); }}>จ่ายทั้งหมด</button>
            <button className="btn-main min-h-14" disabled={!valid}>ต่อไป</button>
          </div>
        </form>
      ) : (
        <>
          <p className="mb-2 flex items-center justify-between gap-3"><span>{amount === m.debt ? 'จ่ายหนี้ทั้งหมด' : `จ่ายบางส่วน จากที่ค้าง ${formatBaht(m.debt)} บาท`}</span><button className="btn-soft shrink-0" disabled={busy} onClick={() => setText('')}>{amount === m.debt ? 'จ่ายบางส่วน' : 'แก้ยอด'}</button></p>
          <PayPanel key={amount} total={amount} promptpayId={promptpayId} busy={busy} blocks={{ cash: null, promptpay: isPromptPayId(promptpayId) ? null : 'ยังไม่ได้ใส่หมายเลขพร้อมเพย์ในหน้าตั้งค่า' }} onPay={(method, received) => void pay(method, received)} />
        </>
      )}
    </Dialog>
  );
}
