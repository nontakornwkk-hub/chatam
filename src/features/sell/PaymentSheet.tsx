import { useState } from 'react';
import type { Settings } from '../../domain/api';
import { type BillMember, earnText, memberName, type OrderMember, type PointRules } from '../../domain/member';
import { bahtExact, formatBaht, type Satang } from '../../domain/money';
import { type Order, paidParts, type PaidBy, type PayMethod } from '../../domain/order';
import { Dialog } from '../../ui/Dialog';
import { type PayBlocks, PayPanel, Plus } from './PayPanel';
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
        member={price.member && snapshot.member && settings.points && <MemberPoints member={snapshot.member} bill={price.member} rules={settings.points} />}
        credit={settings.points?.on && total > 0 && snapshot.service !== 'delivery' ? { member: price.member && snapshot.member } : undefined} />
    </Dialog>
  );
}

/** แต้มตอนนี้ แต้มจากบิลนี้ และแต้มหลังซื้อ เช็กแต้มเดิมไม่ได้ก็ไม่เดา */
function MemberPoints({ member, bill, rules }: { member: BillMember; bill: OrderMember; rules: PointRules }) {
  const now = member.balance === null ? null : member.balance - bill.used;
  const box = 'rounded-2xl px-2 py-1.5 md:py-1';
  const amount = (n: number | null) => <p className="text-xl font-bold">{n?.toLocaleString('en-US') ?? '–'}</p>;
  return (
    <div className="mx-auto mt-1 w-full max-w-md md:mt-0">
      <p className="text-sm text-stone-600">สมาชิก {memberName(member)}{(member.debt ?? 0) > 0 && ` · หนี้เดิม ${bahtExact(member.debt!)}`}{now === null && ' · ไม่มีเน็ต เช็กแต้มเดิมไม่ได้'}</p>
      <div role="group" aria-label="แต้มสมาชิก" className="mt-1.5 grid md:mt-1 grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5 tabular-nums">
        <div className={`${box} bg-white`}><p className="text-sm text-stone-600">{bill.used > 0 ? 'แต้มหลังแลก' : 'แต้มปัจจุบัน'}</p>{amount(now)}</div>
        <Plus />
        <div className={`${box} ${bill.earned > 0 ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' : 'bg-white'}`}><p className="text-sm">ได้จากบิลนี้</p><p className="text-xl font-bold"><Plus />{bill.earned.toLocaleString('en-US')}</p></div>
        <span>=</span>
        <div className={`${box} bg-white`}><p className="text-sm text-stone-600">รวมหลังซื้อ</p>{amount(now === null ? null : now + bill.earned)}</div>
      </div>
      <p className="mt-1 text-sm text-stone-600 md:[@media(max-height:839px)]:hidden">{earnText(rules)}</p>
    </div>
  );
}
