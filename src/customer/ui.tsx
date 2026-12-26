import type { ReactNode } from 'react';
import { formatBaht, type Satang } from '../domain/money';
import { Icon, type IconName } from '../ui/Icon';

export const PHOTOS = '/api/shop/images';
export const Price = ({ v }: { v: Satang }) => <span className="tabular-nums"><span aria-hidden>฿</span>{formatBaht(v)}<span className="sr-only"> บาท</span></span>;

type RoundProps = { icon: IconName; label: string; onClick: () => void; count?: number; className?: string };
export function RoundButton({ icon, label, onClick, count = 0, className = 'border border-stone-200 bg-white active:bg-stone-100' }: RoundProps) {
  return (
    <button type="button" aria-label={count > 0 ? `${label} ${count}` : label} onClick={onClick} className={`relative grid size-12 shrink-0 place-items-center rounded-full ${className}`}>
      <Icon name={icon} className="size-6" />
      {count > 0 && <span aria-hidden className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-xs font-bold">{count}</span>}
    </button>
  );
}

/** หน้าเต็มจอ หัวกลาง ปุ่มกลับซ้าย foot ลอยอยู่ขอบล่าง */
export function Page({ title, onBack, right, top, foot, children }: { title: string; onBack: () => void; right?: ReactNode; /** แถบใต้หัวที่ไม่เลื่อนตาม */ top?: ReactNode; foot?: ReactNode; children: ReactNode }) {
  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-white">
      <header className="flex items-center gap-3 px-4 py-3">
        <RoundButton icon="back" label="กลับ" onClick={onBack} />
        <h1 className="min-w-0 flex-1 truncate text-center text-xl font-bold">{title}</h1>
        {right ?? <span className="size-12" />}
      </header>
      {top && <div className="space-y-2 px-4 pb-3">{top}</div>}
      {/* relative กันข้อความสำหรับโปรแกรมอ่านจอดันทั้งหน้าให้เลื่อนหลุดหัว */}
      <main className={`relative min-h-0 flex-1 overflow-y-auto px-4 [scrollbar-width:none] ${foot ? 'pb-28' : 'pb-6'}`}>{children}</main>
      {foot && <Foot>{foot}</Foot>}
    </div>
  );
}
export const Foot = ({ children }: { children: ReactNode }) => (
  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] *:pointer-events-auto">{children}</div>
);

/** แถบเลือกสองทาง */
export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1 rounded-[1.35rem] bg-panel p-1">
      {options.map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className="min-h-11 flex-1 rounded-[1.1rem] font-medium transition-colors aria-pressed:bg-ink aria-pressed:font-semibold aria-pressed:text-white">{name}</button>)}
    </div>
  );
}
export const Pill = ({ children, className = 'bg-white' }: { children: ReactNode; className?: string }) => <span className={`inline-block rounded-xl px-3 py-1 text-sm font-semibold ${className}`}>{children}</span>;
export const Problem = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{children}</p>;
