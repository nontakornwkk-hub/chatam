import { lazy, type ReactNode, Suspense, useEffect, useMemo, useState } from 'react';
import { navigateUrl, positionAbove, type Round, type RoundState, type Spot, type Stop } from '../../domain/delivery';
import { formatPhone } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import { distanceText, type Leg, roughLeft } from '../../domain/route';
import { alongTheWay, goFirst, newPositions } from '../../domain/stop-order';
import { headingOf, type Turn, turnDistance, turnsAhead, turnText } from '../../domain/turn';
import { Dialog } from '../../ui/Dialog';
import { Icon, type IconName } from '../../ui/Icon';
import { SlideButton } from '../../ui/SlideButton';
import { TurnIcon } from '../../ui/TurnIcon';
import { useAwake } from '../../ui/use-awake';
import { useNow } from '../../ui/use-now';
import { moveStop, setDelivery, setRound } from './actions';
import { applyOrder, keepMyOrder, orderOnce } from './auto-order';
import { FailDialog } from './FailDialog';
import { PinButton } from './PinButton';
import { clock, itemsOf } from './StopCard';
import { useMe } from './use-me';
import { isPhone, useShareSpot } from './use-rider';
import { useRoundWay } from './use-round-way';

const RoundMap = lazy(() => import('../../map/RoundMap').then((m) => ({ default: m.RoundMap })));
const RIDING = 'chatam.riding';
/** มือถืออาจโหลดหน้าใหม่ตอนสลับไปแอปนำทาง จึงจำไว้ว่ากำลังส่ง */
export const wasRiding = () => sessionStorage.getItem(RIDING) !== null;

const isSpot = (s: Spot | null | undefined): s is Spot => s != null;
const nameOf = (s: Stop) => s.queueNo || 'รอเลขคิว';

type Props = { round: Round; day: string; shop: Spot | null; onClose: () => void };

