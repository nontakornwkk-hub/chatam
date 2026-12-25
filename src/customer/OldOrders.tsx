import type { ReactNode } from 'react';
import type { PastBill } from '../domain/line';
import type { CustomerOrder } from '../domain/table-order';
import type { Satang } from '../domain/money';
import { clock, dayName } from './time';
import { Price } from './ui';
import { usePastBills } from './use-past-bills';

const SERVICES: Record<PastBill['service'], string> = { dine_in: 'ทานที่ร้าน', takeaway: 'รับที่ร้าน', delivery: 'จัดส่ง' };
const ENDED: Partial<Record<CustomerOrder['state'], string>> = { cancelled: 'ร้านยกเลิก', declined: 'ร้านไม่รับ', withdrawn: 'ยกเลิกแล้ว', expired: 'ร้านไม่ได้รับ' };
const KINDS = { table: 'ทานที่ร้าน', pickup: 'มารับเอง', delivery: 'จัดส่ง' } as const;
const when = (at: string) => { const day = dayName(at); return /วัน/.test(day) ? `${day} ${clock(at)}` : day; };

/** บิลของสมาชิกจากร้าน ก่อนหน้าด้วยออเดอร์ของเครื่องนี้ที่ไม่ได้อยู่ในบัญชี */
export function OldOrders({ orders, signedIn }: { orders: CustomerOrder[]; signedIn: boolean }) {
  const bills = usePastBills(signedIn);
  const here = orders.filter((o) => !bills?.some((b) => b.id === o.id));
  if (bills === null) return <p role="status" className="p-10 text-center text-stone-600">กำลังโหลด…</p>;
  if (here.length + bills.length === 0) return <p className="p-10 text-center text-stone-600">ยังไม่มีประวัติการสั่ง</p>;
  return (
    <ul className="divide-y divide-stone-200 rounded-[1.75rem] bg-panel">
      {here.map((o) => <Row key={o.id} no={o.queueNo ?? '—'} top={[KINDS[o.kind], when(o.createdAt), ENDED[o.state]]} text={o.lines.map((l) => `${l.name} ×${l.qty}`).join(' · ')} total={o.total}>{o.reason && <span className="text-red-800">{o.reason}</span>}</Row>)}
      {bills.map((b) => <Bill key={b.id} bill={b} />)}
    </ul>
  );
}

export const Bill = ({ bill: b }: { bill: PastBill }) => (
  <Row no={b.queueNo} top={[SERVICES[b.service], when(b.at), b.status === 'cancelled' && 'ยกเลิก', b.unpaid && b.status !== 'cancelled' && 'ยังไม่จ่าย']} text={b.items.replaceAll(' x', ' ×').replaceAll(', ', ' · ')} total={b.total}>
    {b.status === 'cancelled' ? <span className="text-red-800">ไม่ได้แต้ม</span> : <>{b.used > 0 && <span className="block text-stone-700">ใช้ {b.used} แต้ม</span>}{b.earned > 0 && <span className="text-orange-800">+{b.earned} แต้ม</span>}</>}
  </Row>
);

const Row = ({ no, top, text, total, children }: { no: string; top: (string | false | undefined)[]; text: string; total: Satang; children: ReactNode }) => (
  <li className="flex items-center gap-3 px-3.5 py-3 leading-snug">
    <b className="w-14 shrink-0">{no}</b>
    <span className="min-w-0 flex-1"><span className="block text-sm text-stone-600">{top.filter(Boolean).join(' · ')}</span><span className="wrap-break-word">{text}</span></span>
    <span className="shrink-0 text-right"><b className="block"><Price v={total} /></b><span className="block max-w-28 text-sm font-semibold">{children}</span></span>
  </li>
);
