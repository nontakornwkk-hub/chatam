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

/** คีย์บอร์ดของ iPad บังครึ่งจอ จอกว้างจึงมีแป้นตัวเลขในหน้าต่างเอง มือถือใช้แป้นตัวเลขของเครื่อง */
const hasPad = () => window.matchMedia?.('(min-width: 48rem)').matches ?? false;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'ลบ'];
const press = (text: string, key: string) => (key === 'ลบ' ? text.slice(0, -1) : (text + key).replace(/^0+/, '').slice(0, 7));

export function Cash({ total, busy, onPay }: { total: Satang; busy: boolean; onPay: (received: Satang) => void }) {
  const [text, setText] = useState('');
  const [pad] = useState(hasPad);
  const typed = parseBaht(text);
  const change = typed === null ? null : changeDue(total, typed);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (typed !== null && change !== null && !busy) onPay(typed);
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className={`grid gap-3 ${pad ? 'grid-cols-4' : 'grid-cols-2'}`}>
        <button type="button" className={`btn-main rounded-3xl text-2xl ${pad ? 'min-h-16 px-1' : 'min-h-20'}`} disabled={busy} onClick={() => onPay(total)}>พอดี</button>
        {[10000, 50000, 100000].map((v) => (
          <button key={v} type="button" className={`btn-soft rounded-3xl text-2xl ${pad ? 'min-h-16 px-1' : 'min-h-20'}`} disabled={busy || v < total} onClick={() => onPay(v)}>{formatBaht(v)}</button>
        ))}
      </div>
      <label className="block"><span className="mb-1 block font-semibold">รับเงินมา (บาท)</span>
        <input className={`field ${pad ? 'text-2xl font-semibold' : 'text-xl'}`} inputMode={pad ? 'none' : 'decimal'} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {pad && (
        <div role="group" aria-label="แป้นตัวเลข" className="grid grid-cols-3 gap-2">
          {KEYS.map((k) => <button key={k} type="button" className="btn min-h-14 bg-panel text-2xl active:bg-stone-300" onClick={() => setText((t) => press(t, k))}>{k}</button>)}
        </div>
      )}
      {(pad || typed !== null) && <p className="min-h-7 text-lg">{typed === null ? '' : change === null ? `ขาดอีก ${formatBaht(total - typed)} บาท` : `ต้องทอน ${formatBaht(change)} บาท`}</p>}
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
