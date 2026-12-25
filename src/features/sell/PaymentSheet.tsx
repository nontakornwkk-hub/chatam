import { toDataURL } from 'qrcode';
import { type FormEvent, useEffect, useState } from 'react';
import type { Settings } from '../../domain/api';
import { changeDue } from '../../domain/cart';
import { type BillMember, memberName } from '../../domain/member';
import { formatBaht, parseBaht, type Satang } from '../../domain/money';
import type { Order, PayMethod } from '../../domain/order';
import { promptPayPayload } from '../../domain/promptpay';
import { Dialog } from '../../ui/Dialog';
import { Receipt } from './Receipt';
import { type SaleInput, submitSale } from './submit-sale';

type Props = { cart: SaleInput['cart'] & { member: BillMember | null }; price: SaleInput['price']; method: PayMethod; settings: Settings; onSold: () => void; onClose: () => void };

export function PaymentSheet({ cart, price: current, method, settings, onSold, onClose }: Props) {
  const [orderId] = useState(() => crypto.randomUUID()); // รหัสเดิมตลอดหน้านี้ กดซ้ำจึงไม่เกิดบิลใหม่
  const [snapshot] = useState(cart);
  const [price] = useState(current);
  const [sold, setSold] = useState<Order | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const { total } = price;

  const pay = async (received: Satang | null) => {
    setBusy(true);
    setError(false);
    try {
      setSold(await submitSale({ orderId, cart: snapshot, price, payMethod: method, received, onSaved: () => { setSaved(true); onSold(); } }));
    } catch (e) {
      console.error(e);
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  if (sold) {
    const change = sold.received === null ? 0 : sold.received - sold.total;
    return (
      <Dialog title={sold.queueNo ? `คิว ${sold.queueNo}` : 'รับออเดอร์แล้ว'} onClose={onClose}>
        <div className="space-y-4">
          {change > 0 && <p className="rounded-3xl bg-brand-soft p-4 text-center text-3xl font-bold">เงินทอน {formatBaht(change)} บาท</p>}
          {sold.member && <p className="rounded-3xl bg-brand-soft p-4 text-center text-lg font-semibold">{memberName(sold.member)} ได้ {sold.member.earned} แต้ม{snapshot.member?.balance != null && ` รวม ${snapshot.member.balance - sold.member.used + sold.member.earned} แต้ม`}</p>}
          <button className="btn-main min-h-14 w-full text-xl" autoFocus onClick={onClose}>บิลใหม่</button>
          <Receipt order={sold} shopName={settings.shopName} />
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title={`${method === 'cash' ? 'เงินสด' : 'พร้อมเพย์'} ${formatBaht(total)} บาท`} onClose={busy && !saved ? () => {} : onClose}>
      {busy && <p role="status" className="mb-3 rounded-2xl bg-brand-soft p-3 font-semibold">{saved ? 'บันทึกบิลแล้ว กำลังรอเลขคิว ปิดหน้านี้ได้' : 'กำลังบันทึกบิล…'}</p>}
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-100 p-3 font-semibold text-red-900">บันทึกบิลไม่สำเร็จ รายการยังอยู่ กดรับเงินอีกครั้งได้ บิลจะไม่ซ้ำ</p>}
      {method === 'cash' ? <Cash total={total} busy={busy} onPay={pay} /> : <PromptPay id={settings.promptpayId} total={total} busy={busy} onPay={() => pay(null)} />}
    </Dialog>
  );
}

export function Cash({ total, busy, onPay }: { total: Satang; busy: boolean; onPay: (received: Satang) => void }) {
  const [text, setText] = useState('');
  const typed = parseBaht(text);
  const change = typed === null ? null : changeDue(total, typed);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typed !== null && change !== null && !busy) onPay(typed);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn-main min-h-20 rounded-3xl text-2xl" disabled={busy} onClick={() => onPay(total)}>พอดี</button>
        {[10000, 50000, 100000].map((v) => (
          <button key={v} type="button" className="btn-soft min-h-20 rounded-3xl text-2xl" disabled={busy || v < total} onClick={() => onPay(v)}>{formatBaht(v)}</button>
        ))}
      </div>
      <label className="block"><span className="mb-1 block font-semibold">รับเงินมา (บาท)</span>
        <input className="field text-xl" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {typed !== null && <p className="text-lg">{change === null ? `ขาดอีก ${formatBaht(total - typed)} บาท` : `ต้องทอน ${formatBaht(change)} บาท`}</p>}
      <button className="btn-main min-h-14 w-full text-xl" disabled={busy || change === null}>รับเงิน</button>
    </form>
  );
}

export function PromptPay({ id, total, busy, onPay }: { id: string; total: Satang; busy: boolean; onPay: () => void }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => void toDataURL(promptPayPayload(id, total), { width: 640, margin: 2 }).then(setSrc), [id, total]);
  return (
    <div className="space-y-4 text-center">
      {src && <img src={src} alt={`QR พร้อมเพย์ ${formatBaht(total)} บาท`} className="mx-auto w-full max-w-72 rounded-xl" />}
      <p>เช็กเงินเข้าในแอปธนาคารก่อนกดยืนยัน<br />บัญชีพร้อมเพย์ {id}</p>
      <button className="btn-main min-h-14 w-full text-xl" disabled={busy} onClick={onPay}>ได้รับเงินแล้ว</button>
    </div>
  );
}
