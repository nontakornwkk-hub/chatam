import { type Order, prepTotals } from '../../domain/order';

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
    <div data-dark className="shrink-0 flex-col overflow-hidden rounded-[2rem] bg-rail text-white max-lg:contents lg:flex lg:w-80 min-[1600px]:w-md">
      <section aria-label="ต้องทำรวม" className={`flex shrink-0 flex-col overflow-hidden bg-rail text-white max-lg:order-1 max-lg:rounded-[1.75rem] lg:min-h-0 lg:flex-1 lg:shrink ${pieces === 0 ? 'max-lg:hidden' : ''}`}>
        <h2 className="flex min-h-12 items-center justify-between px-4 text-lg font-semibold lg:min-h-16 lg:px-5 lg:text-xl">
          ต้องทำรวม <span className="rounded-xl bg-white px-3 py-0.5 text-base text-ink">{pieces} ชิ้น</span>
        </h2>
        {pieces === 0 && <p className="p-8 text-center text-stone-300">ยังไม่มีของที่ต้องทำ</p>}
        <ul className="flex gap-x-4 overflow-x-auto p-3 pt-0 lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:px-4 lg:py-1">
          {totals.map((t) => (
            <li key={t.productId} className="flex shrink-0 items-center gap-2 lg:gap-3 lg:border-b lg:border-rail-control lg:py-3">
              <span className="grid h-10 min-w-10 place-items-center rounded-2xl bg-brand px-2 text-xl font-bold text-ink lg:h-12 lg:min-w-12 lg:text-2xl">{t.qty}</span>
              <span className="text-lg leading-snug font-semibold">{t.name}</span>
            </li>
          ))}
        </ul>
      </section>
      {recent.length > 0 && (
        <section aria-label="เสร็จล่าสุด" data-light className="shrink-0 rounded-[1.6rem] bg-white p-3 text-ink max-lg:order-3 max-lg:bg-panel lg:m-3">
          <h2 className="px-1 font-semibold">เสร็จล่าสุด</h2>
          <ul>
            {recent.map((o) => (
              <li key={o.id} className="flex items-center gap-2 border-b border-stone-200 py-2 pl-1 last:border-0 last:pb-0">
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
