import { useState } from 'react';
import { getBackend, RejectedError } from '../../backend';
import { formatBaht } from '../../domain/money';
import type { PayMethod } from '../../domain/order';
import type { TableOrder } from '../../domain/table-order';
import { tableLabel } from '../../domain/table';
import { deviceId } from '../../local/db';
import { refreshQueue } from '../../local/sync';
import { LineAvatar } from '../members/parts';
import { refreshTableOrders, useTableOrders } from '../../local/table-orders';
import { Dialog } from '../../ui/Dialog';
import { ReasonForm } from '../../ui/ReasonForm';
import { needsOwner, useAlarms } from './use-alarms';

const stage = (o: TableOrder) => (o.payMethod === 'cash' ? 'รอรับเงินสด' : o.claimed ? 'แจ้งว่าโอนแล้ว' : 'รอลูกค้าโอน');

/** แถบออเดอร์จากลูกค้า อยู่บนสุดของทุกแท็บ เพราะลูกค้ารออยู่ */
export function TableOrders() {
  const orders = useTableOrders();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = orders.find((o) => o.id === openId);
  useAlarms(orders, open !== undefined);
  if (orders.length === 0) return null;
  return (
    <section aria-label="ออเดอร์จากลูกค้า" className="flex shrink-0 gap-2 overflow-x-auto p-0.5">
      {[...orders].sort((a, b) => +needsOwner(b) - +needsOwner(a)).map((o) => (
        <button key={o.id} className={`${needsOwner(o) ? 'btn-main' : 'btn-soft'} min-h-14 shrink-0`} onClick={() => setOpenId(o.id)}>
          <b className="text-lg">{tableLabel(o.table)}</b><span>{formatBaht(o.total)} บาท</span><span className="font-medium">{stage(o)}</span>
        </button>
      ))}
      {open && <Review key={open.id} order={open} onClose={() => setOpenId(null)} />}
    </section>
  );
}

function Review({ order: o, onClose }: { order: TableOrder; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: string, args: object) => {
    setBusy(true);
    setError(null);
    try {
      await getBackend().call(fn, { id: o.id, ...args });
      onClose();
      await Promise.all([refreshTableOrders(getBackend()), refreshQueue(getBackend())]).catch(console.error);
    } catch (e) {
      setError(e instanceof RejectedError ? 'ลูกค้ายกเลิกออเดอร์นี้ หรือเครื่องอื่นจัดการไปแล้ว' : 'ยังบันทึกไม่ได้ เช็กเน็ตแล้วกดอีกครั้ง ออเดอร์จะไม่ซ้ำ');
      setBusy(false);
      void refreshTableOrders(getBackend()).catch(() => {});
    }
  };
  const accept = async (payMethod: PayMethod) => run('accept_table_order', { payMethod, deviceId: await deviceId() });
  const cash = o.payMethod === 'cash';
  return (
    <Dialog title={`${tableLabel(o.table)} · ${stage(o)}`} onClose={onClose}>
      {declining ? (
        <ReasonForm legend="บอกลูกค้าว่า" reasons={['ยังไม่ได้รับเงิน', 'ของหมด', 'ร้านปิดแล้ว']} submit="ไม่รับออเดอร์นี้" onSubmit={(reason) => { if (!busy) void run('decline_table_order', { reason }); }}>
          {o.claimed && <p className="rounded-2xl bg-amber-100 p-3 font-semibold text-amber-950">ลูกค้าแจ้งว่าโอนแล้ว ถ้าเงินเข้าแล้วต้องคืนเงินเอง</p>}
          {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
        </ReasonForm>
      ) : (
        <div className="space-y-4">
          {o.customer && (
            <div className={`flex items-center gap-3 rounded-2xl p-3 ${o.customer.waiting ? 'bg-butter' : 'bg-panel'}`}>
              <LineAvatar name={o.customer.name} picture={o.customer.picture} className="size-12 bg-brand-tint text-xl" />
              <p className="min-w-0"><span className="block truncate font-semibold">{o.customer.name}</span><span className="block text-sm text-stone-600">{o.customer.waiting ? 'ขอผูกกับสมาชิกเดิม ยืนยันในแท็บสมาชิก' : 'ล็อกอินด้วย LINE'}</span></p>
            </div>
          )}
          <p className="rounded-3xl bg-brand-soft p-4 text-center text-3xl font-bold">{formatBaht(o.total)} บาท</p>
          <ul className="space-y-2">
            {o.lines.map((l) => (
              <li key={l.id} className="flex gap-2">
                <span className="grid h-8 min-w-8 shrink-0 place-items-center rounded-xl bg-brand-tint px-1.5 font-bold">{l.qty}</span>
                <p className="min-w-0 pt-0.5 font-semibold">{l.name}
                  {l.options.length > 0 && <span className="block text-sm font-normal text-stone-700">{l.options.map((x) => x.name).join(', ')}</span>}
                  {l.note && <span className="block text-sm text-amber-900">“{l.note}”</span>}
                </p>
              </li>
            ))}
          </ul>
          {o.note && <p className="rounded-xl bg-amber-100 px-3 py-2 font-semibold text-amber-950">{o.note}</p>}
          {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
          {!cash && <p className="text-center">เช็กเงินเข้าในแอปธนาคารก่อนกดยืนยัน</p>}
          <button className="btn-main min-h-14 w-full text-xl" disabled={busy} onClick={() => void accept(o.payMethod)}>{cash ? 'รับเงินสดแล้ว' : 'ได้รับเงินแล้ว'}</button>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-soft" disabled={busy} onClick={() => void accept(cash ? 'promptpay' : 'cash')}>{cash ? 'ลูกค้าโอนแทน' : 'รับเงินสดแทน'}</button>
            <button className="btn-soft text-red-700" disabled={busy} onClick={() => setDeclining(true)}>ไม่รับออเดอร์</button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