/** หน้าคนส่ง แผนที่เต็มจอ งานอยู่แผ่นล่าง ทำทีละขั้นด้วยปุ่มหลักปุ่มเดียว */
export function RiderView({ round, day, shop, onClose }: Props) {
  const { stops, state, depart } = round;
  const out = state === 'out';
  const left = stops.filter((s) => s.delivery.status === 'pending');
  const next = out ? left[0] ?? null : null;
  const { me, denied } = useMe(out && left.length > 0 && isPhone());
  const shared = useShareSpot(me);
  useAwake(out && left.length > 0);
  const [small, setSmall] = useState(false);
  const [listing, setListing] = useState(false);
  const [failing, setFailing] = useState<Stop | null>(null);
  const [settled, setSettled] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (state === 'open') orderOnce(day, round, shop); }, [state, day, round, shop]);
  useEffect(() => {
    if (!out) return;
    sessionStorage.setItem(RIDING, '1');
    return () => sessionStorage.removeItem(RIDING);
  }, [out]);
  useEffect(() => {
    if (!settled) return;
    const timer = setTimeout(() => setSettled(null), 8000);
    return () => clearTimeout(timer);
  }, [settled]);

  // ไม่รู้ตำแหน่งตัวเอง ให้นับจากบ้านที่ส่งล่าสุดหรือร้าน
  const last = stops.filter((s) => s.delivery.settledAt && s.delivery.pin).sort((a, b) => b.delivery.settledAt!.localeCompare(a.delivery.settledAt!))[0]?.delivery.pin;
  const from = me ?? last ?? shop;
  const homes = left.map((s) => s.delivery.pin).filter(isSpot);
  const legs = useRoundWay(from, homes, me !== null);
  const paths = useMemo(() => legs?.map((l) => l.path) ?? [], [legs]);
  const rough = legs === null;
  const parts: Leg[] = legs ?? (from ? homes.map((h, i) => roughLeft(i ? homes[i - 1]! : from, h)) : []);
  const toNext = next?.delivery.pin && parts[0] ? { ...parts[0], rough } : null;

  // ทิศและจุดเลี้ยวมีเฉพาะตอนรู้ตำแหน่งตัวเองและมีเส้นทางจริงไปบ้านถัดไป
  const riding = next?.delivery.pin && me && legs ? legs[0]! : null;
  const heading = riding ? headingOf(riding.path) : null;
  const turns = riding ? turnsAhead(riding) : [];

  const run = async (to: RoundState) => {
    setBusy(true);
    const problem = await setRound(day, depart, to);
    setBusy(false);
    setError(problem);
    setListing(false);
    if (!problem && to === 'back') onClose();
  };
  const settle = (s: Stop, text: string) => { setSettled({ id: s.id, text: `${nameOf(s)} ${text}` }); setError(null); };
  const undo = (id: string) => { void setDelivery(id, 'pending'); setSettled(null); };
  const sort = () => void applyOrder(stops, alongTheWay(from, stops));

  const pinned = stops.flatMap((s, i) => (s.delivery.pin ? [{ id: s.id, number: i + 1, name: nameOf(s), at: s.delivery.pin, status: s.delivery.status }] : []));
  const frame = next ? [me ?? from, next.delivery.pin].filter(isSpot) : [shop, ...pinned.map((p) => p.at)].filter(isSpot);

  const list = (
    <ol aria-label="ลำดับจุดส่ง" className="min-h-0 flex-1 divide-y divide-stone-200 overflow-y-auto px-4">
      {stops.map((s, i) => {
        const pending = s.delivery.status === 'pending';
        return (
          <li key={s.id} aria-label={`จุดที่ ${i + 1} ${nameOf(s)}`} className="flex items-center gap-3 py-2.5">
            <span className={`grid size-10 shrink-0 place-items-center rounded-2xl text-lg font-bold ${s === next ? 'bg-brand' : pending ? 'bg-brand-tint' : s.delivery.status === 'delivered' ? 'bg-mint' : 'bg-red-100'}`}>{pending ? i + 1 : <Icon name={s.delivery.status === 'delivered' ? 'check' : 'close'} className="size-5" />}</span>
            <div className="min-w-0 flex-1 leading-snug">
              <p className="truncate font-semibold">{nameOf(s)} · {s.delivery.name}</p>
              <p className="truncate text-sm text-stone-600">{s.delivery.address}</p>
              {pending ? !s.delivery.pin && <p className="text-sm font-semibold text-amber-900">ยังไม่มีหมุด</p> : <p className="text-sm font-semibold">{s.delivery.status === 'delivered' ? 'ส่งแล้ว' : `ส่งไม่ได้: ${s.delivery.reason}`}</p>}
            </div>
            {pending && !s.delivery.pin && <div className="flex shrink-0"><PinButton stop={s} name={nameOf(s)} /></div>}
            {!out && i > 0 && <button className="btn-soft shrink-0 px-3" aria-label={`เลื่อน ${nameOf(s)} ขึ้น`} onClick={() => { keepMyOrder(day, depart); void moveStop(s.id, positionAbove(stops, i)); }}><Icon name="up" className="size-5" /></button>}
            {out && pending && s !== next && <button className="btn-soft shrink-0 px-3 text-sm" aria-label={`ไป ${nameOf(s)} ก่อน`} onClick={() => { void applyOrder(stops, goFirst(stops, s.id)); setListing(false); }}>ไปก่อน</button>}
            {out && !pending && <button className="btn-soft shrink-0 px-3 text-sm" aria-label={`แก้ผลการส่ง ${nameOf(s)}`} onClick={() => undo(s.id)}>ย้อนกลับ</button>}
          </li>
        );
      })}
    </ol>
  );

  return (
    <Dialog full bleed title={`หน้าคนส่ง รอบ ${depart}`} onClose={onClose}>
      <div className="flex h-full flex-col md:flex-row">
        <div className="relative min-h-0 flex-1">
          <Suspense><RoundMap shop={shop} me={me} stops={pinned} nextId={next?.id ?? null} paths={paths} frame={frame} heading={heading} turn={turns[0] ?? null} /></Suspense>
          <div className="pointer-events-none absolute inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] flex items-start gap-2">
            <button className="btn-soft pointer-events-auto shrink-0 px-3 shadow-md" aria-label="ปิดหน้าคนส่ง" onClick={onClose}><Icon name="close" className="size-5" /></button>
            {riding && next ? <Banner turns={turns} meters={riding.meters} name={nameOf(next)} /> : <p className="rounded-[1.25rem] bg-ink px-4 py-3 font-semibold text-white shadow-md">รอบ {depart}</p>}
          </div>
        </div>
        <section aria-label="งานส่ง" className="relative z-10 -mt-6 flex max-h-[62dvh] shrink-0 flex-col rounded-t-[2rem] bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_24px_rgb(0_0_0/0.14)] md:side-width md:mt-0 md:max-h-none md:rounded-none">
          {out && (
            <div role="img" aria-label={`ส่งไปแล้ว ${stops.length - left.length} จาก ${stops.length} จุด`} className="flex gap-1.5 px-5 pt-4">
              {stops.map((s) => <span key={s.id} className={`h-2 flex-1 rounded-full ${s === next ? 'bg-brand' : s.delivery.status === 'pending' ? 'bg-stone-200' : s.delivery.status === 'delivered' ? 'bg-emerald-700' : 'bg-red-700'}`} />)}
            </div>
          )}
          <p role="status" className="empty:hidden">{settled && <span className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-2xl bg-mint py-1 pr-1 pl-4 font-semibold">{settled.text}<button className="btn-soft px-4" onClick={() => undo(settled.id)}>ย้อนกลับ</button></span>}</p>
          {state === 'open' && <Before stops={stops} from={from} parts={parts} rough={rough} onSort={sort} />}
          {next && !listing && <NextStop stop={next} number={stops.indexOf(next) + 1} total={stops.length} left={toNext} denied={denied} shared={shared} small={small} onSmall={() => setSmall(!small)} />}
          {next && listing && (
            <div className="flex items-center justify-between gap-2 px-5 pt-3 pb-1"><h2 className="text-xl font-bold">เหลือ {left.length} จุด</h2>{homes.length > 1 && <button className="btn-soft px-4" onClick={sort}>เรียงใหม่จากตรงนี้</button>}</div>
          )}
          {out && !next && <Finished stops={stops} shop={shop} />}
          {(state === 'open' || listing || (out && !next)) && list}
          <div className="space-y-2.5 p-4 pt-3">
            {error && <p role="alert" className="rounded-2xl bg-red-100 px-4 py-2.5 font-semibold text-red-900">{error}</p>}
            {state === 'open' && <button className="btn-main min-h-16 w-full text-xl" disabled={busy || stops.some((s) => s.status === 'waiting')} onClick={() => void run('out')}>ออกส่ง {stops.length} จุด</button>}
            {next && !listing && (
              <>
                <SlideButton key={next.id} label={`ส่งแล้ว ${nameOf(next)}`} onDone={() => { void setDelivery(next.id, 'delivered'); settle(next, 'ส่งแล้ว'); }}>เลื่อนเมื่อส่งแล้ว</SlideButton>
                <div className="flex gap-2" hidden={small}>
                  <button className="btn-soft flex-1 px-2 text-red-700" aria-label={`ส่งไม่ได้ ${nameOf(next)}`} onClick={() => setFailing(next)}>ส่งไม่ได้</button>
                  <button className="btn-soft flex-1 px-2" onClick={() => setListing(true)}>ดูทุกจุด</button>
                </div>
              </>
            )}
            {next && listing && (
              <div className="flex gap-2">
                {left.length === stops.length && <button className="btn-soft min-h-14 flex-1 px-2" disabled={busy} onClick={() => void run('open')}>ยังไม่ออก</button>}
                <button className="btn-main min-h-14 flex-1 px-2" onClick={() => setListing(false)}>กลับไปจุดถัดไป</button>
              </div>
            )}
            {out && !next && <button className="btn-main min-h-16 w-full text-xl" disabled={busy} onClick={() => void run('back')}>กลับถึงร้าน</button>}
            {!rough && parts.length > 0 && <p className="text-center text-xs text-stone-600"><a className="underline" href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a></p>}
          </div>
        </section>
      </div>
      {failing && <FailDialog stop={failing} onClose={() => setFailing(null)} onSaved={() => settle(failing, 'บันทึกว่าส่งไม่ได้')} />}
    </Dialog>
  );
}

