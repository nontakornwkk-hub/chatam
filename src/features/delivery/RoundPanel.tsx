import { type ReactNode, useState } from 'react';
import { type DeliveryRules, positionAbove, type Round, type RoundState, type Stop } from '../../domain/delivery';
import { rideText, shortDistance } from '../../domain/route';
import { alongTheWay, goFirst, goLast, newPositions } from '../../domain/stop-order';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { markStop, moveStop, removeRound, setDelivery, setRound } from './actions';
import { applyOrder, keepMyOrder } from './auto-order';
import { FailDialog } from './FailDialog';
import { RiderSignal } from './RiderSignal';
import { clock, type MoreAction, nameOf, StopInfo, StopMenu, type StopMenuKind, StopTools } from './StopCard';
import type { RoundRoute } from './use-round-way';

type Props = { round: Round; day: string; rules: DeliveryRules; route: RoundRoute; /** แถบเรื่องที่ต้องจัดการ */ problems: ReactNode; onMove: (s: Stop) => void; onSell: () => void; /** เปิดหน้าคนส่ง */ onRide: () => void; /** ออกส่งแล้ว */ onLeft: () => void };

/** งานของรอบที่เลือก เห็นเฉพาะขั้นที่ทำอยู่ และมีปุ่มหลักปุ่มเดียว */
export function RoundPanel({ round, day, rules, route, problems, onMove, onSell, onRide, onLeft }: Props) {
  const [menu, setMenu] = useState<{ id: string; kind: StopMenuKind } | null>(null);
  const [failing, setFailing] = useState<Stop | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { stops, state, depart } = round;
  const [open, out] = [state === 'open', state === 'out'];
  const menuStop = stops.find((s) => s.id === menu?.id);
  const left = stops.filter((s) => s.delivery.status === 'pending');
  const failed = stops.filter((s) => s.delivery.status === 'failed');
  const sent = stops.filter((s) => s.delivery.status === 'delivered');
  const [next, ...later] = out ? left : [];
  const cooking = stops.filter((s) => s.status === 'waiting').length;
  const loaded = stops.filter((s) => s.delivery.loaded).length;
  const noLink = stops.filter((s) => s.delivery.code && !s.delivery.linkSent);
  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError(await work());
    setBusy(false);
  };
  const go = (to: RoundState) => void run(async () => {
    const problem = await setRound(day, depart, to);
    if (!problem && to === 'out') onLeft();
    return problem;
  });
  const leave = () => { if (loaded < stops.length || noLink.length > 0) setLeaving(true); else go('out'); };

  // ช่วงทางมีเฉพาะบ้านที่มีหมุด เรียงตามลำดับเดียวกับรายการ
  const pinned = left.filter((s) => s.delivery.pin);
  const legOf = (s: Stop) => route.parts[pinned.indexOf(s)] ?? null;
  const [meters, seconds] = [route.parts.reduce((n, l) => n + l.meters, 0), route.parts.reduce((n, l) => n + l.seconds, 0)];
  const sorted = newPositions(stops, alongTheWay(route.from, stops)).length === 0;

  const more = (s: Stop): MoreAction[] => {
    const i = stops.indexOf(s);
    const arrange = (order: Stop[]) => { if (open) keepMyOrder(day, depart); void applyOrder(stops, order); };
    return [
      ...(s !== left[0] ? [{ label: out ? 'ไปจุดนี้ก่อน' : 'ส่งเป็นจุดแรก', icon: 'up' as const, run: () => arrange(goFirst(stops, s.id)) }] : []),
      ...(open && i > 1 ? [{ label: 'เลื่อนขึ้นหนึ่งจุด', icon: 'up' as const, run: () => { keepMyOrder(day, depart); void moveStop(s.id, positionAbove(stops, i)); } }] : []),
      ...(s !== left.at(-1) ? [{ label: 'ไว้ส่งท้ายสุด', icon: 'down' as const, run: () => arrange(goLast(stops, s.id)) }] : []),
      ...(open ? [{ label: 'ย้ายไปรอบอื่น', icon: 'recall' as const, run: () => onMove(s) }] : []),
      ...(out && s !== next ? [{ label: 'ส่งแล้ว', icon: 'check' as const, run: () => void setDelivery(s.id, 'delivered') }] : []),
      ...(out ? [{ label: 'ส่งไม่ได้', icon: 'close' as const, danger: true, run: () => setFailing(s) }] : []),
    ];
  };
  const row = (s: Stop) => {
    const leg = legOf(s);
    const d = s.delivery;
    return (
      <li key={s.id}>
        {leg && <p className="ml-[1.2rem] border-l-2 border-dashed border-brand py-1 pl-8 text-sm text-stone-600">{s === stops[0] && 'จากร้าน '}{shortDistance(leg.meters)}</p>}
        {!leg && s !== (next ?? left[0]) && <span aria-hidden className="ml-[1.2rem] block h-4 border-l-2 border-dashed border-stone-300" />}
        <article aria-label={`จุดส่ง ${nameOf(s)}`} className="flex gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-lg font-bold text-white">{stops.indexOf(s) + 1}</span>
          <div className="min-w-0 flex-1 pb-1">
            <div className="flex items-start gap-2">
              <StopInfo stop={s} rules={rules} />
              {open && s.status === 'done' && (
                <button aria-label={`ของขึ้นรถแล้ว ${nameOf(s)}`} aria-pressed={!!d.loaded} onClick={() => void markStop(s.id, { loaded: !d.loaded })} className="group grid size-12 shrink-0 place-items-center">
                  <span className="grid size-9 place-items-center rounded-xl border-2 border-stone-400 bg-white text-transparent group-aria-pressed:border-emerald-700 group-aria-pressed:bg-emerald-700 group-aria-pressed:text-white"><Icon name="check" className="size-6" /></span>
                </button>
              )}
            </div>
            <StopTools stop={s} onOpen={(kind) => setMenu({ id: s.id, kind })} />
          </div>
        </article>
      </li>
    );
  };

  return (
    <>
      <div className="bg-brand px-5 py-3 max-lg:rounded-t-[1.7rem]">
        <div className="flex items-center gap-3">
          <h2 className="mr-auto text-xl font-semibold">รอบ {depart}</h2>
          {stops.length > 0 && <span className="rounded-xl bg-white px-3 py-0.5">{open ? `${stops.length} จุด` : left.length > 0 ? `เหลือ ${left.length} จุด` : 'ครบแล้ว'}</span>}
        </div>
        {route.parts.length > 0 && left.length > 0 && <p className="text-sm">{route.rough ? 'ราว ' : ''}{(meters / 1000).toFixed(1)} กม. · ขี่ราว {Math.max(1, Math.ceil(seconds / 60))} นาที ไม่รวมเวลาหยุดส่ง</p>}
      </div>
      <div className="min-h-0 flex-1 space-y-3 p-3 lg:overflow-y-auto">
        {problems}
        {stops.length === 0 && (
          <div className="space-y-4 p-6 text-center">
            <p className="text-stone-600">รอบนี้ยังไม่มีออเดอร์<br />ที่หน้าขาย คีย์บิลแล้วเลือก “จัดส่ง”</p>
            {open && <button className="btn-main" onClick={onSell}>ไปหน้าขาย</button>}
          </div>
        )}
        {open && (!sorted || cooking < stops.length) && (
          <div className="flex items-center gap-2">
            {!sorted && <button className="btn-soft px-4" onClick={() => void applyOrder(stops, alongTheWay(route.from, stops))}>เรียงตามทาง</button>}
            {cooking < stops.length && <p className="ml-auto text-sm font-semibold">เช็กของขึ้นรถ {loaded}/{stops.length}</p>}
          </div>
        )}
        {next && (
          <article aria-label={`จุดส่ง ${nameOf(next)}`} className="rounded-[1.6rem] border-2 border-brand bg-brand-soft p-3">
            <p className="mb-2 flex items-center gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand text-2xl font-bold">{stops.indexOf(next) + 1}</span>
              <span className="leading-snug"><span className="block text-sm">จุดถัดไป</span>{legOf(next) && <span className="font-semibold">{rideText(legOf(next)!, route.rough)}</span>}</span>
            </p>
            <StopInfo stop={next} rules={rules} big />
            <StopTools stop={next} onOpen={(kind) => setMenu({ id: next.id, kind })} />
            <button className="btn-main mt-3 min-h-16 w-full text-xl" aria-label={`ส่งแล้ว ${nameOf(next)}`} onClick={() => void setDelivery(next.id, 'delivered')}><Icon name="check" />ส่งแล้ว</button>
          </article>
        )}
        {state !== 'back' && (open ? left : later).length > 0 && <ol aria-label="ลำดับจุดส่ง">{(open ? left : later).map(row)}</ol>}
        {[...failed, ...(state === 'back' ? left : [])].map((s) => (
          <article key={s.id} aria-label={`จุดส่ง ${nameOf(s)}`} className="rounded-[1.4rem] border border-stone-200 p-3">
            <StopInfo stop={s} rules={rules} />
            <div className="mt-2 flex gap-2">
              {out && <button className="btn-soft flex-1 px-2" aria-label={`แก้ผลการส่ง ${nameOf(s)}`} onClick={() => void setDelivery(s.id, 'pending')}>ย้อนกลับ</button>}
              <button className="btn-soft flex-1 px-2" aria-label={`ย้ายรอบ ${nameOf(s)}`} onClick={() => onMove(s)}>ส่งรอบอื่น</button>
            </div>
          </article>
        ))}
        {sent.length > 0 && (
          <details className="group rounded-[1.4rem] bg-mint" open={state === 'back'}>
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-[1.4rem] px-4 font-semibold"><Icon name="check" className="size-5" />ส่งแล้ว {sent.length} จุด<Icon name="down" className="ml-auto size-5 group-open:rotate-180" /></summary>
            <ul className="px-2 pb-2">
              {sent.map((s) => (
                <li key={s.id} className="flex min-h-12 items-center gap-2 px-2">
                  <span className="min-w-0 flex-1 truncate">{nameOf(s)} · {s.delivery.name || 'ลบข้อมูลลูกค้าแล้ว'} <span className="text-sm text-stone-600">{s.delivery.settledAt && clock(s.delivery.settledAt)}</span></span>
                  {out && <button className="btn-soft shrink-0 px-3 text-sm" aria-label={`แก้ผลการส่ง ${nameOf(s)}`} onClick={() => void setDelivery(s.id, 'pending')}>ย้อนกลับ</button>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {!route.rough && route.parts.length > 0 && <p className="text-center text-xs text-stone-600"><a className="underline" href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a></p>}
      </div>
      <div className="shrink-0 space-y-2 border-t border-brand-tint bg-white p-3 empty:hidden max-lg:sticky max-lg:bottom-0 max-lg:z-10 lg:rounded-b-[2rem]">
        {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
        {out && left.length > 0 && <RiderSignal />}
        {open && stops.length > 0 && (
          <>
            {cooking > 0 && <p className="text-sm font-semibold text-amber-900">ยังทำไม่เสร็จ {cooking} บิล กดเสร็จในหน้าคิวก่อนออกส่ง</p>}
            <button className="btn-main min-h-16 w-full text-xl" disabled={busy || cooking > 0} onClick={leave}>ออกส่ง {stops.length} จุด</button>
          </>
        )}
        {open && stops.length === 0 && !round.regular && <button className="btn-soft w-full text-red-700" disabled={busy} onClick={() => void run(() => removeRound(day, depart))}>ลบรอบนี้</button>}
        {out && left.length > 0 && (
          <>
            <button className="btn-dark min-h-14 w-full text-lg lg:hidden" onClick={onRide}><Icon name="scooter" />เปิดหน้าคนส่ง</button>
            <div className="flex items-center gap-2 text-sm text-stone-600">
              <p className="mr-auto">ออกจากร้าน {clock(round.departedAt!)} · เหลือ {left.length} จุด</p>
              {left.length === stops.length && <button className="btn-soft shrink-0 px-4 text-base" disabled={busy} onClick={() => go('open')}>ยังไม่ออก</button>}
            </div>
          </>
        )}
        {out && left.length === 0 && <button className="btn-main min-h-16 w-full text-xl" disabled={busy} onClick={() => go('back')}>กลับถึงร้าน</button>}
        {state === 'back' && <p className="text-center font-semibold">กลับถึงร้าน {clock(round.returnedAt!)}</p>}
      </div>
      {menu && menuStop && <StopMenu stop={menuStop} kind={menu.kind} more={menuStop.delivery.status === 'pending' ? more(menuStop) : []} onOpen={(kind) => setMenu(kind && { id: menu.id, kind })} />}
      {failing && <FailDialog stop={failing} onClose={() => setFailing(null)} />}
      {leaving && (
        <Dialog title="เช็กอีกนิดก่อนออก" onClose={() => setLeaving(false)}>
          <ul className="space-y-2">
            {loaded < stops.length && <li className="rounded-2xl bg-butter px-4 py-3"><span className="block font-semibold">ยังไม่ได้เช็กของ {stops.length - loaded} บิล</span>{stops.filter((s) => !s.delivery.loaded).map(nameOf).join(', ')}</li>}
            {noLink.length > 0 && <li className="rounded-2xl bg-butter px-4 py-3"><span className="block font-semibold">ยังไม่ได้ส่งลิงก์ {noLink.length} บ้าน</span>{noLink.map((s) => `${nameOf(s)} ${s.delivery.name}`).join(', ')}</li>}
          </ul>
          <div className="mt-4 flex gap-2">
            <button className="btn-soft min-h-14 flex-1 px-2" onClick={() => setLeaving(false)}>กลับไปเช็ก</button>
            <button className="btn-main min-h-14 flex-1 px-2 text-lg" onClick={() => { setLeaving(false); go('out'); }}>ออกส่งเลย</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
