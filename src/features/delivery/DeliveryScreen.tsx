import { useLiveQuery } from 'dexie-react-hooks';
import { lazy, type ReactNode, Suspense, useEffect, useMemo, useState } from 'react';
import type { Catalog } from '../../domain/api';
import { type DeliveryRules, isStop, type Round, runsOn, type Spot, type Stop } from '../../domain/delivery';
import { rideText } from '../../domain/route';
import { useCatalog } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { db } from '../../local/db';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { CancelDialog } from '../queue/CancelDialog';
import { moveToRound, saveMap, setDelivery } from './actions';
import { orderOnce } from './auto-order';
import { DeliverySettings } from './DeliverySettings';
import { RiderView, wasRiding } from './RiderView';
import { nextRound, progressOf, RoundChooser } from './RoundChooser';
import { RoundPanel } from './RoundPanel';
import { RoundPicker } from './RoundPicker';
import { nameOf, StopInfo, StopMenu, type StopMenuKind, StopTools } from './StopCard';
import { type RoundRoute, useRoundRoute } from './use-round-way';
import { useRounds } from './use-rounds';

const PinPicker = lazy(() => import('../../map/PinPicker').then((m) => ({ default: m.PinPicker })));
const RoundMap = lazy(() => import('../../map/RoundMap').then((m) => ({ default: m.RoundMap })));
const isNarrow = () => window.matchMedia?.('(max-width: 1023px)').matches ?? false;

type Props = { header?: ReactNode; onSell: () => void };
export function DeliveryScreen({ header, onSell }: Props) {
  const catalog = useCatalog();
  return catalog ? <Delivery catalog={catalog} header={header} onSell={onSell} /> : header;
}

