import { useState } from 'react';
import { positionAbove, type Round, type RoundState, type Stop } from '../../domain/delivery';
import { Icon } from '../../ui/Icon';
import { moveStop, removeRound, setDelivery, setRound } from './actions';
import { keepMyOrder } from './auto-order';
import { FailDialog } from './FailDialog';
import { RiderSignal } from './RiderSignal';
import { clock, StopCard } from './StopCard';

type Props = { round: Round; day: string; onMove: (s: Stop) => void; onSell: () => void; onBack: () => void; /** เปิดหน้าคนส่ง */ onRide: () => void; /** ออกส่งแล้ว */ onLeft: () => void };

/** จุดส่งของรอบที่เลือก และขั้นถัดไปของรอบเพียงปุ่มเดียว */
export function RoundPanel({ round, day, onMove, onSell, onBack, onRide, onLeft }: Props) {
  const [failing, setFailing] = useState<Stop | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { stops, state, depart } = round;
  const cooking = stops.filter((s) => s.status === 'waiting').length;
  const left = stops.filter((s) => s.delivery.status === 'pending').length;
  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError(await work());
    setBusy(false);
  };
  const go = (next: RoundState) => void run(async () => {
    const problem = await setRound(day, depart, next);
    if (!problem && next === 'out') onLeft();
    return problem;
  });
  return (
    <>
      <div className="flex min-h-16 items-center gap-3 bg-brand px-5 max-lg:px-3">
        <button className="btn-soft lg:hidden" onClick={onBack}>กลับ</button>
        <h2 className="mr-auto text-xl font-semibold">รอบ {depart}</h2>
        {stops.length > 0 && <span className="rounded-xl bg-white px-3 py-0.5">{state === 'open' ? `${stops.length} จุด` : `เหลือ ${left} จุด`}</span>}
      </div>
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
        {stops.length === 0 && (
          <div className="space-y-4 p-6 text-center">
            <p className="text-stone-600">รอบนี้ยังไม่มีออเดอร์<br />ที่หน้าขาย คีย์บิลแล้วเลือก “จัดส่ง”</p>
            {state === 'open' && <button className="btn-soft" onClick={onSell}>ไปหน้าขาย</button>}
          </div>
        )}
        {stops.length > 0 && state !== 'back' && <button className="btn-dark min-h-14 w-full text-lg" onClick={onRide}><Icon name="scooter" />{state === 'out' ? 'เปิดหน้าคนส่ง' : 'ดูทุกจุดบนแผนที่'}</button>}
        {stops.map((s, i) => (
          <StopCard key={s.id} stop={s} number={i + 1}
            onUp={i > 0 && s.delivery.status === 'pending' && state !== 'back' ? () => { keepMyOrder(day, depart); void moveStop(s.id, positionAbove(stops, i)); } : undefined}
            onMove={state === 'open' ? () => onMove(s) : undefined}
            onFailed={state === 'out' && s.delivery.status === 'pending' ? () => setFailing(s) : undefined}
            onDelivered={state === 'out' && s.delivery.status === 'pending' ? () => void setDelivery(s.id, 'delivered') : undefined}
            onUndo={state === 'out' && s.delivery.status !== 'pending' ? () => void setDelivery(s.id, 'pending') : undefined} />
        ))}
      </div>
      <div className="m-3 mt-0 space-y-2 rounded-[1.6rem] bg-brand-soft p-3 empty:hidden">
        {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
        {state !== 'open' && <RiderSignal state={state} />}
        {state === 'open' && stops.length > 0 && (
          <>
            {cooking > 0 && <p className="text-sm font-semibold text-amber-900">ยังทำไม่เสร็จ {cooking} บิล กดเสร็จในหน้าคิวก่อนออกส่ง</p>}
            <button className="btn-main min-h-14 w-full text-xl" disabled={busy || cooking > 0} onClick={() => go('out')}>ออกส่ง</button>
          </>
        )}
        {state === 'open' && stops.length === 0 && !round.regular && <button className="btn-soft w-full text-red-700" disabled={busy} onClick={() => void run(() => removeRound(day, depart))}>ลบรอบนี้</button>}
        {state === 'out' && (
          <>
            <p className="text-sm text-stone-600">ออกจากร้าน {clock(round.departedAt!)}{left > 0 && ` · เหลืออีก ${left} จุด`}</p>
            <div className="flex gap-2">
              {left === stops.length && <button className="btn-soft min-h-14 shrink-0 px-4" disabled={busy} onClick={() => go('open')}>ยังไม่ออก</button>}
              <button className="btn-main min-h-14 flex-1 text-lg" disabled={busy || left > 0} onClick={() => go('back')}>กลับถึงร้าน</button>
            </div>
          </>
        )}
        {state === 'back' && <p className="text-center font-semibold">กลับถึงร้าน {clock(round.returnedAt!)}</p>}
      </div>
      {failing && <FailDialog stop={failing} onClose={() => setFailing(null)} />}
    </>
  );
}
