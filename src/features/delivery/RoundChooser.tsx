import { useState } from 'react';
import type { Round, RoundState } from '../../domain/delivery';
import { Dialog } from '../../ui/Dialog';
import { RoundPicker } from './RoundPicker';
import { blockOf, closedOf, type Rounds } from './use-rounds';

const STATE: Record<RoundState, { label: string; tone: string }> = {
  out: { label: 'กำลังส่ง', tone: 'bg-brand-tint' }, open: { label: 'รับออเดอร์', tone: 'bg-sky' }, back: { label: 'กลับแล้ว', tone: 'bg-mint' },
};
const TABS = [['now', 'ตอนนี้'], ['later', 'รอบถัดไป'], ['done', 'จบแล้ว']] as const;
type TabId = (typeof TABS)[number][0];

/** รอบที่น่าจะต้องทำต่อ: ที่กำลังส่ง ที่มีของรอ แล้วจึงรอบถัดไป */
export function nextRound(r: Rounds): Round | undefined {
  const open = r.rounds.filter((x) => x.state === 'open');
  return r.rounds.find((x) => x.state === 'out') ?? open.find((x) => x.stops.length > 0) ?? open.find((x) => blockOf(r, x) === null) ?? r.rounds.at(-1);
}
export function progressOf({ stops, state }: Round): string {
  const [ready, sent] = [stops.filter((s) => s.status === 'done').length, stops.filter((s) => s.delivery.status === 'delivered').length];
  return stops.length === 0 ? 'ไม่มีออเดอร์' : state === 'open' ? `ทำเสร็จ ${ready}/${stops.length}` : `ส่งแล้ว ${sent}/${stops.length}`;
}
const tabOf = (r: Rounds, x: Round): TabId => x.state === 'back' || blockOf(r, x) === 'past' ? 'done' : x.state === 'out' || x === nextRound(r) ? 'now' : 'later';

export function RoundChooser({ rounds: r, picked, onPick, onClose }: { rounds: Rounds; picked: Round | undefined; onPick: (depart: string) => void; onClose: () => void }) {
  const [tab, setTab] = useState<TabId>(picked ? tabOf(r, picked) : 'now');
  const shown = r.rounds.filter((x) => tabOf(r, x) === tab);
  return (
    <Dialog title="เลือกรอบ" onClose={onClose}>
      <div className="flex gap-2 overflow-x-auto">
        {TABS.map(([id, name]) => {
          const n = r.rounds.filter((x) => tabOf(r, x) === id).length;
          return <button key={id} className="chip px-4" aria-pressed={tab === id} onClick={() => setTab(id)}>{name}{n > 0 && ` ${n}`}</button>;
        })}
      </div>
      <div className="mt-3 space-y-2">
        {shown.length === 0 && <p className="rounded-[1.25rem] bg-panel p-5 text-center text-stone-600">ไม่มีรอบในกลุ่มนี้</p>}
        {shown.map((x) => {
          const block = blockOf(r, x);
          const label = block === 'full' ? 'เต็มแล้ว' : block === 'past' ? 'เลยเวลาแล้ว' : closedOf(r, x) ? 'ปิดรับแล้ว' : STATE[x.state].label;
          return (
            <button key={x.depart} aria-label={`รอบ ${x.depart} ${label} ${progressOf(x)}`} aria-current={x === picked} onClick={() => onPick(x.depart)}
              className={`flex min-h-16 w-full flex-wrap items-center gap-x-3 rounded-[1.25rem] border-2 border-transparent px-4 text-left active:brightness-95 aria-current:border-ink ${block === 'past' ? 'bg-panel' : STATE[x.state].tone}`}>
              <span className="text-2xl font-bold tabular-nums">{x.depart}</span>
              <span className="rounded-lg bg-white px-2.5 py-0.5 text-sm font-semibold">{label}</span>
              <span className="ml-auto">{progressOf(x)}</span>
            </button>
          );
        })}
      </div>
      <section aria-label="เพิ่มรอบวันนี้" className="mt-4 border-t border-stone-200 pt-4">
        <h3 className="mb-2 font-semibold">เพิ่มรอบวันนี้</h3>
        <RoundPicker addOnly rounds={r} value="" onChange={onPick} />
      </section>
    </Dialog>
  );
}