/** แผนที่เป็นหลัก รายการของรอบอยู่ขวา จอแคบอยู่ใต้แผนที่ และเปิดหน้าคนส่งเต็มจอเองเมื่อกำลังส่ง */
function Delivery({ catalog, header, onSell }: Props & { catalog: Catalog }) {
  const r = useRounds(catalog);
  const offline = useConnection() === 'offline';
  const orders = useLiveQuery(() => db.orders.toArray()) ?? [];
  const shop = catalog.settings.map?.shop ?? null;
  const [pickedDepart, setPicked] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'rounds' | 'settings' | 'shop' | 'problems' | null>(null);
  const [riding, setRiding] = useState<boolean | null>(null);
  const [resume] = useState(wasRiding);
  const [moving, setMoving] = useState<Stop | null>(null);
  const [menu, setMenu] = useState<{ id: string; kind: StopMenuKind } | null>(null);
  const [cancelling, setCancelling] = useState<Stop | null>(null);
  const picked = r.rounds.find((x) => x.depart === pickedDepart) ?? nextRound(r);
  const out = picked?.state === 'out';
  const ride = out && (riding ?? (resume || isNarrow()));
  const route = useRoundRoute(ride ? undefined : picked, null, shop);
  useEffect(() => { if (picked?.state === 'open') orderOnce(r.day, picked, shop); }, [picked, r.day, shop]);

  const stateOf = (depart: string) => r.rounds.find((x) => x.depart === depart)?.state;
  // จุดของรอบที่กำลังส่งจัดการได้ในรายการอยู่แล้ว
  const problems = orders.filter(isStop).filter(({ delivery: d }) => {
    const old = d.day < r.day;
    const state = d.day === r.day ? stateOf(d.depart) : undefined;
    return d.status === 'failed' ? old || state !== 'out' : d.status === 'pending' && (old || state === 'back');
  });
  const menuStop = problems.find((s) => s.id === menu?.id);
  const alert = problems.length > 0 && (
    <button className="flex min-h-14 w-full items-center gap-3 rounded-[1.4rem] bg-butter px-4 text-left font-semibold active:brightness-95" onClick={() => setDialog('problems')}>ต้องจัดการ {problems.length} บิล<Icon name="down" className="ml-auto size-5 -rotate-90" /></button>
  );

  return (
    <div className="flex h-full flex-col gap-3">
      {header}
      <div className="flex shrink-0 gap-2">
        <button aria-label={picked ? `เลือกรอบ ตอนนี้ ${picked.depart} ${progressOf(picked)}` : 'เลือกรอบ'} className="flex min-h-12 min-w-0 items-center gap-2 rounded-[1.25rem] bg-panel px-5 active:bg-stone-300 max-md:flex-1" onClick={() => setDialog('rounds')}>
          {picked ? <><span className="text-xl font-bold tabular-nums">{picked.depart}</span><span className="truncate">· {progressOf(picked)}</span></> : <span className="font-semibold">ยังไม่มีรอบวันนี้</span>}
          <Icon name="down" className="size-5 max-md:ml-auto" />
        </button>
        <button className="btn-soft ml-auto shrink-0 px-4" aria-label="ตั้งค่าส่ง" onClick={() => setDialog('settings')}><Icon name="settings" className="size-5" />ตั้งค่า</button>
      </div>
      {offline && <p role="status" className="shrink-0 rounded-2xl bg-amber-200 px-4 py-3 text-center font-semibold">ไม่มีเน็ต ยังกดส่งแล้วหรือส่งไม่ได้ได้ ระบบจะส่งข้อมูลเองเมื่อเน็ตกลับมา</p>}
      <div className="flex min-h-0 flex-1 gap-3 max-lg:flex-col max-lg:overflow-y-auto">
        <div className="relative shrink-0 overflow-hidden rounded-[1.75rem] bg-panel max-lg:h-56 lg:min-w-0 lg:flex-1 lg:shrink">
          {!ride && <Overview key={picked?.depart} round={picked} shop={shop} route={route} />}
          {!shop && <button className="btn-dark absolute top-3 left-3 shadow-md" onClick={() => setDialog('shop')}><Icon name="locate" className="size-5" />ตั้งตำแหน่งร้าน</button>}
        </div>
        <section aria-label="จุดส่งของรอบ" className="side-panel side-width flex shrink-0 flex-col rounded-[1.75rem] max-lg:w-full max-lg:overflow-visible lg:rounded-[2rem]">
          {picked ? <RoundPanel key={picked.depart} round={picked} day={r.day} rules={r.rules} route={route} problems={alert} onMove={setMoving} onSell={onSell} onLeft={() => setRiding(null)} onRide={() => { setPicked(picked.depart); setRiding(true); }} />
            : <div className="p-3">{alert}<Empty rules={r.rules} day={r.day} onSetUp={() => setDialog('settings')} onAdd={() => setDialog('rounds')} /></div>}
        </section>
      </div>
      {ride && picked && picked.stops.length > 0 && <RiderView key={`rider ${picked.depart}`} round={picked} day={r.day} shop={shop} onClose={() => { setRiding(false); setPicked(picked.depart); }} onBack={() => { setRiding(null); setPicked(null); }} />}
      {dialog === 'rounds' && <RoundChooser rounds={r} picked={picked} onPick={(depart) => { setPicked(depart); setRiding(null); setDialog(null); }} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <DeliverySettings rules={r.rules} shop={shop} onClose={() => setDialog(null)} />}
      {dialog === 'shop' && <Suspense><PinPicker title="ตำแหน่งร้าน" confirm="บันทึกตำแหน่งร้าน" spot={shop} shop={null} onSave={(s) => saveMap({ shop: s })} onClose={() => setDialog(null)} /></Suspense>}
      {dialog === 'problems' && problems.length > 0 && (
        <Dialog title={`ต้องจัดการ ${problems.length} บิล`} onClose={() => setDialog(null)}>
          <div className="space-y-3">
            {problems.map((s) => (
              <article key={s.id} aria-label={`จุดส่ง ${nameOf(s)}`} className="rounded-[1.4rem] border border-stone-200 p-3">
                <p className="mb-1 text-sm text-stone-600">รอบ {s.delivery.depart}{s.delivery.day < r.day && ` วันที่ ${new Date(s.delivery.day).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'UTC' })}`}{s.delivery.status === 'pending' && ' · ยังไม่ได้ส่ง'}</p>
                <StopInfo stop={s} rules={r.rules} />
                <StopTools stop={s} noLink={s.delivery.day < r.day} onOpen={(kind) => setMenu({ id: s.id, kind })} />
                <button className="btn-dark mt-2 w-full" aria-label={`ย้ายรอบ ${nameOf(s)}`} onClick={() => setMoving(s)}>ส่งรอบอื่น</button>
              </article>
            ))}
          </div>
        </Dialog>
      )}
      {menu && menuStop && (
        <StopMenu stop={menuStop} kind={menu.kind} onOpen={(kind) => setMenu(kind && { id: menu.id, kind })} more={[
          { label: 'ส่งแล้ว', icon: 'check', run: () => void setDelivery(menuStop.id, 'delivered') },
          { label: 'ยกเลิกบิล', icon: 'close', danger: true, run: () => setCancelling(menuStop) },
        ]} />
      )}
      {moving && (
        <Dialog title={`ย้าย ${moving.queueNo} ไปรอบไหน`} onClose={() => setMoving(null)}>
          <RoundPicker rounds={r} value={moving.delivery.day === r.day ? moving.delivery.depart : ''} onChange={(depart) => { void moveToRound(moving.id, { day: r.day, depart }); setMoving(null); }} />
        </Dialog>
      )}
      {cancelling && <CancelDialog order={cancelling} onClose={() => setCancelling(null)} />}
    </div>
  );
}

