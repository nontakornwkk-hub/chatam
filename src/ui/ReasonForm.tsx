import { type FormEvent, type ReactNode, useState } from 'react';

const OTHER = 'อื่น ๆ';
type Props = { legend: string; reasons: string[]; submit: string; onSubmit: (reason: string) => void; children?: ReactNode };

/** เลือกเหตุผลที่เจอบ่อย หรือพิมพ์เอง */
export function ReasonForm({ legend, reasons, submit, onSubmit, children }: Props) {
  const [choice, setChoice] = useState<string | null>(null);
  const [text, setText] = useState('');
  const reason = (choice === OTHER ? text : (choice ?? '')).trim();
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (reason) onSubmit(reason);
  };
  return (
    <form onSubmit={send} className="space-y-4">
      {children}
      <fieldset className="grid grid-cols-2 gap-2"><legend className="mb-2 font-semibold">{legend}</legend>
        {[...reasons, OTHER].map((r) => (
          <label key={r} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border border-stone-300 bg-white px-3 has-checked:border-brand has-checked:bg-brand-soft">
            <input type="radio" className="accent-ink" name="reason" checked={choice === r} onChange={() => setChoice(r)} />{r}
          </label>
        ))}
      </fieldset>
      {choice === OTHER && (
        <label className="block"><span className="mb-1 block font-semibold">เหตุผล</span><input className="field" value={text} maxLength={200} autoFocus onChange={(e) => setText(e.target.value)} /></label>
      )}
      <button className="btn-danger w-full" disabled={!reason}>{submit}</button>
    </form>
  );
}
