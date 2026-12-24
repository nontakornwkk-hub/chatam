import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useState } from 'react';
import type { Order } from '../../domain/order';
import { useCatalog } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { db } from '../../local/db';
import { Icon } from '../../ui/Icon';
import { TablesView } from '../tables/TablesView';
import { setStatus, setTable } from './actions';
import { CancelDialog } from './CancelDialog';
import { OrderCard } from './OrderCard';
import { OrderHistory } from './OrderHistory';
import { PrepPanel } from './PrepPanel';

const UNDO_MS = 30 * 60000;
const UNDO_COUNT = 3;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** จอกว้างแบ่งสองฝั่งเหมือนหน้าขาย จอแคบเรียงเป็น ต้องทำรวม การ์ด แล้วเสร็จล่าสุด */
export function QueueScreen({ header, onSell }: { header?: ReactNode; onSell: () => void }) {
  const catalog = useCatalog();
  const settings = catalog?.settings;
  const connection = useConnection();
  const orders = useLiveQuery(() => db.orders.orderBy('createdAt').toArray());
  const now = useNow();
  const [view, setView] = useState<'waiting' | 'day'>('waiting');
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [moving, setMoving] = useState<Order | null>(null);
  if (!orders || !settings) return header;

  const waiting = orders.filter((o) => o.status === 'waiting');
  const recent = orders
    .filter((o) => o.status === 'done' && o.doneAt && now.getTime() - Date.parse(o.doneAt) < UNDO_MS)
    .sort((a, b) => b.doneAt!.localeCompare(a.doneAt!))
    .slice(0, UNDO_COUNT);

  return (
    <div className="flex h-full flex-col gap-3 max-lg:overflow-y-auto lg:flex-row">
      <div className="min-w-0 flex-1 flex-col gap-3 max-lg:contents lg:flex">
        {header}
        <div className="flex shrink-0 gap-2">
          <button className="chip" aria-pressed={view === 'waiting'} onClick={() => setView('waiting')}>รอทำ {waiting.length}</button>
          <button className="chip" aria-pressed={view === 'day'} onClick={() => setView('day')}>บิลวันนี้</button>
        </div>
        {view === 'day' ? <div className="min-h-0 flex-1"><OrderHistory settings={settings} /></div> : (
          <>
            {connection === 'offline' && <p role="status" className="shrink-0 rounded-2xl bg-amber-200 px-4 py-3 text-center font-semibold">ขาดการเชื่อมต่อ คิวจากเครื่องอื่นอาจยังไม่ขึ้น</p>}
            <section aria-label="คิว" className="shrink-0 max-lg:order-2 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {waiting.length === 0 ? <Empty onSell={onSell} /> : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(min(17rem,100%),1fr))] gap-2.5 rounded-[1.75rem] bg-panel p-2.5">
                  {waiting.map((o) => (
                    <OrderCard key={o.id} order={o} now={now} warnMin={settings.warnMin} lateMin={settings.lateMin} onDone={() => void setStatus(o, 'done')} onCancel={() => setCancelling(o)} onTable={catalog.tables?.length ? () => setMoving(o) : undefined} />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
      {view === 'waiting' && <PrepPanel waiting={waiting} recent={recent} now={now} onUndo={(o) => void setStatus(o, 'waiting')} />}
      {moving && <TablesView catalog={catalog} pick={{ title: `โต๊ะของคิว ${moving.queueNo || 'รอเลข'}`, current: moving.table ?? null, onPick: (t) => { void setTable(moving, t); setMoving(null); } }} onClose={() => setMoving(null)} />}
      {cancelling && <CancelDialog order={cancelling} onClose={() => setCancelling(null)} />}
    </div>
  );
}

function Empty({ onSell }: { onSell: () => void }) {
  return (
    <div className="card flex h-full min-h-80 flex-col items-center justify-center gap-2 p-8 text-center">
      <span className="mb-2 grid size-20 place-items-center rounded-full bg-white"><Icon name="menu" className="size-10" /></span>
      <p className="text-xl font-bold">ไม่มีออเดอร์ค้าง</p>
      <p className="text-stone-600">เมื่อรับเงินแล้ว ออเดอร์จะขึ้นที่นี่เอง</p>
      <button className="btn-main mt-3 min-h-14 px-8 text-lg" onClick={onSell}>ไปหน้าขาย</button>
    </div>
  );
}
