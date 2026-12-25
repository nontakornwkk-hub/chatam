import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { lineTotal } from '../domain/cart';
import { type DeliveryView, trackPath } from '../domain/delivery';
import { type CustomerOrder, isActive, type ShopMenu } from '../domain/table-order';
import { Icon } from '../ui/Icon';
import { MenuArt } from '../ui/MenuArt';
import { Steps } from '../ui/Steps';
import { problemOf, shopCall } from './api';
import { LineButton } from './LineButton';
import { OldOrders } from './OldOrders';
import { clock, dayName } from './time';
import { Live, lookOf } from './TrackApp';
import { Choice, Page, Pill, Price, Problem } from './ui';

const READY_MS = 2 * 3600_000;
/** ของที่พร้อมรับแล้วยังอยู่หน้านี้สักพัก ลูกค้าจะได้เห็นว่าเสร็จ */
const isCurrent = (o: CustomerOrder) => isActive(o) || (o.kind === 'pickup' && o.state === 'done' && Date.now() - Date.parse(o.doneAt ?? o.createdAt) < READY_MS);
export const newsCount = (orders: CustomerOrder[]) => orders.filter(isCurrent).length;

type Props = { menu: ShopMenu; orders: CustomerOrder[]; signedIn: boolean; refresh: () => Promise<void>; onBack: () => void };
export function OrdersPage({ menu, orders, signedIn, refresh, onBack }: Props) {
  const now = orders.filter(isCurrent);
  const [tab, setTab] = useState<'now' | 'old'>('now');
  return (
    <Page title="สถานะออเดอร์" onBack={onBack}>
      <div className="space-y-3">
        <Choice label="ออเดอร์" value={tab} options={[['now', now.length ? `กำลังดำเนินการ · ${now.length}` : 'กำลังดำเนินการ'], ['old', 'ประวัติ']]} onChange={setTab} />
        {tab === 'old' ? <OldOrders orders={orders.filter((o) => !isCurrent(o))} signedIn={signedIn} /> : (
          <>
            {now.length === 0 && <p role="status" className="p-10 text-center text-stone-600">ไม่มีออเดอร์ที่กำลังทำอยู่</p>}
            {now.map((o) => (o.kind === 'delivery' ? <DeliveryCard key={o.id} order={o} refresh={refresh} /> : <PickupCard key={o.id} order={o} refresh={refresh} />))}
            {now.length > 0 && menu.phone && <a className="btn-soft min-h-14 w-full" href={`tel:${menu.phone}`}><Icon name="phone" />โทรหาร้าน</a>}
          </>
        )}
      </div>
    </Page>
  );
}

function Items({ order: o }: { order: CustomerOrder }) {
  const money = o.paid ? 'ชำระแล้ว' : o.slip ? 'แนบสลิปแล้ว · รอร้านตรวจสอบ' : o.kind === 'table' ? 'จ่ายตอนเช็คบิล' : 'ชำระที่ร้านตอนรับ';
  return (
    <div className="space-y-2 rounded-[1.35rem] bg-white/70 p-3.5">
      <ul className="space-y-1.5">
        {o.lines.map((l) => <li key={l.id} className="flex justify-between gap-3"><span className="min-w-0 wrap-break-word">{[l.name, ...l.options.map((x) => x.name)].join(' · ')} ×{l.qty}{l.note && <span className="block text-sm text-amber-900">“{l.note}”</span>}</span><b className="shrink-0 font-semibold"><Price v={lineTotal(l)} /></b></li>)}
        {o.discount > 0 && <li className="flex justify-between gap-3"><span>ส่วนลด</span><b className="font-semibold">-<Price v={o.discount} /></b></li>}
        {o.fee > 0 && <li className="flex justify-between gap-3"><span>ค่าส่ง</span><b className="font-semibold"><Price v={o.fee} /></b></li>}
      </ul>
      {o.note && <p className="text-sm text-amber-900">“{o.note}”</p>}
      <p className="flex justify-between gap-3 font-bold"><span>ยอดสุทธิ</span><Price v={o.total} /></p>
      <Pill className="bg-ink font-medium text-white">{money}</Pill>
    </div>
  );
}

