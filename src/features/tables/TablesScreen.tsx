import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import type { Catalog } from '../../domain/api';
import { formatBaht } from '../../domain/money';
import { type Order, owed } from '../../domain/order';
import { MAX_TABLES, type ShopTable, TABLE_KINDS, tableLabel } from '../../domain/table';
import { useCatalog } from '../../local/catalog';
import { db } from '../../local/db';
import { Icon } from '../../ui/Icon';
import { setStatus } from '../queue/actions';
import type { Thumbs, View } from './scene';
import { Stage, TableButtons } from './Stage';
import { TableEditor } from './TableEditor';
import { QrDialog } from './QrDialog';
import { SettleDialog } from './SettleDialog';
import { useUnpaid } from './unpaid';
import { UnpaidList } from './UnpaidList';
import { useArrange } from './use-arrange';
import { useFood } from './use-food';

export function TablesScreen() {
  const catalog = useCatalog();
  return catalog ? <Tables catalog={catalog} /> : null;
}

const NONE: ShopTable[] = [];

/** ดูว่าโต๊ะไหนรออะไร และจัดโต๊ะ ทั้งหมดในหน้าเดียว ลากโต๊ะบนภาพเพื่อย้ายที่ */
function Tables({ catalog }: { catalog: Catalog }) {
  const { tables, error, change, leave, addTable, remove, move } = useArrange(catalog.tables ?? NONE);
  const [selected, setSelected] = useState<string | null>(null);
  const [qr, setQr] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [thumbs, setThumbs] = useState<Thumbs | null>(null);
  const food = useFood(catalog);
  const waiting = useLiveQuery(() => db.orders.where('status').equals('waiting').sortBy('createdAt')) ?? [];
  const table = tables.find((t) => t.id === selected);
  const view = useMemo((): View => ({ tables, selected, food }), [tables, selected, food]);
  const orders = waiting.filter((o) => table && o.table?.id === table.id);
  const bill = useUnpaid().find((g) => table && g.tableId === table.id);
  const [settling, setSettling] = useState(false);
  const go = (id: string | null) => { leave(); setDeleting(false); setSelected(id === selected ? null : id); };
  const edit = (t: ShopTable) => { setDeleting(false); change(t); };

  return (
    <div className="flex h-full gap-3 max-md:flex-col">
      <Stage view={view} onTap={go} onThumbs={setThumbs} onMove={move} />
      <section aria-label="โต๊ะ" className="side-panel side-width flex min-h-0 shrink-0 flex-col rounded-[2rem] max-md:max-h-[58%] max-md:w-full">
        <header className="flex min-h-16 items-center justify-between gap-3 bg-brand px-5 py-2">
          <div className="min-w-0 leading-snug">
            <h2 className="truncate text-xl font-semibold">{table ? tableLabel(table) : 'โต๊ะในร้าน'}</h2>
            <p>{table ? `${TABLE_KINDS[table.kind].name} · ${table.seats} ที่นั่ง` : tables.length === 0 ? 'ยังไม่มีโต๊ะ' : `${tables.length} โต๊ะ · กำลังทำ ${tables.filter((t) => food.has(t.id)).length}`}</p>
          </div>
          {table && <button className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-white" aria-label="ดูทุกโต๊ะ" onClick={() => go(null)}><Icon name="close" className="size-5" /></button>}
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
          {table ? (
            <>
              {bill && <button className="btn-main min-h-14 w-full justify-between text-lg" onClick={() => setSettling(true)}><span>เช็คบิล{bill.orders.length > 1 && ` ${bill.orders.length} บิล`}</span><span className="tabular-nums">฿{formatBaht(owed(bill.orders))}</span></button>}
              {orders.length > 0 && <ul className="space-y-3">{orders.map((o) => <Waiting key={o.id} order={o} />)}</ul>}
              <TableEditor table={table} thumbs={thumbs} onChange={edit} />
            </>
          ) : (
            <>
              <UnpaidList tablesOnly />
              <TableButtons view={view} pressed onTap={go} />
              <p className="text-stone-600">{tables.length === 0 ? 'เพิ่มแล้วจะเลือกโต๊ะได้ตอนขายแบบทานที่ร้าน และเลขโต๊ะจะขึ้นในคิว' : 'แตะโต๊ะเพื่อแก้ ลากโต๊ะบนภาพเพื่อย้ายที่'}</p>
            </>
          )}
        </div>
        <footer className="m-3 mt-0 space-y-3 rounded-[1.6rem] bg-brand-soft p-3">
          {tables.length > 0 && <button className="btn-dark min-h-14 w-full" onClick={() => { leave(); setQr(true); }}>{table ? 'QR ของโต๊ะนี้' : 'QR ให้ลูกค้าสั่ง'}</button>}
          {table ? (
            <>
              <div className="flex items-center justify-between">
                <span className="pl-1 font-semibold">ที่นั่ง</span>
                <div className="flex items-center gap-1 rounded-full bg-white p-1">
                  <button className="grid size-12 place-items-center rounded-full bg-ink text-white disabled:bg-stone-200 disabled:text-stone-500" aria-label="ลดที่นั่ง" disabled={table.seats <= 1} onClick={() => edit({ ...table, seats: table.seats - 1 })}><Icon name="minus" className="size-5" /></button>
                  <span data-testid="seats" className="min-w-10 text-center text-xl font-bold tabular-nums">{table.seats}</span>
                  <button className="grid size-12 place-items-center rounded-full bg-ink text-white disabled:bg-stone-200 disabled:text-stone-500" aria-label="เพิ่มที่นั่ง" disabled={table.seats >= TABLE_KINDS[table.kind].max} onClick={() => edit({ ...table, seats: table.seats + 1 })}><Icon name="plus" className="size-5" /></button>
                </div>
              </div>
              {orders.length > 0 || bill ? <p className="text-sm text-stone-600">โต๊ะนี้มีออเดอร์ที่ยัง{orders.length > 0 ? 'ทำไม่เสร็จ' : 'ไม่จ่าย'} จึงยังลบไม่ได้</p>
                : <button className={`${deleting ? 'btn-danger' : 'btn-soft text-red-700'} min-h-14 w-full`} onClick={() => { if (!deleting) return setDeleting(true); remove(table); setDeleting(false); setSelected(null); }}>{deleting ? 'ยืนยันลบ' : 'ลบโต๊ะ'}</button>}
            </>
          ) : (
            <button className="btn-main min-h-14 w-full" disabled={tables.length >= MAX_TABLES} onClick={() => setSelected(addTable())}><Icon name="plus" className="size-5" />{tables.length >= MAX_TABLES ? `ครบ ${MAX_TABLES} โต๊ะแล้ว` : 'เพิ่มโต๊ะ'}</button>
          )}
        </footer>
      </section>
      {settling && bill && <SettleDialog title={`เช็คบิล${bill.title}`} orders={bill.orders} onClose={() => setSettling(false)} />}
      {qr && <QrDialog tables={tables} first={selected} settings={catalog.settings} onClose={() => setQr(false)} />}
    </div>
  );
}

function Waiting({ order: o }: { order: Order }) {
  return (
    <li className="space-y-2 rounded-[1.25rem] bg-brand-soft p-3">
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
  );
}
