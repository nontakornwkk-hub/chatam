import { type Order, waitLevel } from '../../domain/order';
import { Icon } from '../../ui/Icon';

const EDGE = { ok: 'border-white', warn: 'border-amber-400', late: 'border-red-700' };
const TIME = { ok: 'bg-stone-100', warn: 'bg-amber-300 text-amber-950', late: 'bg-red-700 text-white' };

type Props = { order: Order; now: Date; warnMin: number; lateMin: number; onDone: () => void; onCancel: () => void };

export function OrderCard({ order, now, warnMin, lateMin, onDone, onCancel }: Props) {
  const level = waitLevel(order.createdAt, now, warnMin, lateMin);
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(order.createdAt)) / 60000));
  const pieces = order.lines.reduce((s, l) => s + l.qty, 0);
  return (
    <article aria-label={`คิว ${order.queueNo || 'รอเลข'}`} data-level={level} className={`card flex flex-col border-2 p-4 ${EDGE[level]}`}>
      <header className="border-b border-dashed border-stone-300 pb-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-3xl font-bold">{order.queueNo || 'รอเลขคิว'}</span>
          <span className={`rounded-full px-3 py-1 font-bold ${TIME[level]}`}>{minutes} นาที{level === 'late' && ' ช้าแล้ว'}</span>
        </div>
        <p className="mt-1 flex items-center gap-2">
          <span className={`rounded-full px-3 py-0.5 text-sm font-semibold ${order.service === 'dine_in' ? 'bg-rail text-white' : 'bg-brand-tint'}`}>{order.service === 'dine_in' ? 'ทานที่ร้าน' : 'กลับบ้าน'}</span>
          <span className="text-stone-600">{pieces} ชิ้น</span>
        </p>
      </header>
      <ul className="space-y-3 py-3">
        {order.lines.map((l) => (
          <li key={l.id} className="flex gap-3">
            <span className="grid h-9 min-w-9 shrink-0 place-items-center self-start rounded-xl bg-brand-tint px-1.5 text-xl font-bold">{l.qty}</span>
            <div className="min-w-0 pt-0.5">
              <p className="text-xl leading-snug font-bold">{l.name}</p>
              {l.options.length > 0 && <p className="text-lg leading-snug">{l.options.map((o) => o.name).join(', ')}</p>}
              {l.note && <p className="text-lg leading-snug font-semibold text-amber-900">“{l.note}”</p>}
            </div>
          </li>
        ))}
      </ul>
      {order.note && <p className="mb-3 rounded-2xl bg-amber-100 px-3 py-2 text-lg font-semibold text-amber-950">{order.note}</p>}
      <div className="mt-auto flex gap-2">
        <button className="btn-soft min-h-14 text-red-700" aria-label={`ยกเลิก ${order.queueNo}`} onClick={onCancel}>ยกเลิก</button>
        <button className="btn-main min-h-14 flex-1 text-xl" aria-label={`เสร็จ ${order.queueNo}`} onClick={onDone}><Icon name="check" />เสร็จ</button>
      </div>
    </article>
  );
}