/** ภาพรวมก่อนออกส่ง */
function Before({ stops, from, parts, rough, onSort }: { stops: Stop[]; from: Spot | null; parts: Leg[]; rough: boolean; onSort: () => void }) {
  const cooking = stops.filter((s) => s.status === 'waiting').length;
  const noPin = stops.filter((s) => !s.delivery.pin).length;
  const sorted = useMemo(() => newPositions(stops, alongTheWay(from, stops)).length === 0, [stops, from]);
  const meters = parts.reduce((n, l) => n + l.meters, 0);
  const minutes = Math.max(1, Math.ceil(parts.reduce((n, l) => n + l.seconds, 0) / 60));
  return (
    <div className="space-y-2 px-5 pt-5 pb-1">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold">{stops.length} จุดในรอบนี้</h2>
          {parts.length > 0 && <p className="text-stone-600">{rough ? 'ราว ' : ''}{(meters / 1000).toFixed(1)} กม. · ขี่ราว {rough ? Math.ceil(minutes / 5) * 5 : minutes} นาที ไม่รวมเวลาหยุดส่ง</p>}
        </div>
        {!sorted && <button className="btn-dark shrink-0 px-4" onClick={onSort}>เรียงตามทาง</button>}
      </div>
      {sorted && stops.length - noPin > 1 && <p className="text-sm font-semibold text-emerald-800">เรียงตามทางให้แล้ว สลับเองได้</p>}
      {!from && <p className="rounded-2xl bg-butter px-3 py-2 text-sm font-semibold">ยังไม่ได้ตั้งตำแหน่งร้าน ตั้งได้ที่ปุ่มตำแหน่งร้านในหน้าจัดส่ง</p>}
      {noPin > 0 && <p className="rounded-2xl bg-butter px-3 py-2 text-sm font-semibold">{noPin} บ้านยังไม่มีหมุด จึงอยู่ท้ายสุด</p>}
      {cooking > 0 && <p className="rounded-2xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950">ยังทำไม่เสร็จ {cooking} บิล กดเสร็จในหน้าคิวก่อนออกส่ง</p>}
    </div>
  );
}

