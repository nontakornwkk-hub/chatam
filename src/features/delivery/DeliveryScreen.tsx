import { useLiveQuery } from 'dexie-react-hooks';
import { lazy, type ReactNode, Suspense, useState } from 'react';
import type { Catalog } from '../../domain/api';
import { isStop, type Round, type RoundState, type Stop } from '../../domain/delivery';
import { formatBaht } from '../../domain/money';
import { useCatalog } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { db } from '../../local/db';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { CancelDialog } from '../queue/CancelDialog';
import { moveToRound, saveMap, setDelivery } from './actions';
import { EmptyMap } from './EmptyMap';
import { RiderView, wasRiding } from './RiderView';
import { RoundPanel } from './RoundPanel';
import { RoundPicker } from './RoundPicker';
import { RoundsDialog } from './RoundsDialog';
import { itemsOf, StopCard } from './StopCard';
import { blockOf, type Rounds, useRounds } from './use-rounds';

const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));
const isNarrow = () => window.matchMedia?.('(max-width: 1023px)').matches ?? false;

type Props = { header?: ReactNode; onSell: () => void };
export function DeliveryScreen({ header, onSell }: Props) {
  const catalog = useCatalog();
  return catalog ? <Delivery catalog={catalog} header={header} onSell={onSell} /> : header;
}

const STATE: Record<RoundState, { label: string; tone: string }> = {
  out: { label: 'กำลังส่ง', tone: 'bg-brand-tint' }, open: { label: 'รับออเดอร์', tone: 'bg-sky' }, back: { label: 'กลับแล้ว', tone: 'bg-mint' },
};

/** รอบที่น่าจะต้องทำต่อ: ที่กำลังส่ง ที่มีของรอ แล้วจึงรอบถัดไป */
function nextRound(r: Rounds): Round | undefined {
  const open = r.rounds.filter((x) => x.state === 'open');
  return r.rounds.find((x) => x.state === 'out') ?? open.find((x) => x.stops.length > 0) ?? open.find((x) => blockOf(r, x) === null) ?? r.rounds.at(-1);
}

