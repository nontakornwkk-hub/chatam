import { navigateUrl, type Stop } from '../../domain/delivery';
import { formatPhone } from '../../domain/member';
import { Icon } from '../../ui/Icon';
import { PinButton } from './PinButton';
import { SendLink } from './SendLink';

export const clock = (at: string) => new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
export const itemsOf = (o: Stop) => o.lines.map((l) => `${l.name} x${l.qty}`).join(', ');

function StatusChip({ stop }: { stop: Stop }) {
  const { status, settledAt, reason } = stop.delivery;
  if (status === 'delivered') return <span className="rounded-lg bg-emerald-100 px-2.5 py-0.5 text-sm font-semibold text-emerald-900">ส่งแล้ว {settledAt && clock(settledAt)}</span>;
  if (status === 'failed') return <span className="rounded-lg bg-red-100 px-2.5 py-0.5 text-sm font-semibold text-red-800">ส่งไม่ได้: {reason}</span>;
  return stop.status === 'waiting' ? <span className="rounded-lg bg-amber-200 px-2.5 py-0.5 text-sm font-semibold text-amber-950">รอทำ</span>
    : <span className="rounded-lg bg-brand-tint px-2.5 py-0.5 text-sm font-semibold">พร้อมส่ง</span>;
}

type Props = {
  stop: Stop; number?: number; note?: string; /** ลิงก์ของวันก่อน ๆ หมดอายุแล้ว */ noLink?: boolean;
  onUp?: () => void; onDelivered?: () => void; onFailed?: () => void; onUndo?: () => void; onMove?: () => void; onCancel?: () => void;
};

/** จุดส่งหนึ่งจุด โชว์เฉพาะปุ่มที่ใช้ได้ตอนนั้น */
export function StopCard({ stop, number, note, noLink, onUp, onDelivered, onFailed, onUndo, onMove, onCancel }: Props) {
  const d = stop.delivery;
  const name = stop.queueNo || 'รอเลขคิว';
  const settled = d.status === 'delivered';
  return (
    <article aria-label={`จุดส่ง ${name}`} className={`rounded-[1.4rem] border border-stone-200 bg-white p-3 ${settled ? 'text-stone-600' : ''}`}>
      <div className="flex items-start gap-3">
        {number !== undefined && <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-tint text-xl font-bold text-ink">{number}</span>}
        <div className="min-w-0 flex-1 leading-snug">
          <p className="text-lg font-semibold wrap-break-word">{name} · {d.name || 'ลบข้อมูลลูกค้าแล้ว'}</p>
          <p className="wrap-break-word">{d.address}</p>
          <p className="mt-0.5 text-sm text-stone-600">{itemsOf(stop)}</p>
          {stop.note && <p className="mt-1 rounded-xl bg-amber-100 px-2 py-1 font-semibold text-amber-950">{stop.note}</p>}
          <p className="mt-1.5 flex flex-wrap items-center gap-2"><StatusChip stop={stop} />{d.pin && !settled && <span className="rounded-lg bg-mint px-2.5 py-0.5 text-sm font-semibold">ปักหมุดแล้ว</span>}{note && <span className="text-sm text-stone-600">{note}</span>}</p>
        </div>
        {onUp && <button className="btn-soft shrink-0 px-3" aria-label={`เลื่อน ${name} ขึ้น`} onClick={onUp}><Icon name="up" className="size-5" /></button>}
      </div>
      {!settled && d.phone && (
        <div className="mt-3 flex flex-wrap gap-2">
          <a className="btn-soft basis-[45%] grow px-2 whitespace-nowrap" href={navigateUrl(d)} target="_blank" rel="noopener noreferrer" aria-label={`นำทางไป ${name}`}><Icon name="navigate" className="size-5" />นำทาง</a>
          <a className="btn-soft basis-[45%] grow px-2 whitespace-nowrap" href={`tel:${d.phone}`} aria-label={`โทรหา ${name} ${formatPhone(d.phone)}`}><Icon name="phone" className="size-5" />โทร</a>
          {d.code && !noLink && <SendLink code={d.code} name={name} depart={d.depart} />}
          {d.code && <PinButton stop={stop} name={name} />}
        </div>
      )}
      {(onDelivered || onFailed || onUndo || onMove || onCancel) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {onCancel && <button className="btn-soft flex-1 px-2 whitespace-nowrap text-red-700" aria-label={`ยกเลิก ${name}`} onClick={onCancel}>ยกเลิกบิล</button>}
          {onFailed && <button className="btn-soft min-h-14 flex-1 px-2 whitespace-nowrap text-red-700" aria-label={`ส่งไม่ได้ ${name}`} onClick={onFailed}>ส่งไม่ได้</button>}
          {onUndo && <button className="btn-soft flex-1 px-2" aria-label={`แก้ผลการส่ง ${name}`} onClick={onUndo}>ย้อนกลับ</button>}
          {onMove && <button className="btn-dark flex-1 px-2 whitespace-nowrap" aria-label={`ย้ายรอบ ${name}`} onClick={onMove}>ส่งรอบอื่น</button>}
          {onDelivered && <button className="btn-main min-h-14 flex-1 px-2 whitespace-nowrap" aria-label={`ส่งแล้ว ${name}`} onClick={onDelivered}><Icon name="check" className="size-5" />ส่งแล้ว</button>}
        </div>
      )}
    </article>
  );
}