/** บอกเลี้ยวถัดไป และเลี้ยวที่ตามมา */
function Banner({ turns: [now, then], meters, name }: { turns: (Turn & { meters: number })[]; meters: number; name: string }) {
  return (
    <div role="status" aria-label="ทางข้างหน้า" className="min-w-0 flex-1 rounded-[1.5rem] bg-brand p-3.5 shadow-md md:max-w-md">
      <div className="flex items-center gap-3">
        {now ? <TurnIcon kind={now.kind} className="size-9" /> : <Icon name="up" className="size-9" />}
        <div className="min-w-0 leading-snug"><p className="text-sm font-semibold">{turnDistance(now ? now.meters : meters)}</p><p className="line-clamp-2 text-lg font-bold">{now ? turnText(now) : `ตรงไปจนถึง ${name}`}</p></div>
      </div>
      {then && <p className="mt-2 truncate border-t border-ink/20 pt-2 text-sm">จากนั้น{turnText(then)}</p>}
    </div>
  );
}

function Fact({ icon, children, strong }: { icon: IconName; children: ReactNode; strong?: boolean }) {
  return <li className={`flex items-start gap-3 ${strong ? 'font-semibold' : ''}`}><Icon name={icon} className="mt-0.5 size-5" /><span className="min-w-0 flex-1 wrap-break-word">{children}</span></li>;
}

