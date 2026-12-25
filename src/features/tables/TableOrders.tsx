import { useState } from 'react';
import { getBackend, RejectedError } from '../../backend';
import { formatPhone } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import { ASK_NAMES, type TableAsk } from '../../domain/shop';
import type { TableOrder } from '../../domain/table-order';
import { tableLabel } from '../../domain/table';
import { deviceId } from '../../local/db';
import { refreshTableOrders, useIncoming } from '../../local/table-orders';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { ReasonForm } from '../../ui/ReasonForm';
import { LineAvatar } from '../members/parts';
import { roundText } from '../queue/round-text';
import { refreshAll, SettleDialog } from './SettleDialog';
import { SlipPhoto } from './SlipPhoto';
import { useUnpaid } from './unpaid';
import { useAlarms } from './use-alarms';

const titleOf = (o: TableOrder) => (o.kind === 'table' ? tableLabel(o.table) : o.kind === 'pickup' ? 'มารับเอง' : 'จัดส่ง');
const stage = (o: TableOrder) => (o.claimed ? 'แนบสลิปแล้ว' : o.kind === 'table' ? 'จ่ายตอนเช็คบิล' : o.total === 0 ? 'ไม่มียอดจ่าย' : 'จ่ายตอนรับ');

/** แถบออเดอร์และคำขอจากลูกค้า อยู่บนสุดของทุกแท็บ เพราะลูกค้ารออยู่ */
export function TableOrders() {
  const { orders, asks } = useIncoming();
  const unpaid = useUnpaid();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = orders.find((o) => o.id === openId);
  const ask = asks.find((a) => a.id === openId);
  useAlarms([...orders.map((o) => ({ id: o.id, at: o.createdAt, urgent: o.claimed })), ...asks.map((a) => ({ id: a.id, at: a.at, urgent: a.kind === 'slip' }))], !!(open ?? ask));
  if (orders.length + asks.length === 0) return null;
  return (
    <section aria-label="ออเดอร์จากลูกค้า" className="flex shrink-0 gap-2 overflow-x-auto p-0.5">
      {asks.map((a) => (
        <button key={a.id} className="btn-dark min-h-14 shrink-0" onClick={() => setOpenId(a.id)}><Icon name="bell" className="size-5" /><b className="text-lg">{tableLabel(a.table)}</b><span className="font-medium">{ASK_NAMES[a.kind]}</span>{a.kind === 'slip' && <span>{formatBaht(a.total)} บาท</span>}</button>
      ))}
      {orders.map((o) => (
        <button key={o.id} className="btn-main min-h-14 shrink-0" onClick={() => setOpenId(o.id)}>
          <b className="text-lg">{titleOf(o)}</b>{o.slot && <span>{roundText(o.slot.at)}</span>}<span>{formatBaht(o.total)} บาท</span><span className="font-medium">{stage(o)}</span>
        </button>
      ))}
      {open && <Review key={open.id} order={open} onClose={() => setOpenId(null)} />}
      {ask && (ask.kind === 'staff' ? <Staff key={ask.id} ask={ask} onClose={() => setOpenId(null)} />
        : <SettleDialog key={ask.id} title={tableLabel(ask.table)} ask={ask} orders={unpaid.find((g) => g.tableId === ask.table.id)?.orders ?? []} onClose={() => setOpenId(null)} />)}
    </section>
  );
}

function Staff({ ask, onClose }: { ask: TableAsk; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const done = async () => {
    setBusy(true);
    try { await getBackend().call('close_table_ask', { id: ask.id }); onClose(); } catch { setError(true); setBusy(false); }
    await refreshAll();
  };
  return (
    <Dialog title={`${tableLabel(ask.table)} เรียกพนักงาน`} onClose={onClose}>
      {error && <p role="alert" className="mb-3 rounded-2xl bg-red-100 p-3 font-semibold text-red-900">ยังบันทึกไม่ได้ เช็กเน็ตแล้วกดอีกครั้ง</p>}
      <button className="btn-main min-h-14 w-full text-lg" disabled={busy} onClick={() => void done()}>ไปที่โต๊ะแล้ว</button>
    </Dialog>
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
      await refreshAll();
    } catch (e) {
      setError(e instanceof RejectedError ? 'ลูกค้ายกเลิกออเดอร์นี้ หรือเครื่องอื่นจัดการไปแล้ว' : 'ยังบันทึกไม่ได้ เช็กเน็ตแล้วกดอีกครั้ง ออเดอร์จะไม่ซ้ำ');
      setBusy(false);
      void refreshTableOrders(getBackend()).catch(() => {});
    }
  };
  const c = o.contact;
  return (
    <Dialog title={`${titleOf(o)} · ${stage(o)}`} onClose={onClose}>
      {declining ? (
        <ReasonForm legend="บอกลูกค้าว่า" reasons={[...(o.claimed ? ['ยังไม่ได้รับเงิน'] : []), 'ของหมด', 'ร้านปิดแล้ว', ...(o.kind === 'delivery' ? ['ส่งไปไม่ถึง'] : [])]} submit="ไม่รับออเดอร์นี้" onSubmit={(reason) => { if (!busy) void run('decline_table_order', { reason }); }}>
          {o.claimed && <p className="rounded-2xl bg-amber-100 p-3 font-semibold text-amber-950">ลูกค้าแนบสลิปแล้ว ถ้าเงินเข้าแล้วต้องคืนเงินเอง</p>}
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
          {o.kind !== 'table' && c && (
            <div className="rounded-2xl bg-sky p-3 leading-snug">
              {o.slot && <p className="text-xl font-bold">{o.kind === 'pickup' ? 'มารับ' : 'ออกส่ง'} {roundText(o.slot.at)}</p>}
              <p className="flex items-center justify-between gap-3"><span className="min-w-0 wrap-break-word">{c.name}</span>{c.phone && <a className="flex min-h-11 shrink-0 items-center gap-1.5 font-semibold underline" href={`tel:${c.phone}`}><Icon name="phone" className="size-5" />{formatPhone(c.phone)}</a>}</p>
              {o.kind === 'delivery' && <p className="wrap-break-word">{c.address}{c.note && ` (${c.note})`}{c.meters ? ` · ${(c.meters / 1000).toFixed(1)} กม.` : ''}{!c.pin && ' · ยังไม่ได้ปักหมุด'}</p>}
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
          {(o.discount > 0 || o.fee > 0) && <p className="text-stone-700">{[o.discount > 0 && `ลด ${formatBaht(o.discount)} บาท${o.promo ? ` โค้ด ${o.promo}` : ''}${o.pointsUsed ? ` ใช้ ${o.pointsUsed} แต้ม` : ''}`, o.fee > 0 && `ค่าส่ง ${formatBaht(o.fee)} บาท`].filter(Boolean).join(' · ')}</p>}
          {o.note && <p className="rounded-xl bg-amber-100 px-3 py-2 font-semibold text-amber-950">{o.note}</p>}
          {o.claimed && <><SlipPhoto id={o.id} /><p className="text-center">เช็กเงินเข้าในแอปธนาคารก่อนกดยืนยัน</p></>}
          {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
          <button className="btn-main min-h-14 w-full text-xl" disabled={busy} onClick={() => void deviceId().then((id) => run('accept_table_order', { deviceId: id }))}>{o.claimed ? 'ได้รับเงินแล้ว รับออเดอร์' : 'รับออเดอร์'}</button>
          <button className="btn-soft w-full text-red-700" disabled={busy} onClick={() => setDeclining(true)}>ไม่รับออเดอร์</button>
        </div>
      )}
    </Dialog>
  );
}
