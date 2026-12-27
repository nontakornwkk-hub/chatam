import { useCallback, useEffect, useState } from 'react';
import { getBackend } from '../../backend';
import type { Settings } from '../../domain/api';
import { businessDay } from '../../domain/business-day';
import { formatBaht } from '../../domain/money';
import { type Order, owed, PAY_NAMES, paidParts, type PaidParts } from '../../domain/order';
import { tableLabel } from '../../domain/table';
import { db } from '../../local/db';
import { flush } from '../../local/sync';
import { Tile } from '../../ui/Tile';
import { Receipt } from '../sell/Receipt';
import { setStatus } from './actions';
import { CancelDialog } from './CancelDialog';

const STATUS = {
  waiting: { label: 'รอทำ', style: 'bg-white' },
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

const clock = (at: string) => new Date(at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });

/** รายการบิลซ้าย ใบเสร็จขวา จอแคบใบเสร็จเปิดเต็มจอเมื่อแตะบิล */
export function OrderHistory({ settings }: { settings: Settings }) {
  const [data, setData] = useState<{ orders: Order[]; complete: boolean } | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const load = useCallback(async () => setData(await loadDay(businessDay(new Date(), settings.dayCutoff))), [settings.dayCutoff]);
  useEffect(() => void load(), [load]);

  if (!data) return <p role="status" className="p-8 text-center">กำลังโหลดบิล…</p>;
  const { orders, complete } = data;
  const picked = orders.find((o) => o.id === pickedId) ?? orders[0];
  const sold = orders.filter((o) => o.status !== 'cancelled');
  const sum = (rows: Order[]) => formatBaht(rows.reduce((s, o) => s + o.total, 0));
  const cancelled = orders.length - sold.length;
  const paid = sold.filter((o) => !o.unpaid);
  const due = owed(orders);
  const by = (way: keyof PaidParts) => paid.reduce((s, o) => s + paidParts(o)[way], 0);
  const waiting = [due > 0 && `ยังไม่จ่าย ฿${formatBaht(due)}`, by('credit') > 0 && `ติดหนี้ ฿${formatBaht(by('credit'))}`].filter(Boolean).join(' · ');

  return (
    <div className="flex h-full gap-3">
      <div className="min-w-0 flex-1 space-y-3 overflow-y-auto">
        {!complete && <p role="status" className="rounded-2xl bg-amber-200 px-4 py-3 font-semibold">ไม่มีการเชื่อมต่อ แสดงเฉพาะบิลที่อยู่ในเครื่องนี้</p>}
        {orders.length === 0 ? <p className="card p-8 text-center text-stone-600">วันนี้ยังไม่มีบิล</p> : (
          <>
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
              <Tile tone="mint" name="ขายแล้ว" value={`${sold.length} บิล`} note={cancelled > 0 ? `ยกเลิก ${cancelled} บิล` : undefined} />
              <Tile tone="orange" name="ยอดรวม" value={`฿${sum(paid)}`} note={waiting ? waiting : cancelled > 0 ? 'ไม่รวมบิลที่ยกเลิก' : undefined} />
              <Tile tone="butter" name="เงินสด" value={`฿${formatBaht(by('cash'))}`} />
              <Tile tone="sky" name="พร้อมเพย์" value={`฿${formatBaht(by('promptpay'))}`} />
            </div>
            <ul className="card divide-y divide-stone-200 overflow-hidden">
              {orders.map((o) => (
                <li key={o.id}>
                  <button aria-label={`ดูบิล ${o.queueNo || 'รอเลขคิว'} ${formatBaht(o.total)} บาท ${STATUS[o.status].label}`} aria-current={o === picked} onClick={() => { setPickedId(o.id); setOpen(true); }}
                    className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left -outline-offset-2 active:bg-stone-200 lg:aria-current:bg-brand-tint">
                    <span className="w-18 shrink-0 text-lg font-bold">{o.queueNo || 'รอเลข'}</span>
                    <span className="min-w-0 flex-1 leading-snug"><span className="block font-medium">{clock(o.createdAt)} · {o.unpaid ? 'ยังไม่จ่าย' : PAY_NAMES[o.payMethod]}{o.table && ` · ${tableLabel(o.table)}`}</span><span className="block truncate text-sm text-stone-600">{o.lines.map((l) => `${l.name} x${l.qty}`).join(', ')}</span></span>
                    <span className={`shrink-0 rounded-lg px-2.5 py-0.5 text-sm font-semibold ${STATUS[o.status].style}`}>{STATUS[o.status].label}</span>
                    <span className={`w-18 shrink-0 text-right text-lg font-semibold tabular-nums ${o.status === 'cancelled' ? 'text-stone-600 line-through' : ''}`}>{formatBaht(o.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {picked && (
        <section aria-label="รายละเอียดบิล" className={`side-panel side-width flex shrink-0 flex-col max-lg:fixed max-lg:inset-0 max-lg:z-10 max-lg:w-full max-lg:border-0 lg:rounded-[2rem] ${open ? '' : 'max-lg:hidden'}`}>
          <div className="flex min-h-16 items-center gap-3 bg-brand px-5 max-lg:px-3">
            <button className="btn-soft lg:hidden" onClick={() => setOpen(false)}>กลับ</button>
            <h2 className="text-xl font-semibold">รายละเอียดบิล</h2>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3"><Receipt order={picked} shopName={settings.shopName} /></div>
          {picked.status !== 'cancelled' && (
            <div className="flex gap-2 p-3 pt-0">
              <button className="btn-soft min-h-14 flex-1 px-2 text-red-700" onClick={() => setCancelling(picked)}>ยกเลิกบิล</button>
              {picked.status === 'done' && <button className="btn-dark min-h-14 flex-1 px-2" onClick={() => void setStatus(picked, 'waiting').then(load)}>กลับเข้าคิว</button>}
            </div>
          )}
        </section>
      )}
      {cancelling && <CancelDialog order={cancelling} onClose={() => setCancelling(null)} onCancelled={() => void load()} />}
    </div>
  );
}