/** รอบวันนี้อยู่ซ้าย จุดส่งอยู่ขวา จอแคบจุดส่งเปิดเต็มจอ และเปิดเองเมื่อกำลังส่ง */
function Delivery({ catalog, header, onSell }: Props & { catalog: Catalog }) {
  const r = useRounds(catalog);
  const offline = useConnection() === 'offline';
  const orders = useLiveQuery(() => db.orders.toArray()) ?? [];
  const [pickedDepart, setPicked] = useState<string | null>(null);
  const [opened, setOpened] = useState<boolean | null>(null);
  const [dialog, setDialog] = useState<'rules' | 'add' | 'shop' | 'empty' | null>(null);
  const [riding, setRiding] = useState<boolean | null>(null);
  const [resume] = useState(wasRiding);
  const [moving, setMoving] = useState<Stop | null>(null);
  const [cancelling, setCancelling] = useState<Stop | null>(null);
  const picked = r.rounds.find((x) => x.depart === pickedDepart) ?? nextRound(r);
  const open = opened ?? picked?.state === 'out';
  // บนมือถือที่กำลังส่ง เปิดหน้าคนส่งให้เลย
  const ride = riding ?? (picked?.state === 'out' && (resume || isNarrow()));
  const show = (depart: string) => { setPicked(depart); setOpened(true); };
  const returned = new Set(r.rounds.filter((x) => x.state === 'back').map((x) => x.depart));
  // รอบที่เลือกอยู่ก่อน ถ้าไม่มีบ้านให้ส่งจึงดูรอบอื่น
  const openMap = () => {
    const toShow = [picked, ...r.rounds.filter((x) => x.state === 'out'), ...r.rounds].find((x) => x && x.state !== 'back' && x.stops.length > 0);
    if (!toShow) return setDialog('empty');
    setPicked(toShow.depart);
    setRiding(true);
  };
  const problems = orders.filter(isStop).filter(({ delivery: d }) => d.status === 'failed' || (d.status === 'pending' && (d.day < r.day || (d.day === r.day && returned.has(d.depart)))));

  return (
    <div className="flex h-full gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {header}
        <div className="flex shrink-0 flex-wrap gap-2">
          <button className="btn-main" onClick={openMap}><Icon name="navigate" className="size-5" />แผนที่</button>
          <button className="btn-dark" onClick={() => setDialog('add')}><Icon name="plus" className="size-5" />เพิ่มรอบวันนี้</button>
          <button className="btn-soft" onClick={() => setDialog('rules')}>ตั้งรอบส่ง</button>
          <button className="btn-soft" onClick={() => setDialog('shop')}>ตำแหน่งร้าน</button>
        </div>
        {offline && <p role="status" className="shrink-0 rounded-2xl bg-amber-200 px-4 py-3 text-center font-semibold">ไม่มีเน็ต ยังกดส่งแล้วหรือส่งไม่ได้ได้ ระบบจะส่งข้อมูลเองเมื่อเน็ตกลับมา</p>}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
          {problems.length > 0 && (
            <section aria-label="ปัญหาการส่ง" className="space-y-2.5 rounded-[1.75rem] bg-butter p-3">
              <h2 className="px-1 text-lg font-semibold">ต้องจัดการ {problems.length} บิล</h2>
              <div className="grid gap-2.5 xl:grid-cols-2">
                {problems.map((s) => (
                  <StopCard key={s.id} stop={s} noLink={s.delivery.day < r.day} note={`รอบ ${s.delivery.depart}${s.delivery.day < r.day ? ` วันที่ ${new Date(s.delivery.day).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : ''}`}
                    onCancel={() => setCancelling(s)} onMove={() => setMoving(s)} onDelivered={() => void setDelivery(s.id, 'delivered')} />
                ))}
              </div>
            </section>
          )}
          {r.rounds.length === 0 ? <Empty onSetUp={() => setDialog('rules')} /> : (
            <section aria-label="รอบส่งวันนี้" className="card space-y-2.5 p-2.5">
              {r.rounds.map((x) => <RoundCard key={x.depart} round={x} rounds={r} current={x === picked} onPick={() => show(x.depart)} />)}
            </section>
          )}
        </div>
      </div>
      {picked && (
        <section aria-label="จุดส่งของรอบ" className={`side-panel side-width flex shrink-0 flex-col max-lg:fixed max-lg:inset-0 max-lg:z-10 max-lg:w-full max-lg:border-0 lg:rounded-[2rem] ${open ? '' : 'max-lg:hidden'}`}>
          <RoundPanel key={picked.depart} round={picked} day={r.day} onMove={setMoving} onSell={onSell} onBack={() => setOpened(false)}
            onRide={() => { setPicked(picked.depart); setRiding(true); }} onLeft={() => { if (isNarrow()) setRiding(true); }} />
        </section>
      )}
      {ride && picked && picked.stops.length > 0 && picked.state !== 'back' && <RiderView key={`rider ${picked.depart}`} round={picked} day={r.day} shop={catalog.settings.map?.shop ?? null} onClose={() => { setRiding(false); if (picked.state === 'out') setPicked(null); }} />}
      {dialog === 'rules' && <RoundsDialog rules={r.rules} onClose={() => setDialog(null)} />}
      {dialog === 'empty' && <EmptyMap shop={catalog.settings.map?.shop ?? null} onSetShop={() => setDialog('shop')} onSell={onSell} onClose={() => setDialog(null)} />}
      {dialog === 'shop' && <Suspense><PinPicker title="ตำแหน่งร้าน" confirm="บันทึกตำแหน่งร้าน" spot={catalog.settings.map?.shop ?? null} shop={null} onSave={(shop) => saveMap({ shop })} onClose={() => setDialog(null)} /></Suspense>}
      {dialog === 'add' && <Dialog title="เพิ่มรอบวันนี้" onClose={() => setDialog(null)}><RoundPicker addOnly rounds={r} value="" onChange={(depart) => { setPicked(depart); setDialog(null); }} /></Dialog>}
      {moving && (
        <Dialog title={`ย้าย ${moving.queueNo} ไปรอบไหน`} onClose={() => setMoving(null)}>
          <RoundPicker rounds={r} value={moving.delivery.day === r.day ? moving.delivery.depart : ''} onChange={(depart) => { void moveToRound(moving.id, { day: r.day, depart }); setMoving(null); }} />
        </Dialog>
      )}
      {cancelling && <CancelDialog order={cancelling} onClose={() => setCancelling(null)} />}
    </div>
  );
}

function RoundCard({ round, rounds, current, onPick }: { round: Round; rounds: Rounds; current: boolean; onPick: () => void }) {
  const { stops, state, depart } = round;
  const block = blockOf(rounds, round);
  const label = block === 'full' ? 'เต็มแล้ว' : block === 'past' ? 'เลยเวลาแล้ว' : STATE[state].label;
  const ready = stops.filter((s) => s.status === 'done').length;
  const sent = stops.filter((s) => s.delivery.status === 'delivered').length;
  const progress = stops.length === 0 ? 'ไม่มีออเดอร์' : state === 'open' ? `ทำเสร็จ ${ready}/${stops.length}` : `ส่งแล้ว ${sent}/${stops.length}`;
  return (
    <button aria-label={`รอบ ${depart} ${label} ${progress}`} aria-current={current} onClick={onPick}
      className={`block w-full rounded-[1.5rem] border-2 border-transparent p-3.5 text-left active:brightness-95 lg:aria-current:border-ink ${block === 'past' ? 'bg-white' : STATE[state].tone}`}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-2xl font-bold tabular-nums">{depart}</span>
        <span className="rounded-lg bg-white px-2.5 py-0.5 text-sm font-semibold">{label}</span>
        <span className="ml-auto">{progress}</span>
      </span>
      {stops.length > 0 && (
        <span className="mt-3 block space-y-1.5">
          {stops.map((s) => (
            <span key={s.id} className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2">
              <span className="w-14 shrink-0 font-bold">{s.queueNo || 'รอเลข'}</span>
              <span className="min-w-0 flex-1 leading-snug"><span className="block truncate">{itemsOf(s)}</span><span className="block truncate text-sm text-stone-600">{s.delivery.address}</span></span>
              <span className="shrink-0 font-semibold tabular-nums">฿{formatBaht(s.total)}</span>
            </span>
          ))}
        </span>
      )}
    </button>
  );
}

function Empty({ onSetUp }: { onSetUp: () => void }) {
  return (
    <div className="card flex h-full min-h-80 flex-col items-center justify-center gap-2 p-8 text-center">
      <span className="mb-2 grid size-20 place-items-center rounded-full bg-white"><Icon name="delivery" className="size-10" /></span>
      <p className="text-xl font-bold">ยังไม่มีรอบส่ง</p>
      <p className="text-stone-600">ตั้งเวลาที่ออกส่งเป็นประจำครั้งเดียว รอบจะขึ้นให้ทุกวัน</p>
      <button className="btn-main mt-3 min-h-14 px-8 text-lg" onClick={onSetUp}>ตั้งเวลาส่ง</button>
    </div>
  );
}
