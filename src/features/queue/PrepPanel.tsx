import { type Order, prepTotals } from '../../domain/order';
import { UnpaidList } from '../tables/UnpaidList';

type Props = { waiting: Order[]; recent: Order[]; now: Date; onUndo: (order: Order) => void };

function ago(at: string, now: Date): string {
  const minutes = Math.floor((now.getTime() - Date.parse(at)) / 60000);
  return minutes < 1 ? 'เมื่อครู่' : `${minutes} นาทีก่อน`;
}

/** ฝั่งขวาของหน้าคิว รวมของที่ต้องทำจากทุกบิล และบิลที่เพิ่งกดเสร็จ */
export function PrepPanel({ waiting, recent, now, onUndo }: Props) {
  const totals = prepTotals(waiting);
  const pieces = totals.reduce((s, t) => s + t.qty, 0);
  return (
    <div className="side-panel side-width shrink-0 flex-col rounded-[2rem] max-lg:contents lg:flex">
      <section aria-label="ต้องทำรวม" className={`flex shrink-0 flex-col overflow-hidden max-lg:order-1 max-lg:rounded-[1.75rem] max-lg:border max-lg:border-brand-tint lg:min-h-0 lg:flex-1 lg:shrink ${pieces === 0 ? 'max-lg:hidden' : ''}`}>
        <h2 className="flex min-h-12 items-center justify-between bg-brand px-4 text-lg font-semibold lg:min-h-16 lg:px-5 lg:text-xl">
          ต้องทำรวม <span className="rounded-xl bg-white px-3 py-0.5 text-base text-ink">{pieces} ชิ้น</span>
        </h2>
        {pieces === 0 && <p className="p-8 text-center text-stone-600">ยังไม่มีของที่ต้องทำ</p>}
        <ul className="flex gap-x-4 overflow-x-auto p-3 lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:px-4 lg:py-1">
          {totals.map((t) => (
            <li key={t.productId} className="flex shrink-0 items-center gap-2 lg:gap-3 lg:border-b lg:border-stone-200 lg:py-3">
              <span className="grid h-10 min-w-10 place-items-center rounded-2xl bg-brand-tint px-2 text-xl font-bold lg:h-12 lg:min-w-12 lg:text-2xl">{t.qty}</span>
              <span className="text-lg leading-snug font-semibold">{t.name}</span>
            </li>
          ))}
        </ul>
      </section>
      <UnpaidList className="shrink-0 max-lg:order-1 lg:m-3 lg:mb-0 lg:max-h-[40%] lg:overflow-y-auto" />
      {recent.length > 0 && (
        <section aria-label="เสร็จล่าสุด" className="shrink-0 rounded-[1.6rem] bg-brand-soft p-3 max-lg:order-3 lg:m-3">
          <h2 className="px-1 font-semibold">เสร็จล่าสุด</h2>
          <ul>
            {recent.map((o) => (
              <li key={o.id} className="flex items-center gap-2 border-b border-dashed border-brand py-2 pl-1 last:border-0 last:pb-0">
                <span className="min-w-0 flex-1"><strong className="text-lg">{o.queueNo || 'รอเลขคิว'}</strong> <span className="text-sm text-stone-600">{ago(o.doneAt!, now)}</span></span>
                <button className="btn-soft px-4" aria-label={`ย้อนกลับ ${o.queueNo}`} onClick={() => onUndo(o)}>ย้อนกลับ</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
