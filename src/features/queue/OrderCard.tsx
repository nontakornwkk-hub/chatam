import { formatBaht } from '../../domain/money';
import { dueLevel, type Order, SERVICE_NAMES } from '../../domain/order';
import { tableLabel } from '../../domain/table';
import { formatPhone } from '../../domain/member';
import { Icon } from '../../ui/Icon';
import { roundText } from './round-text';

const EDGE = { ok: 'border-white', warn: 'border-amber-400', late: 'border-red-700' };
const TIME = { ok: 'bg-panel', warn: 'bg-amber-300 text-amber-950', late: 'bg-red-700 text-white' };

type Props = { order: Order; now: Date; warnMin: number; lateMin: number; cutoff: string; onDone: () => void; onCancel: () => void; /** มีเมื่อร้านตั้งโต๊ะไว้ */ onTable?: () => void };

export function OrderCard({ order, now, warnMin, lateMin, cutoff, onDone, onCancel, onTable }: Props) {
  const level = dueLevel(order, now, warnMin, lateMin, cutoff);
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(order.createdAt)) / 60000));
  const pieces = order.lines.reduce((s, l) => s + l.qty, 0);
  const showTable = order.table || (onTable && order.service === 'dine_in');
  return (
    <article aria-label={`คิว ${order.queueNo || 'รอเลข'}`} data-level={level} className={`flex flex-col rounded-[1.4rem] border-2 bg-white p-3.5 ${EDGE[level]}`}>
      <header>
        <div className="flex items-center justify-between gap-2">
          <span className="text-3xl font-bold">{order.queueNo || 'รอเลขคิว'}</span>
          <span className={`rounded-xl px-3 py-1 font-semibold ${TIME[level]}`}>{order.delivery ? `ออก ${order.delivery.depart}` : order.pickup ? `รับ ${roundText(order.pickup.at, now.getTime())}` : `${minutes} นาที`}{level === 'late' && ' ช้าแล้ว'}</span>
        </div>
        {showTable && (
          <button className="btn mt-2 min-h-12 w-full justify-between bg-ink px-4 text-white active:bg-stone-700 disabled:opacity-100" disabled={!onTable} onClick={onTable}
            aria-label={order.table ? `${tableLabel(order.table)} แตะเพื่อเปลี่ยน` : 'ใส่เลขโต๊ะ'}>
            <span className="truncate text-2xl">{order.table ? tableLabel(order.table) : 'ทานที่ร้าน'}</span>{onTable && <span className="shrink-0 text-sm font-medium">{order.table ? 'เปลี่ยน' : 'ใส่โต๊ะ'}</span>}
          </button>
        )}
        <p className="mt-1 flex items-center gap-2">
          {!showTable && <span className={`rounded-lg px-2.5 py-0.5 text-sm font-semibold ${order.service === 'dine_in' ? 'bg-rail text-white' : 'bg-brand-tint'}`}>{order.pickup ? 'มารับเอง' : SERVICE_NAMES[order.service]}</span>}
          <span className="text-stone-600">{pieces} ชิ้น</span>
          {order.unpaid && <span className="rounded-lg bg-butter px-2 py-0.5 text-sm font-semibold">ยังไม่จ่าย</span>}
          <span className="ml-auto font-semibold tabular-nums">฿{formatBaht(order.total)}</span>
        </p>
        {order.pickup && <p className="mt-1 leading-snug font-semibold wrap-break-word">{order.pickup.name}{order.pickup.phone && <a className="ml-2 inline-flex min-h-11 items-center font-normal underline" href={`tel:${order.pickup.phone}`}>{formatPhone(order.pickup.phone)}</a>}</p>}
      </header>
      <ul className="my-3 divide-y divide-stone-200 rounded-2xl bg-panel px-3">
        {order.lines.map((l) => (
          <li key={l.id} className="flex gap-3 py-2.5">
            <span className="grid h-9 min-w-9 shrink-0 place-items-center self-start rounded-xl bg-ink px-1.5 text-xl font-bold text-white">{l.qty}</span>
            <div className="min-w-0 pt-0.5">
              <p className="text-xl leading-snug font-semibold">{l.name}</p>
              {l.options.length > 0 && <p className="text-lg leading-snug text-stone-700">{l.options.map((o) => o.name).join(', ')}</p>}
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
