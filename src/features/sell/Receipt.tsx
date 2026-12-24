import { lineTotal } from '../../domain/cart';
import { memberName } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import type { Order } from '../../domain/order';

export function Receipt({ order, shopName }: { order: Order; shopName: string }) {
  return (
    <article className="rounded-3xl border border-stone-300 bg-white p-4">
      <header className="mb-3 text-center">
        <p className="font-bold">{shopName}</p>
        <p>ใบเสร็จรับเงิน</p>
        <p className="text-sm text-stone-600">
          คิว {order.queueNo || 'รอเลขคิว'} · {new Date(order.createdAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })}
        </p>
        {order.status === 'cancelled' && <p className="font-bold text-red-700">ยกเลิกแล้ว: {order.cancelReason}</p>}
      </header>
      <ul className="space-y-2 border-y border-dashed border-stone-300 py-3">
        {order.lines.map((l) => (
          <li key={l.id}>
            <div className="flex justify-between"><span>{l.name} x{l.qty}</span><span>{formatBaht(lineTotal(l))}</span></div>
            <p className="text-sm text-stone-600">{l.options.map((o) => o.name).join(', ')}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-3 space-y-1">
        {order.discount > 0 && <Row label="ส่วนลด" value={`-${formatBaht(order.discount)}`} />}
        <Row label="รวม" value={`${formatBaht(order.total)} บาท`} strong />
        <Row label={order.payMethod === 'cash' ? 'เงินสด' : 'พร้อมเพย์'} value={formatBaht(order.received ?? order.total)} />
        {order.received !== null && <Row label="ทอน" value={formatBaht(order.received - order.total)} />}
        {order.member && <Row label={memberName(order.member)} value={`${order.member.used > 0 ? `ใช้ ${order.member.used} · ` : ''}ได้ ${order.member.earned} แต้ม`} />}
      </dl>
    </article>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? 'text-lg font-bold' : ''}`}><dt>{label}</dt><dd>{value}</dd></div>;
}
