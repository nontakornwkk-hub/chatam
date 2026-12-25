import { useCallback, useEffect, useRef, useState } from 'react';
import type { LineCustomer } from '../domain/line';
import type { AskKind } from '../domain/shop';
import type { CustomerOrder, ShopMenu, TableView } from '../domain/table-order';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { problemOf, shopCall } from './api';
import { AccountButton } from './Home';
import { LineButton } from './LineButton';
import { Withdraw } from './OrdersPage';
import { clock } from './time';
import { type Slip, Transfer } from './Transfer';
import { Pill, Price, Problem, RoundButton } from './ui';

const POLL_MS = 5000;
/** ทั้งโต๊ะเห็นยอดเดียวกัน ถามใหม่เองเพราะเพื่อนร่วมโต๊ะอาจสั่งเพิ่ม */
export function useTable(code: string, recent: () => string[], on: boolean) {
  const [view, setView] = useState<TableView | null>(null);
  const refresh = useCallback(async () => { if (on) setView(await shopCall<TableView>('table', { code, ids: recent().slice(-20) })); }, [code, recent, on]);
  useEffect(() => {
    const look = () => { if (!document.hidden) void refresh().catch(() => {}); };
    look();
    const timer = setInterval(look, POLL_MS);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [refresh]);
  return { view, refresh };
}

const LOOKS: Record<CustomerOrder['state'], { tone: string; name: string; text: (o: CustomerOrder) => string }> = {
  checking: { tone: 'bg-brand-tint', name: 'รอร้านรับ', text: () => 'ส่งถึงร้านแล้ว' },
  making: { tone: 'bg-butter', name: 'กำลังทำ', text: () => 'ส่งเข้าครัวแล้ว' },
  done: { tone: 'bg-mint', name: 'เสิร์ฟแล้ว', text: (o) => (o.doneAt ? `เสิร์ฟเมื่อ ${clock(o.doneAt)}` : '') },
  cancelled: { tone: 'bg-red-100', name: 'ร้านยกเลิก', text: () => 'ไม่คิดเงิน' },
  declined: { tone: 'bg-red-100', name: 'ร้านไม่รับ', text: (o) => o.reason ?? 'ไม่คิดเงิน' },
  withdrawn: { tone: 'bg-panel', name: 'ยกเลิกแล้ว', text: () => 'ไม่คิดเงิน' },
  expired: { tone: 'bg-panel', name: 'หมดเวลา', text: () => 'สั่งใหม่ได้เลย' },
};

type Props = { code: string; menu: ShopMenu; me: LineCustomer | null; since: number; view: TableView | null; refresh: () => Promise<void>; onStart: () => void; onOrders: () => void; onAccount: () => void };
export function TablePage({ code, menu, me, since, view, refresh, onStart, onOrders, onAccount }: Props) {
  const [paying, setPaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const orders = view?.orders ?? [];
  const active = orders.filter((o) => o.state === 'checking' || o.state === 'making');
  const total = view?.total ?? 0;
  const asked = (kind: AskKind) => view?.asks.includes(kind) ?? false;
  const ask = async (kind: AskKind, done: string) => {
    setBusy(true);
    setMessage(null);
    try { await shopCall('ask', { code, id: crypto.randomUUID(), kind }); setMessage({ ok: true, text: done }); } catch (e) { setMessage({ ok: false, text: problemOf(e) }); }
    await refresh().catch(() => {});
    setBusy(false);
  };
  const wide = 'btn min-h-13 rounded-full px-3 text-base';
  return (
    <main className="h-full overflow-y-auto px-4 pb-8 [scrollbar-width:none]">
      <header className="flex items-center gap-3 py-3">
        {menu.login ? <AccountButton me={me} onClick={onAccount} /> : <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-ink text-lg font-bold text-white">{menu.shopName.match(/[ก-ฮA-Za-z0-9]/)?.[0]}</span>}
        <h1 className="min-w-0 flex-1 truncate text-center text-xl font-bold">{menu.shopName}</h1>
        <RoundButton icon="bell" label="สถานะออเดอร์" count={active.length} onClick={onOrders} />
      </header>
      <div className="space-y-3">
        <section className="rounded-[2rem] bg-brand-tint p-5">
          <p className="text-stone-800">คุณกำลังสั่งอาหารที่</p>
          <h2 className="text-5xl leading-snug font-bold wrap-break-word">โต๊ะ {menu.table}</h2>
          <p className="mt-2 flex flex-wrap gap-1.5"><Pill className="bg-ink text-white">ทานที่ร้าน</Pill>{menu.seats > 0 && <Pill className="bg-white font-normal">{menu.seats} ที่นั่ง</Pill>}<Pill className="bg-white font-normal">สแกนเมื่อ {clock(since)}</Pill></p>
        </section>
        {!menu.open && <p role="status" className="rounded-2xl bg-amber-200 px-4 py-3 text-center font-semibold">ร้านพักรับออเดอร์จากมือถืออยู่ สั่งที่เคาน์เตอร์ได้</p>}
        <button type="button" className="btn-dark min-h-14 w-full rounded-full text-lg" onClick={onStart}>{!menu.open ? 'ดูเมนู' : orders.length > 0 ? 'สั่งอาหารเพิ่ม' : 'เริ่มสั่งอาหาร'}<Icon name="next" className="size-5" /></button>
        {orders.length > 0 && (
          <section aria-label="ที่สั่งไปแล้ว" className="space-y-3 pt-1">
            <div className="flex items-baseline justify-between px-0.5"><h2 className="text-lg font-semibold">ที่สั่งไปแล้ว</h2><p className="text-sm text-stone-600">{orders.length} ครั้ง</p></div>
            {orders.map((o, i) => <OrderCard key={o.id} order={o} no={orders.length - i} refresh={refresh} />)}
            {active[0]?.line && <LineButton line={active[0].line} code={active[0].id} when="ทำเสร็จ" />}
          </section>
        )}
        <section aria-label="ยอดรวมโต๊ะนี้" className="rounded-[1.75rem] bg-panel p-4">
          <p className="flex items-center justify-between gap-3"><span>ยอดรวมโต๊ะนี้</span><b className="text-xl"><Price v={total} /></b></p>
          <p className="mt-1.5 text-sm text-stone-600">{view && view.earned > 0 ? `แต้มสมาชิก +${view.earned} เมื่อชำระแล้ว · ` : ''}{total > 0 ? 'เลือกวิธีชำระตอนเช็คบิล' : 'จ่ายทีเดียวตอนเช็คบิล ยอดขึ้นเมื่อร้านรับออเดอร์แล้ว'}</p>
        </section>
        {view?.refused && !asked('slip') && <Problem>ร้านยังไม่เห็นยอดโอนจากสลิปล่าสุด แจ้งพนักงานหรือส่งสลิปอีกครั้ง</Problem>}
        {asked('slip') && <p role="status" className="rounded-2xl bg-butter p-3 text-center font-semibold">ส่งสลิปแล้ว รอร้านตรวจสอบ</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={`${wide} border border-stone-300 bg-white`} disabled={busy || asked('staff')} onClick={() => void ask('staff', 'เรียกแล้ว พนักงานกำลังมา')}>{asked('staff') ? 'เรียกแล้ว' : 'เรียกพนักงาน'}</button>
          <button type="button" className={`${wide} border border-stone-300 bg-white`} disabled={busy || total === 0 || asked('bill')} onClick={() => void ask('bill', 'แจ้งร้านแล้ว รอเช็คบิลที่โต๊ะได้เลย')}>{asked('bill') ? 'ขอแล้ว' : 'ขอเช็คบิล'}</button>
          <button type="button" className={`${wide} bg-panel`} disabled={busy || total === 0 || asked('counter')} onClick={() => void ask('counter', `แจ้งร้านแล้ว ไปที่เคาน์เตอร์ บอกว่าโต๊ะ ${menu.table}`)}>{asked('counter') ? 'แจ้งแล้ว' : 'จ่ายที่เคาน์เตอร์'}</button>
          <button type="button" className={`${wide} bg-brand active:bg-brand-press`} disabled={busy || !view?.payload || asked('slip')} onClick={() => { setMessage(null); setPaying(true); }}>โอนและส่งสลิป</button>
        </div>
        {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-2xl p-3 text-center font-semibold ${message.ok ? 'bg-mint' : 'bg-red-100 text-red-900'}`}>{message.text}</p>}
      </div>
      {paying && view?.payload && <PayDialog code={code} menu={menu} view={view} refresh={refresh} onClose={() => setPaying(false)} />}
    </main>
  );
}

function OrderCard({ order: o, no, refresh }: { order: CustomerOrder; no: number; refresh: () => Promise<void> }) {
  const look = LOOKS[o.state];
  const items = o.lines.map((l) => `${l.name} ×${l.qty}${l.options.length ? ` (${l.options.map((x) => x.name).join(' · ')})` : ''}`).join(' · ');
  return (
    <article aria-label={`ครั้งที่ ${no}`} className={`space-y-2 rounded-[1.75rem] p-4 ${look.tone}`}>
      <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">ครั้งที่ {no} · {clock(o.createdAt)}</h3><Pill>{o.paid && o.state !== 'cancelled' ? 'จ่ายแล้ว' : look.name}</Pill></div>
      <p className="wrap-break-word text-stone-800">{items}</p>
      <p className="flex items-center justify-between gap-3"><span className="text-sm text-stone-700">{look.text(o)}{o.queueNo && ` · คิว ${o.queueNo}`}</span><b><Price v={o.total} /></b></p>
      <Withdraw order={o} refresh={refresh} />
    </article>
  );
}

/** ยอดตอนเปิดหน้านี้คงไว้จนส่งเสร็จ เพื่อนสั่งเพิ่มระหว่างโอนไม่ทำให้ QR เปลี่ยน */
function PayDialog({ code, menu, view, refresh, onClose }: { code: string; menu: ShopMenu; view: TableView; refresh: () => Promise<void>; onClose: () => void }) {
  const [due] = useState(() => ({ total: view.total, payload: view.payload!, bills: view.orders.filter((o) => !o.paid && (o.state === 'making' || o.state === 'done')).map((o) => o.id) }));
  const [slip, setSlip] = useState<Slip | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useRef<string>(undefined);
  const send = async () => {
    setBusy(true);
    setError(null);
    id.current ??= crypto.randomUUID();
    try {
      await shopCall('ask', { code, id: id.current, kind: 'slip', bills: due.bills, slip: slip!.data });
      await refresh().catch(() => {});
      onClose();
    } catch (e) {
      setError(problemOf(e));
      setBusy(false);
    }
  };
  return (
    <Dialog sheet title={`จ่ายบิลโต๊ะ ${menu.table}`} onClose={() => { if (!busy) onClose(); }}>
      <div className="space-y-3">
        <Transfer total={due.total} payload={due.payload} shopName={menu.shopName} slip={slip} disabled={busy} onSlip={setSlip} />
        {error && <Problem>{error}</Problem>}
        <button type="button" className="btn-main min-h-14 w-full text-lg" disabled={!slip || busy} onClick={() => void send()}>{busy ? 'กำลังส่ง…' : slip ? 'ส่งสลิปให้ร้าน' : 'แนบสลิปก่อนส่ง'}</button>
      </div>
    </Dialog>
  );
}
