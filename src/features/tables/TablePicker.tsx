import { useMemo } from 'react';
import type { Catalog } from '../../domain/api';
import type { OrderTable } from '../../domain/table';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import type { View } from './scene';
import { Stage, TableButtons } from './Stage';
import { useFood } from './use-food';

type Props = { catalog: Catalog; title: string; current: OrderTable | null; onPick: (table: OrderTable | null) => void; onClose: () => void };

/** เลือกโต๊ะให้บิลจากภาพร้านเต็มจอ แตะครั้งเดียวเสร็จ */
export function TablePicker({ catalog, title, current, onPick, onClose }: Props) {
  const food = useFood(catalog);
  const tables = useMemo(() => catalog.tables ?? [], [catalog.tables]);
  const view = useMemo((): View => ({ tables, selected: current?.id ?? null, food }), [tables, current?.id, food]);
  const tap = (id: string | null) => {
    const t = tables.find((x) => x.id === id);
    if (t) onPick({ id: t.id, name: t.name });
  };
  return (
    <Dialog title={title} full onClose={onClose}>
      <div className="flex h-full gap-3 max-md:flex-col">
        <Stage view={view} onTap={tap} />
        <section aria-label={title} className="side-panel side-width flex min-h-0 shrink-0 flex-col rounded-[2rem] max-md:max-h-[52dvh] max-md:w-full">
          <header className="flex min-h-16 items-center justify-between gap-3 bg-brand px-5 py-2 lg:min-h-20">
            <div className="min-w-0 leading-snug">
              <h2 className="truncate text-xl font-semibold lg:text-2xl">{title}</h2>
              <p>แตะโต๊ะที่ลูกค้านั่ง</p>
            </div>
            <button className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-white" aria-label="ปิด" onClick={onClose}><Icon name="close" className="size-5" /></button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4"><TableButtons view={view} pressed onTap={tap} /></div>
          <footer className="m-3 mt-0 rounded-[1.6rem] bg-brand-soft p-3"><button className="btn-soft min-h-14 w-full" onClick={() => onPick(null)}>ไม่ระบุโต๊ะ</button></footer>
        </section>
      </div>
    </Dialog>
  );
}