/** ร้านยังไม่ได้รับ และยังไม่ได้โอนเงิน จึงยกเลิกเองได้ */
export function Withdraw({ order: o, refresh }: { order: CustomerOrder; refresh: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (o.state !== 'checking' || o.slip) return null;
  const run = async () => {
    setBusy(true);
    try { await shopCall('withdraw', { id: o.id }); } catch (e) { setError(problemOf(e)); }
    await refresh().catch(() => {});
    setBusy(false);
  };
  return <>{error && <Problem>{error}</Problem>}<button type="button" className={`${asking ? 'btn-danger' : 'btn bg-white/70 text-red-800'} w-full`} disabled={busy} onClick={() => (asking ? void run() : setAsking(true))}>{asking ? 'ยืนยันยกเลิก' : 'ยกเลิกออเดอร์นี้'}</button></>;
}

const Head = ({ order: o, children }: { order: CustomerOrder; children: ReactNode }) => (
  <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><Pill className="bg-ink text-white">{children}</Pill><span className="text-sm text-stone-700">สั่งเมื่อ {clock(o.createdAt)}</span></p>
);
const slotText = (o: CustomerOrder) => (o.slot ? ` · รอบ ${dayName(o.slot.at) === 'วันนี้' ? '' : `${dayName(o.slot.at)} `}${o.slot.time}` : '');

function PickupCard({ order: o, refresh }: { order: CustomerOrder; refresh: () => Promise<void> }) {
  const done = o.state === 'done';
  const table = o.kind === 'table';
  return (
    <article aria-label={o.queueNo ? `คิว ${o.queueNo}` : 'รอร้านรับ'} className={`relative space-y-3.5 rounded-[2rem] p-4.5 ${done ? 'bg-mint' : 'bg-brand-tint'}`}>
      <Head order={o}>{table ? `โต๊ะ ${o.table}` : `มารับเอง${slotText(o)}`}</Head>
      <MenuArt drink className="absolute top-7 right-3 h-24 max-[359px]:hidden" />
      <div className="flex gap-5 pr-16 leading-tight">
        <p><span className="block text-sm text-stone-700">เลขคิว</span>{' '}<b className="text-4xl">{o.queueNo ?? '—'}</b></p>
        {o.ahead !== null && <p><span className="block text-sm text-stone-700">คิวก่อนหน้าคุณ</span>{' '}<b className="text-3xl">{o.ahead} คิว</b></p>}
      </div>
      <p role="status" className="flex items-center gap-3 rounded-[1.35rem] bg-white p-3.5 leading-snug"><Icon name={done ? 'check' : 'clock'} className="size-6 text-orange-700" />
        <span><b className="block font-semibold">{done ? (table ? 'เสิร์ฟแล้ว' : 'พร้อมรับแล้ว') : o.state === 'checking' ? 'รอร้านกดรับ' : o.readyAt ? `พร้อมรับประมาณ ${clock(o.readyAt)}` : 'กำลังทำ'}</b>
          <span className="block text-sm text-stone-600">{done ? (table ? 'ขอให้อร่อย' : 'บอกเลขคิวที่เคาน์เตอร์ได้เลย') : o.state === 'checking' ? (o.slip ? 'ร้านกำลังตรวจสอบสลิป' : 'เลขคิวจะขึ้นเมื่อร้านรับแล้ว') : o.readyAt ? 'คำนวณจากคิวก่อนหน้าและเวลาทำที่ร้านตั้งไว้' : 'ส่งเข้าครัวแล้ว'}</span></span></p>
      <Steps names={['รับคำสั่งซื้อ', 'ร้านรับงาน', 'กำลังเตรียม', table ? 'เสิร์ฟแล้ว' : 'พร้อมรับ']} at={done ? 3 : o.state === 'making' ? 2 : 0} />
      <Items order={o} />
      {o.line && <LineButton line={o.line} code={o.id} when="ทำเสร็จ" />}
      <Withdraw order={o} refresh={refresh} />
    </article>
  );
}

const TRACK_POLL_MS = 6000;
function useTrack(code: string | null) {
  const [seen, setSeen] = useState<{ view: DeliveryView; at: string } | null>(null);
  const look = useCallback(async () => {
    if (!code) return;
    const view = await shopCall<DeliveryView>('delivery', { code });
    setSeen({ view, at: new Date().toISOString() });
  }, [code]);
  useEffect(() => {
    const tick = () => { if (!document.hidden) void look().catch(() => {}); };
    tick();
    const timer = setInterval(tick, TRACK_POLL_MS);
    return () => clearInterval(timer);
  }, [look]);
  return seen;
}

function DeliveryCard({ order: o, refresh }: { order: CustomerOrder; refresh: () => Promise<void> }) {
  const seen = useTrack(o.track);
  const view = seen?.view;
  const look = view && lookOf(view, view.route);
  const at = !view ? (o.state === 'making' ? 1 : 0) : view.state === 'delivered' ? 3 : view.state === 'out' ? 2 : 1;
  return (
    <article aria-label={o.queueNo ? `จัดส่ง ${o.queueNo}` : 'จัดส่ง รอร้านรับ'} className="space-y-3.5 rounded-[2rem] bg-sky p-4.5">
      <div className="flex items-start justify-between gap-3"><Head order={o}>จัดส่ง{slotText(o)}</Head>{o.queueNo && <b className="shrink-0 text-2xl leading-none">{o.queueNo}</b>}</div>
      <div role="status" className="leading-snug"><p className="text-sm text-stone-700">{look?.text ?? (o.state === 'making' ? 'ร้านรับออเดอร์แล้ว' : 'ร้านกำลังตรวจสอบสลิป')}</p><p className="text-2xl font-bold">{look?.title ?? (o.state === 'making' ? 'กำลังทำ' : 'รอร้านกดรับ')}</p></div>
      {view?.rider && <Live view={view} route={view.route} rider={view.rider} seenAt={seen!.at} />}
      <Steps names={['รับออเดอร์', 'กำลังทำ', 'กำลังจัดส่ง', 'ส่งถึงแล้ว']} at={at} />
      <Items order={o} />
      {o.track && <a className="btn-dark w-full" href={trackPath(o.track)}>เปิดหน้าติดตามเต็มจอ<Icon name="next" className="size-5" /></a>}
      {o.line && <LineButton line={o.line} code={o.id} when="ออกส่ง" />}
      <Withdraw order={o} refresh={refresh} />
    </article>
  );
}