/** ทั้งรอบบนแผนที่ ระหว่างส่งเน้นจุดถัดไป */
function Overview({ round, shop, route }: { round: Round | undefined; shop: Spot | null; route: RoundRoute }) {
  const stops = round?.stops;
  const pinned = useMemo(() => (stops ?? []).flatMap((s, i) => (s.delivery.pin ? [{ id: s.id, number: i + 1, name: nameOf(s), at: s.delivery.pin, status: s.delivery.status }] : [])), [stops]);
  const next = round?.state === 'out' ? stops!.find((s) => s.delivery.status === 'pending') : undefined;
  const first = next ?? (round?.state === 'open' ? stops!.find((s) => s.delivery.pin) : undefined);
  const leg = first?.delivery.pin && route.parts[0];
  const frame = [route.from, ...(next?.delivery.pin ? [next.delivery.pin] : pinned.map((p) => p.at))].filter((s) => s !== null);
  return <Suspense><RoundMap shop={shop} me={null} stops={pinned} nextId={next?.id ?? null} label={leg ? { id: first.id, text: rideText(leg, route.rough) } : null} paths={route.paths} frame={frame} heading={null} turn={null} inset /></Suspense>;
}

function Empty({ rules, day, onSetUp, onAdd }: { rules: DeliveryRules; day: string; onSetUp: () => void; onAdd: () => void }) {
  const off = rules.times.length > 0 && !runsOn(rules, day);
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <span className="mb-2 grid size-20 place-items-center rounded-full bg-panel"><Icon name="delivery" className="size-10" /></span>
      <p className="text-xl font-bold">{off ? 'วันนี้ไม่ใช่วันส่ง' : 'ยังไม่มีรอบส่ง'}</p>
      <p className="text-stone-600">{off ? 'ถ้าจะส่งวันนี้ เพิ่มรอบเฉพาะวันนี้ได้' : 'ตั้งเวลาที่ออกส่งเป็นประจำครั้งเดียว รอบจะขึ้นให้เอง'}</p>
      <button className="btn-main mt-3 min-h-14 px-8 text-lg" onClick={off ? onAdd : onSetUp}>{off ? 'เพิ่มรอบวันนี้' : 'ตั้งเวลาส่ง'}</button>
    </div>
  );
}
