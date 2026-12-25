import { useLiveQuery } from 'dexie-react-hooks';
import { isStop } from '../../domain/delivery';
import { db } from '../../local/db';
import { Icon } from '../../ui/Icon';

export const TABS = [['sell', 'ขาย'], ['queue', 'คิว'], ['tables', 'โต๊ะ'], ['delivery', 'จัดส่ง'], ['menu', 'เมนู'], ['members', 'สมาชิก'], ['reports', 'ยอดขาย'], ['settings', 'ตั้งค่า']] as const;
export type TabId = (typeof TABS)[number][0];

/** แถบซ้ายบนแท็บเล็ต และแถบล่างบนมือถือ */
export function NavRail({ tab, onTab }: { tab: TabId; onTab: (t: TabId) => void }) {
  const waiting = useLiveQuery(() => db.orders.where('status').equals('waiting').count()) ?? 0;
  const undelivered = useLiveQuery(() => db.orders.filter((o) => isStop(o) && o.delivery.status !== 'delivered').count()) ?? 0;
  const badge = (id: TabId) => (id === 'queue' ? waiting : id === 'delivery' ? undelivered : 0);
  return (
    <nav className="shrink-0 bg-rail pb-[env(safe-area-inset-bottom)] text-white md:my-3 md:ml-3 md:w-20 md:overflow-y-auto md:rounded-[2rem] md:p-1.5">
      <div aria-hidden className="mx-auto my-3 hidden size-12 place-items-center rounded-full bg-white text-xl font-bold text-ink md:grid">C</div>
      {/* มือถือ: ช่องกว้างอย่างน้อยเท่าชื่อบวกขอบ ชื่อยาวจึงไม่ชนกัน ถ้าเครื่องตั้งตัวหนังสือใหญ่จนล้น แถบจะเลื่อนได้ */}
      <div role="tablist" className="flex py-1 max-md:overflow-x-auto max-md:[scrollbar-width:none] md:flex-col md:gap-1 md:p-0">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => onTab(id)}
            className="relative flex min-h-14 min-w-fit flex-1 flex-col max-md:px-[1.4vw] items-center justify-center gap-1 rounded-[1.25rem] text-sm font-medium whitespace-nowrap text-stone-300 focus-visible:outline-white aria-selected:bg-brand aria-selected:text-ink md:min-h-16">
            <Icon name={id} className="size-6 max-[359px]:size-5" />
            {label}
            {badge(id) > 0 && <span aria-hidden className="absolute top-1 left-1/2 ml-2 min-w-5 max-md:ml-1.5 max-[359px]:ml-0 rounded-full border-2 border-rail bg-white px-1 text-xs leading-4 font-bold text-ink">{badge(id)}</span>}
          </button>
        ))}
      </div>
    </nav>
  );
}
