import { useState } from 'react';
import { departAt } from '../../domain/delivery';
import { Pick, Picks } from '../menu/form-parts';
import { setRound } from './actions';
import { blockOf, closedOf, type Rounds } from './use-rounds';

/** เลือกรอบที่ยังรับได้ หรือเพิ่มรอบพิเศษของวันนี้จากตรงนี้เลย */
export function RoundPicker({ rounds: r, value, onChange, addOnly }: { rounds: Rounds; value: string; onChange: (depart: string) => void; addOnly?: boolean }) {
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = r.rounds.filter((round) => blockOf(r, round) === null);
  const add = async () => {
    const same = r.rounds.find((x) => x.depart === time);
    if (same && blockOf(r, same) === null) return onChange(time);
    if (same || departAt(r.day, time, r.cutoff) < r.now) return setError(same ? 'รอบเวลานี้เต็ม ออกไปแล้ว หรือเลยเวลาแล้ว ใช้เวลาอื่น' : 'เวลานี้ผ่านไปแล้ว ใส่เวลาที่ยังไม่ถึง');
    setBusy(true);
    const problem = await setRound(r.day, time, 'open');
    setBusy(false);
    setError(problem);
    if (!problem) { onChange(time); setTime(''); }
  };
  return (
    <div className="space-y-2">
      {!addOnly && <Picks legend="รอบส่งวันนี้">
        {open.map((x) => <Pick key={x.depart} group="round" label={`${x.depart} · ${x.stops.length}/${r.rules.capacity}${closedOf(r, x) ? ' · ปิดรับแล้ว' : ''}`} checked={value === x.depart} onChange={() => onChange(x.depart)} />)}
        {open.length === 0 && <p className="text-stone-600">ไม่มีรอบที่รับได้แล้ว เพิ่มรอบใหม่ด้านล่าง</p>}
      </Picks>}
      {!addOnly && <p className="text-sm text-stone-600">หรือเพิ่มรอบพิเศษเฉพาะวันนี้</p>}
      <div className="flex gap-2">
        <input type="time" aria-label="เวลาออกของรอบใหม่" className="field flex-1" value={time} onChange={(e) => { setTime(e.target.value); setError(null); }} />
        <button type="button" className="btn-soft shrink-0" disabled={!time || busy} onClick={() => void add()}>เพิ่มรอบ</button>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-amber-900">{error}</p>}
    </div>
  );
}
