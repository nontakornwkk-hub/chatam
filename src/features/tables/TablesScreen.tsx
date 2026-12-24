import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import type { Catalog } from '../../domain/api';
import { tableLabel } from '../../domain/table';
import { useCatalog } from '../../local/catalog';
import { db } from '../../local/db';
import { Icon } from '../../ui/Icon';
import { setStatus } from '../queue/actions';
import type { View } from './scene';
import { Stage, TableButtons } from './Stage';
import { TablesView } from './TablesView';
import { useFood } from './use-food';

export function TablesScreen() {
  const catalog = useCatalog();
  return catalog ? <Tables catalog={catalog} /> : null;
}

/** ดูว่าโต๊ะไหนรออะไรอยู่ แตะโต๊ะเพื่อดูของที่ต้องทำและกดเสร็จ */
function Tables({ catalog }: { catalog: Catalog }) {
  const [arranging, setArranging] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const food = useFood(catalog);
  const waiting = useLiveQuery(() => db.orders.where('status').equals('waiting').sortBy('createdAt')) ?? [];
  const tables = useMemo(() => catalog.tables ?? [], [catalog.tables]);
  const table = tables.find((t) => t.id === selected);
  const view = useMemo((): View => ({ tables, selected, food }), [tables, selected, food]);
  const tap = (id: string | null) => setSelected((now) => (id === now ? null : id));
  const orders = waiting.filter((o) => o.table?.id === selected);
  const busy = tables.filter((t) => food.has(t.id)).length;

  // จัดโต๊ะเปิดเต็มจอ จึงสลับแท็บทิ้งของที่แก้ค้างไว้ไม่ได้
  if (arranging) return <TablesView catalog={catalog} onClose={() => { setArranging(false); setSelected(null); }} />;
  if (tables.length === 0) return (
    <div className="grid h-full place-content-center justify-items-center gap-3 rounded-[1.75rem] bg-panel p-6 text-center">
      <span className="grid size-20 place-items-center rounded-full bg-white"><Icon name="tables" className="size-10" /></span>
      <p className="text-xl font-semibold">ยังไม่มีโต๊ะ</p>
      <p className="max-w-sm text-stone-600">เพิ่มแล้วจะเลือกโต๊ะได้ตอนขายแบบทานที่ร้าน และเลขโต๊ะจะขึ้นในคิว</p>
      <button className="btn-main min-h-14 px-8 text-lg" onClick={() => setArranging(true)}>จัดโต๊ะ</button>
    </div>
  );
  return (
    <div className="flex h-full gap-3 max-md:flex-col">
      <Stage view={view} onTap={tap} />
      <section aria-label="โต๊ะ" className="side-panel side-width flex min-h-0 shrink-0 flex-col rounded-[2rem] max-md:max-h-[55%] max-md:w-full">
        <header className="flex min-h-16 items-center justify-between gap-3 bg-brand px-5 py-2">
          <div className="min-w-0 leading-snug">
            <h2 className="truncate text-xl font-semibold">{table ? tableLabel(table) : 'โต๊ะในร้าน'}</h2>
            <p>{table ? (orders.length > 0 ? `รอทำ ${orders.length} บิล` : 'ไม่มีของที่รอทำ') : `${tables.length} โต๊ะ · กำลังทำ ${busy}`}</p>
          </div>
          {table && <button className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-white" aria-label="ดูทุกโต๊ะ" onClick={() => setSelected(null)}><Icon name="close" className="size-5" /></button>}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {!table ? <TableButtons view={view} pressed onTap={tap} /> : (
            <ul className="space-y-4">
              {orders.map((o) => (
                <li key={o.id} className="space-y-2 rounded-[1.25rem] bg-brand-soft p-3">
                  <p className="text-xl font-bold">{o.queueNo || 'รอเลขคิว'}</p>
                  {o.lines.map((l) => (
                    <div key={l.id} className="flex gap-2">
                      <span className="grid h-8 min-w-8 shrink-0 place-items-center rounded-xl bg-white px-1.5 font-bold">{l.qty}</span>
                      <p className="min-w-0 pt-0.5 font-semibold">{l.name}
                        {l.options.length > 0 && <span className="block text-sm font-normal text-stone-700">{l.options.map((x) => x.name).join(', ')}</span>}
                        {l.note && <span className="block text-sm text-amber-900">“{l.note}”</span>}
                      </p>
                    </div>
                  ))}
                  {o.note && <p className="rounded-xl bg-amber-100 px-3 py-2 font-semibold text-amber-950">{o.note}</p>}
                  <button className="btn-main min-h-14 w-full text-lg" aria-label={`เสร็จ ${o.queueNo}`} onClick={() => void setStatus(o, 'done')}><Icon name="check" />เสร็จ</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {!table && <footer className="m-3 mt-0 rounded-[1.6rem] bg-brand-soft p-3"><button className="btn-dark min-h-14 w-full" onClick={() => setArranging(true)}>จัดโต๊ะ</button></footer>}
      </section>
    </div>
  );
}