type NextProps = { stop: Stop; number: number; total: number; left: (Leg & { rough: boolean }) | null; denied: boolean; /** ลูกค้าเห็นตำแหน่งอยู่ */ shared: boolean; /** ย่อให้เห็นแผนที่มากขึ้น */ small: boolean; onSmall: () => void };
function NextStop({ stop, number, total, left, denied, shared, small, onSmall }: NextProps) {
  const now = useNow().getTime();
  const d = stop.delivery;
  const name = nameOf(stop);
  const minutes = left && (left.rough ? Math.ceil(left.seconds / 300) * 5 : Math.max(1, Math.ceil(left.seconds / 60)));
  const place = `จุดที่ ${number} จาก ${total}`;
  return (
    <article aria-label={`จุดถัดไป ${name}`} className="min-h-0 space-y-3 overflow-y-auto px-5 pt-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 leading-snug">
          <h2 className="text-2xl font-bold">{!left ? place : left.meters < 100 ? 'ใกล้ถึงแล้ว' : `${left.rough ? 'ราว ' : ''}${minutes} นาที`}</h2>
          <p className="text-stone-600">{left ? `${distanceText(left.meters)} · ถึง ${clock(new Date(now + minutes! * 60_000).toISOString())}` : 'ไม่มีหมุด จึงไม่รู้เวลาถึง'}</p>
        </div>
        {d.phone && <a className="btn-soft size-12 shrink-0 rounded-full px-0" href={`tel:${d.phone}`} aria-label={`โทรหา ${name} ${formatPhone(d.phone)}`}><Icon name="phone" className="size-5" /></a>}
        <a className="btn-dark size-12 shrink-0 rounded-full px-0" href={navigateUrl(d)} target="_blank" rel="noopener noreferrer" aria-label={`นำทางไป ${name} ด้วย Google Maps`}><Icon name="navigate" className="size-5" /></a>
        <button className="btn-soft size-12 shrink-0 rounded-full px-0" aria-label={small ? 'ดูรายละเอียดจุดส่ง' : 'ย่อรายละเอียด'} aria-expanded={!small} onClick={onSmall}><Icon name="down" className={`size-5 ${small ? 'rotate-180' : ''}`} /></button>
      </div>
      {!small && (
        <ul className="space-y-1.5">
          <Fact icon="members" strong>ไปส่ง {name} · {d.name || 'ลบข้อมูลลูกค้าแล้ว'}{left && <span className="font-normal text-stone-600"> ({place})</span>}</Fact>
          <Fact icon="navigate">{d.address}</Fact>
          <Fact icon="receipt">{itemsOf(stop)}</Fact>
          <Fact icon="check">จ่ายแล้ว {formatBaht(stop.total)} บาท</Fact>
          {shared && <Fact icon="locate">ลูกค้าเห็นตำแหน่งคุณอยู่</Fact>}
        </ul>
      )}
      {stop.note && <p className="rounded-2xl bg-amber-100 px-3 py-2 font-semibold text-amber-950">{stop.note}</p>}
      {!d.pin && <div className="flex items-center gap-3 rounded-2xl bg-butter p-2 pl-3"><p className="flex-1 text-sm font-semibold">ยังไม่มีหมุด นำทางจากที่อยู่แทน</p><PinButton stop={stop} name={name} /></div>}
      {denied && <p className="rounded-2xl bg-butter px-3 py-2 text-sm font-semibold">เปิดสิทธิ์ตำแหน่งของเว็บนี้ก่อน คุณและลูกค้าจึงจะเห็นตำแหน่งบนแผนที่</p>}
    </article>
  );
}

function Finished({ stops, shop }: { stops: Stop[]; shop: Spot | null }) {
  const sent = stops.filter((s) => s.delivery.status === 'delivered').length;
  const failed = stops.length - sent;
  return (
    <div className="flex items-center gap-4 px-5 pt-4 pb-2">
      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-mint"><Icon name="check" className="size-8" /></span>
      <div className="min-w-0 flex-1"><h2 className="text-2xl font-bold">ครบทุกจุดแล้ว</h2><p>ส่งแล้ว {sent} จุด{failed > 0 && ` · ส่งไม่ได้ ${failed} จุด`}</p></div>
      {shop && <a className="btn-soft shrink-0 px-4" href={`https://www.google.com/maps/dir/?api=1&destination=${shop.lat},${shop.lng}`} target="_blank" rel="noopener noreferrer">ทางกลับ</a>}
    </div>
  );
}
