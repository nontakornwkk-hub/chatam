import { lineTotal } from '../../domain/cart';
import { memberName } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import { type Order, PAY_NAMES, paidParts, SERVICE_NAMES } from '../../domain/order';
import { tableLabel } from '../../domain/table';
import { roundText } from '../queue/round-text';

export function Receipt({ order, shopName }: { order: Order; shopName: string }) {
  const cancelled = order.status === 'cancelled';
  const parts = paidParts(order);
  return (
    <article className="rounded-[1.4rem] border border-stone-200 bg-white p-4">
      <header className="text-center">
        <p className="text-lg font-semibold">{shopName}</p>
        <p className="text-sm text-stone-600">{order.unpaid ? 'ใบแจ้งยอด ยังไม่ได้รับเงิน' : order.payMethod === 'credit' ? 'ใบส่งของ ติดหนี้ไว้' : 'ใบเสร็จรับเงิน'}</p>
        <div className="my-3 rounded-2xl bg-brand-tint p-3">
          <p className={`text-3xl leading-tight font-bold ${cancelled ? 'line-through' : ''}`}>{order.queueNo || 'รอเลขคิว'}</p>
          <p className="text-sm">{new Date(order.createdAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })} · {SERVICE_NAMES[order.service]}{order.delivery && ` รอบ ${order.delivery.depart}`}</p>
          {order.pickup && <p className="mt-1 font-semibold">มารับ {roundText(order.pickup.at)} · {order.pickup.name}</p>}
          {order.table && <p className="mt-1 text-xl font-bold">{tableLabel(order.table)}</p>}
        </div>
        {cancelled && <p className="mb-3 rounded-2xl bg-red-100 p-2 font-semibold text-red-800">ยกเลิกแล้ว: {order.cancelReason}</p>}
      </header>
      <ul className="space-y-2 border-y border-dashed border-stone-300 py-3">
        {order.lines.map((l) => (
          <li key={l.id}>
            <div className="flex justify-between gap-3"><span>{l.name} x{l.qty}</span><span className="tabular-nums">{formatBaht(lineTotal(l))}</span></div>
            <p className="text-sm text-stone-600">{l.options.map((o) => o.name).join(', ')}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1">
        {order.discount > 0 && <Row label={order.promo ? `ส่วนลด ${order.promo}` : 'ส่วนลด'} value={`-${formatBaht(order.discount)}`} />}
        {order.delivery && <Row label="ค่าส่ง" value={formatBaht(order.delivery.fee)} />}
        <Row label="รวม" value={`${formatBaht(order.total)} บาท`} strong />
        {!order.unpaid && order.payMethod === 'cash' && <Row label={PAY_NAMES.cash} value={formatBaht(order.received ?? order.total)} />}
        {!order.unpaid && order.payMethod !== 'cash' && (['cash', 'promptpay', 'credit'] as const).map((m) => parts[m] > 0 && <Row key={m} label={PAY_NAMES[m]} value={formatBaht(parts[m])} />)}
        {!order.unpaid && order.payMethod === 'cash' && order.received !== null && <Row label="ทอน" value={formatBaht(order.received - order.total)} />}
        {order.member && <Row label={memberName(order.member)} value={`${order.member.used > 0 ? `ใช้ ${order.member.used} · ` : ''}ได้ ${order.member.earned} แต้ม`} />}
      </dl>
      {order.slip && <a className="btn-soft mt-3 w-full" href={`/api/slips/${encodeURIComponent(order.slip)}`} target="_blank" rel="noreferrer">ดูสลิป</a>}
    </article>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? 'text-xl font-bold' : ''}`}><dt>{label}</dt><dd className="tabular-nums">{value}</dd></div>;
}
