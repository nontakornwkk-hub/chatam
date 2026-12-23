import { type Order, waitLevel } from '../../domain/order';

const COLOURS = {
  ok: 'border-stone-200 bg-white',
  warn: 'border-yellow-400 bg-yellow-50',
  late: 'border-red-600 bg-red-50',
};

type Props = { order: Order; now: Date; warnMin: number; lateMin: number; onDone: () => void; onCancel: () => void };

export function OrderCard({ order, now, warnMin, lateMin, onDone, onCancel }: Props) {
  const level = waitLevel(order.createdAt, now, warnMin, lateMin);
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(order.createdAt)) / 60000));
  const cups = order.lines.reduce((s, l) => s + l.qty, 0);
  return (
    <article aria-label={`คิว ${order.queueNo || 'รอเลข'}`} data-level={level} className={`rounded-3xl border-2 p-4 ${COLOURS[level]}`}>
      <header className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-bold">{order.queueNo || 'รอเลขคิว'}</span>
        <span className="text-right">{order.service === 'dine_in' ? 'ทานที่ร้าน' : 'กลับบ้าน'} · {cups} แก้ว · <strong>{minutes} นาที{level === 'late' && ' ช้าแล้ว'}</strong></span>
      </header>
      <ul className="space-y-2 text-xl leading-snug">
        {order.lines.map((l) => (
          <li key={l.id}>
            <p className="font-bold">{l.name}{l.qty > 1 && ` x${l.qty}`}</p>
            <p>{l.options.map((o) => o.name).join(', ')}</p>
            {l.note && <p className="font-semibold text-amber-900">“{l.note}”</p>}
          </li>
        ))}
      </ul>
      {order.note && <p className="mt-2 rounded-lg bg-amber-100 p-2 text-xl font-semibold text-amber-950">{order.note}</p>}
      <div className="mt-3 flex gap-2">
        <button className="btn-soft text-red-700" aria-label={`ยกเลิก ${order.queueNo}`} onClick={onCancel}>ยกเลิก</button>
        <button className="btn-dark min-h-14 flex-1 text-xl" aria-label={`เสร็จ ${order.queueNo}`} onClick={onDone}>เสร็จ</button>
      </div>
    </article>
  );
}
