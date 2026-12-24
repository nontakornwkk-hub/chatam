import { useCallback, useEffect, useState } from 'react';
import { getBackend } from '../../backend';
import type { Settings } from '../../domain/api';
import { businessDay } from '../../domain/business-day';
import { formatBaht } from '../../domain/money';
import type { Order } from '../../domain/order';
import { db } from '../../local/db';
import { flush } from '../../local/sync';
import { Dialog } from '../../ui/Dialog';
import { Receipt } from '../sell/Receipt';
import { setStatus } from './actions';
import { CancelDialog } from './CancelDialog';

const STATUS = {
  waiting: { label: 'รอทำ', style: 'bg-brand-tint' },
  done: { label: 'เสร็จแล้ว', style: 'bg-emerald-100 text-emerald-900' },
  cancelled: { label: 'ยกเลิกแล้ว', style: 'bg-red-100 text-red-800' },
};

/** บิลของวันนี้จากเซิร์ฟเวอร์ โดยให้งานที่ยังไม่ส่งในเครื่องมาก่อน */
async function loadDay(day: string): Promise<{ orders: Order[]; complete: boolean }> {
  const merge = async (remote: Order[]) => {
    const unsent = new Set((await db.outbox.toArray()).map((r) => r.orderId));
    const local = (await db.orders.toArray()).filter((o) => o.businessDay === day);
    const byId = new Map(remote.map((o) => [o.id, o]));
    for (const o of local) if (!byId.has(o.id) || unsent.has(o.id)) byId.set(o.id, o);
    return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  };
  try {
    await flush(getBackend());
    return { orders: await merge(await getBackend().call<Order[]>('list_orders', { day })), complete: true };
  } catch {
    return { orders: await merge([]), complete: false };
  }
}

export function OrderHistory({ settings }: { settings: Settings }) {
  const [data, setData] = useState<{ orders: Order[]; complete: boolean } | null>(null);
  const [shown, setShown] = useState<Order | null>(null);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const load = useCallback(async () => setData(await loadDay(businessDay(new Date(), settings.dayCutoff))), [settings.dayCutoff]);
  useEffect(() => void load(), [load]);

  if (!data) return <p role="status" className="p-8 text-center">กำลังโหลดบิล…</p>;
  return (
    <div className="h-full overflow-y-auto">
      {!data.complete && <p role="status" className="mb-3 rounded-xl bg-amber-200 p-3 font-semibold">ไม่มีการเชื่อมต่อ แสดงเฉพาะบิลที่อยู่ในเครื่องนี้</p>}
      {data.orders.length === 0 && <p className="p-8 text-center text-stone-600">วันนี้ยังไม่มีบิล</p>}
      {data.orders.length > 0 && <ul className="card divide-y divide-stone-100 px-2">
        {data.orders.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center gap-2 p-3">
            <div className="min-w-40 flex-1">
              <p className="text-lg"><strong>{o.queueNo || 'รอเลขคิว'}</strong> · {formatBaht(o.total)} บาท <span className={`ml-1 inline-block rounded-full px-3 py-0.5 text-sm font-semibold ${STATUS[o.status].style}`}>{STATUS[o.status].label}</span></p>
              <p className="text-stone-600">
                {new Date(o.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })} · {o.payMethod === 'cash' ? 'เงินสด' : 'พร้อมเพย์'}
                {o.cancelReason && ` (${o.cancelReason})`}
              </p>
            </div>
            <button className="btn-soft" onClick={() => setShown(o)}>ใบเสร็จ</button>
            {o.status === 'done' && <button className="btn-soft" onClick={() => void setStatus(o, 'waiting').then(load)}>กลับเข้าคิว</button>}
            {o.status !== 'cancelled' && <button className="btn-soft text-red-700" onClick={() => setCancelling(o)}>ยกเลิก</button>}
          </li>
        ))}
      </ul>}
      {shown && <Dialog title={`คิว ${shown.queueNo}`} onClose={() => setShown(null)}><Receipt order={shown} shopName={settings.shopName} /></Dialog>}
      {cancelling && <CancelDialog order={cancelling} onClose={() => setCancelling(null)} onCancelled={() => void load()} />}
    </div>
  );
}
