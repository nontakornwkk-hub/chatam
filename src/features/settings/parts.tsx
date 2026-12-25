import { type ReactNode, useId } from 'react';

export function Card({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="card space-y-4 p-4 md:p-5">
      <div><h2 id={id} className="text-xl font-semibold">{title}</h2>{detail && <p className="text-sm text-stone-600">{detail}</p>}</div>
      {children}
    </section>
  );
}

/** แตะได้ทั้งแถว ข้อความใต้ชื่อบอกผลของสถานะตอนนี้ ไม่ใช้สีอย่างเดียว */
export function ToggleRow({ label, detail, checked, onChange }: { label: string; detail: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-white px-4 py-2.5 text-left active:bg-stone-100" onClick={() => onChange(!checked)}>
      <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block text-sm text-stone-600">{detail}</span></span>
      <span aria-hidden className={`relative h-8 w-13 shrink-0 rounded-full transition-colors ${checked ? 'bg-ink' : 'bg-stone-400'}`}>
        <span className={`absolute top-1 left-1 size-6 rounded-full transition-transform ${checked ? 'translate-x-5 bg-brand' : 'bg-white'}`} />
      </span>
    </button>
  );
}
