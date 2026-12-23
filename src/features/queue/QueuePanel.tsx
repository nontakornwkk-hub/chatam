import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import type { Order } from '../../domain/order';
import { useCatalog } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { db } from '../../local/db';
import { setStatus } from './actions';
import { CancelDialog } from './CancelDialog';
import { OrderCard } from './OrderCard';

const UNDO_MS = 30 * 60000;

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function QueuePanel({ wide }: { wide?: boolean }) {
  const settings = useCatalog()?.settings;
  const connection = useConnection();
  const orders = useLiveQuery(() => db.orders.orderBy('createdAt').toArray());
  const now = useNow();
  const [cancelling, setCancelling] = useState<Order | null>(null);
  if (!orders || !settings) return null;

  const waiting = orders.filter((o) => o.status === 'waiting');
  const lastDone = orders
    .filter((o) => o.status === 'done' && o.doneAt && now.getTime() - Date.parse(o.doneAt) < UNDO_MS)
    .sort((a, b) => b.doneAt!.localeCompare(a.doneAt!))[0];

  return (
    <section aria-label="คิว" className={`flex h-full flex-col ${wide ? '' : 'card overflow-hidden rounded-[2rem]'}`}>
      {!wide && <h2 className="flex min-h-16 items-center justify-between px-5 text-xl font-bold">คิว <span className="rounded-full bg-brand px-3 text-lg">{waiting.length}</span></h2>}
      {connection === 'offline' && <p role="status" className={`mb-3 rounded-2xl bg-amber-200 p-2 ${wide ? '' : 'mx-3'} text-center font-semibold`}>ขาดการเชื่อมต่อ คิวจากเครื่องอื่นอาจยังไม่ขึ้น</p>}
      <div className={`min-h-0 flex-1 overflow-y-auto ${wide ? 'grid auto-rows-min grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-3' : 'space-y-3 px-3 pb-3'}`}>
        {waiting.length === 0 && <p className="p-8 text-center text-stone-600">ไม่มีออเดอร์ค้าง</p>}
        {waiting.map((o) => (
          <OrderCard key={o.id} order={o} now={now} warnMin={settings.warnMin} lateMin={settings.lateMin} onDone={() => void setStatus(o, 'done')} onCancel={() => setCancelling(o)} />
        ))}
      </div>
      {lastDone && (
        <div className={`flex items-center justify-between gap-2 border-t border-stone-200 bg-white p-2 pl-4 ${wide ? 'mt-3 rounded-full' : ''}`}>
          <span><strong>{lastDone.queueNo}</strong> เสร็จแล้ว</span>
          <button className="btn-soft" aria-label={`ย้อนกลับ ${lastDone.queueNo}`} onClick={() => void setStatus(lastDone, 'waiting')}>ย้อนกลับ</button>
        </div>
      )}
      {cancelling && <CancelDialog order={cancelling} onClose={() => setCancelling(null)} />}
    </section>
  );
}
