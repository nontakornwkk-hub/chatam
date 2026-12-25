import { useState } from 'react';
import { getBackend, RejectedError } from '../../backend';
import { formatBaht } from '../../domain/money';
import { type Order, owed, type PayMethod } from '../../domain/order';
import { isPromptPayId } from '../../domain/promptpay';
import { ASK_NAMES, type TableAsk } from '../../domain/shop';
import { useCatalog } from '../../local/catalog';
import { refreshQueue } from '../../local/sync';
import { refreshTableOrders } from '../../local/table-orders';
import { Dialog } from '../../ui/Dialog';
import { Cash, PromptPay } from '../sell/PaymentSheet';
import { SlipPhoto } from './SlipPhoto';

export const refreshAll = () => Promise.all([refreshTableOrders(getBackend()), refreshQueue(getBackend())]).catch(console.error);
const OFFLINE = 'ยังบันทึกไม่ได้ เช็กเน็ตแล้วกดอีกครั้ง เงินจะไม่ถูกนับซ้ำ';

type Props = { title: string; orders: Order[]; /** คำขอที่เปิดมาจากแถบบน */ ask?: TableAsk; onClose: () => void };
/** รับเงินของบิลที่เข้าคิวไปก่อน ทั้งโต๊ะหรือบิลเดียว */
export function SettleDialog({ title, orders, ask, onClose }: Props) {
  const promptpayId = useCatalog()?.settings.promptpayId ?? '';
  const canTransfer = isPromptPayId(promptpayId);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slip = ask?.kind === 'slip' ? ask : null;
  const bills = slip ? orders.filter((o) => slip.bills.includes(o.id)) : orders;
  const total = slip ? slip.total : owed(orders);
  const run = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await getBackend().call(fn, args);
      onClose();
    } catch (e) {
      setError(e instanceof RejectedError ? 'บิลเพิ่งเปลี่ยน อาจจ่ายไปแล้วหรือมีบิลที่ยกเลิก ดูยอดใหม่แล้วกดอีกครั้ง' : OFFLINE);
      setBusy(false);
    }
    await refreshAll();
  };
  const settle = (payMethod: PayMethod) => void run('settle_bills', { ids: slip ? slip.bills : orders.map((o) => o.id), payMethod, total, ...(slip && { ask: slip.id }) });
  const close = (refused = false) => void run('close_table_ask', { id: ask!.id, refused });
  return (
    <Dialog title={ask ? `${title} · ${ASK_NAMES[ask.kind]}` : title} onClose={onClose}>
      <div className="space-y-4">
        {slip && <SlipPhoto id={slip.id} />}
        <p className="rounded-3xl bg-brand-soft p-4 text-center text-3xl font-bold">{formatBaht(total)} บาท</p>
        {bills.length > 0 && (
          <ul className="divide-y divide-stone-200 rounded-2xl bg-panel px-4">
            {bills.map((o) => (
              <li key={o.id} className="flex gap-3 py-2.5 leading-snug"><b className="w-14 shrink-0">{o.queueNo || 'รอเลข'}</b><span className="min-w-0 flex-1 wrap-break-word">{o.lines.map((l) => `${l.name} x${l.qty}`).join(', ')}{o.status === 'waiting' && <span className="block text-sm text-stone-600">ยังทำไม่เสร็จ</span>}</span><span className="shrink-0 font-semibold tabular-nums">{formatBaht(o.total)}</span></li>
            ))}
          </ul>
        )}
        {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
        {slip ? (
          <>
            <p className="text-center">เช็กเงินเข้าในแอปธนาคารก่อนกดยืนยัน</p>
            <button className="btn-main min-h-14 w-full text-xl" disabled={busy} onClick={() => settle('promptpay')}>ได้รับเงินแล้ว</button>
            <button className="btn-soft w-full text-red-700" disabled={busy} onClick={() => close(true)}>ยังไม่เห็นเงินเข้า ให้ลูกค้าส่งใหม่</button>
          </>
        ) : total === 0 ? <p className="text-center text-stone-600">โต๊ะนี้ไม่มียอดค้างแล้ว</p> : (
          <>
            {canTransfer && <div className="grid grid-cols-2 gap-2">{([['cash', 'เงินสด'], ['promptpay', 'พร้อมเพย์']] as const).map(([m, name]) => <button key={m} type="button" className="chip" aria-pressed={method === m} onClick={() => setMethod(m)}>{name}</button>)}</div>}
            {canTransfer && method === 'promptpay' ? <PromptPay id={promptpayId} total={total} busy={busy} onPay={() => settle('promptpay')} /> : <Cash key={total} total={total} busy={busy} onPay={() => settle('cash')} />}
          </>
        )}
        {ask && !slip && <button className="btn-soft w-full" disabled={busy} onClick={() => close()}>รับทราบแล้ว ยังไม่รับเงิน</button>}
      </div>
    </Dialog>
  );
}
