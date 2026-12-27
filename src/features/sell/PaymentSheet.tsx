import { useState } from 'react';
import type { Settings } from '../../domain/api';
import { type BillMember, memberName } from '../../domain/member';
import { formatBaht, type Satang } from '../../domain/money';
import { type Order, paidParts, type PaidBy, type PayMethod } from '../../domain/order';
import { Dialog } from '../../ui/Dialog';
import { type PayBlocks, PayPanel } from './PayPanel';
import { Receipt } from './Receipt';
import { type SaleInput, submitSale } from './submit-sale';

type Props = { cart: SaleInput['cart'] & { member: BillMember | null }; price: SaleInput['price']; /** วิธีที่เลือกไว้ตอนเปิด เปลี่ยนในหน้านี้ได้ */ method: PaidBy; blocks: PayBlocks; settings: Settings; onSold: () => void; onClose: () => void };

export function PaymentSheet({ cart, price: current, method, blocks: now, settings, onSold, onClose }: Props) {
  const [orderId] = useState(() => crypto.randomUUID()); // รหัสเดิมตลอดหน้านี้ กดซ้ำจึงไม่เกิดบิลใหม่
  const [snapshot] = useState(cart);
  const [price] = useState(current);
  const [blocks] = useState(now); // บันทึกแล้วบิลในหน้าขายว่างลง เหตุผลจึงเปลี่ยนตาม
  const [sold, setSold] = useState<Order | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const { total } = price;

  const pay = async (payMethod: PayMethod, received: Satang | null) => {
    setBusy(true);
    setError(false);
    try {
      setSold(await submitSale({ orderId, cart: snapshot, price, payMethod, received, onSaved: () => { setSaved(true); onSold(); } }));
    } catch (e) {
      console.error(e);
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  if (sold) {
    const change = sold.payMethod === 'cash' ? (sold.received ?? 0) - sold.total : 0;
    const { credit } = paidParts(sold);
    return (
      <Dialog title={sold.queueNo ? `คิว ${sold.queueNo}` : 'รับออเดอร์แล้ว'} onClose={onClose}>
        <div className="space-y-4">
          {change > 0 && <p className="rounded-3xl bg-brand-soft p-4 text-center text-3xl font-bold">เงินทอน {formatBaht(change)} บาท</p>}
          {credit > 0 && sold.member && <p className="rounded-3xl bg-butter p-4 text-center text-lg font-semibold">บันทึกหนี้ {formatBaht(credit)} บาทของ {memberName(sold.member)} แล้ว ยังไม่ได้รับเงิน</p>}
          {sold.member && <p className="rounded-3xl bg-brand-soft p-4 text-center text-lg font-semibold">{memberName(sold.member)} ได้ {sold.member.earned} แต้ม{snapshot.member?.balance != null && ` รวม ${snapshot.member.balance - sold.member.used + sold.member.earned} แต้ม`}</p>}
          <button className="btn-main min-h-14 w-full text-xl" autoFocus onClick={onClose}>บิลใหม่</button>
          <Receipt order={sold} shopName={settings.shopName} />
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title="ชำระเงิน" onClose={busy && !saved ? () => {} : onClose} wide tall>
      {busy && <p role="status" className="mb-3 rounded-2xl bg-brand-soft p-3 font-semibold">{saved ? 'บันทึกบิลแล้ว กำลังรอเลขคิว ปิดหน้านี้ได้' : 'กำลังบันทึกบิล…'}</p>}
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-100 p-3 font-semibold text-red-900">บันทึกบิลไม่สำเร็จ รายการยังอยู่ กดยืนยันอีกครั้งได้ บิลจะไม่ซ้ำ</p>}
      <PayPanel total={total} promptpayId={settings.promptpayId} start={method} busy={busy} blocks={blocks} onPay={(m, received) => void pay(m, received)}
        credit={settings.points?.on && total > 0 && snapshot.service !== 'delivery' ? { member: price.member && snapshot.member } : undefined} />
    </Dialog>
  );
}
