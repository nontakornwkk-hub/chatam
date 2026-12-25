import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';

export const nextSort = (rows: { sort: number }[]) => Math.max(-1, ...rows.map((r) => r.sort)) + 1;

/** null = สำเร็จ, ข้อความ = ไม่สำเร็จ, false = ผู้ใช้เปลี่ยนใจ ให้อยู่ในฟอร์มต่อ */
type Work = () => Promise<string | null | false>;
type EditProps = {
  title: string;
  /** ค่าทุกช่องในฟอร์ม ใช้ดูว่ามีการแก้ที่ยังไม่บันทึกหรือไม่ */
  values: unknown[];
  valid: boolean;
  onSave: Work;
  archive?: { label: string; warning: string; run: Work };
  onClose: () => void;
  children: ReactNode;
  /** อยู่เหนือปุ่มบันทึก เห็นตลอดแม้เลื่อนฟอร์ม */ footer?: ReactNode;
};

export function EditDialog({ title, values, valid, onSave, archive, onClose, children, footer }: EditProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<'archive' | 'discard' | null>(null);
  const current = JSON.stringify(values);
  const [initial] = useState(current);
  const run = async (work: Work) => {
    setAsking(null);
    setBusy(true);
    const problem = await work();
    setBusy(false);
    setError(problem || null);
    if (problem === null) onClose();
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (!valid || busy) return; if (current === initial) onClose(); else void run(onSave); };
  const close = () => { if (!busy) { if (current === initial) onClose(); else setAsking('discard'); } };
  return (
    <>
      <Dialog title={title} onClose={close}>
        <form onSubmit={submit} className="space-y-4">
          {children}
          {error && <p role="alert" className="rounded-2xl bg-red-100 px-4 py-3 font-semibold text-red-900">{error}</p>}
          <div className="sticky -bottom-5 -mx-5 -mb-5 space-y-2 bg-white px-5 pt-3 pb-5">
            {footer}
            <div className="flex gap-2">
              {archive && <button type="button" className="btn-soft min-h-14 text-red-700" disabled={busy} onClick={() => setAsking('archive')}>{archive.label}</button>}
              <button className="btn-main min-h-14 flex-1 text-lg" disabled={busy || !valid}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
            </div>
          </div>
        </form>
      </Dialog>
      {asking === 'archive' && archive && (
        <Dialog title={`${archive.label}?`} onClose={() => setAsking(null)}>
          <p className="mb-4">{archive.warning}</p>
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1" onClick={() => setAsking(null)}>ไม่{archive.label}</button>
            <button className="btn-danger min-h-14 flex-1" onClick={() => void run(archive.run)}>ยืนยัน{archive.label}</button>
          </div>
        </Dialog>
      )}
      {asking === 'discard' && (
        <Dialog title="มีการแก้ไขที่ยังไม่เก็บ" onClose={() => setAsking(null)}>
          <p className="mb-4">ถ้าปิดตอนนี้ สิ่งที่แก้ไว้จะหาย</p>
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1 text-red-700" onClick={onClose}>ทิ้งที่แก้ไว้</button>
            <button className="btn-main min-h-14 flex-1" onClick={() => setAsking(null)}>แก้ต่อ</button>
          </div>
        </Dialog>
      )}
    </>
  );
}

type FieldProps = { label: string; value: string; onChange: (v: string) => void; numeric?: boolean; prefix?: string; problem?: string | false; maxLength?: number; placeholder?: string; /** ไม่โชว์สิ่งที่พิมพ์ */ secret?: boolean; autoFocus?: boolean; onBlur?: () => void };
export function Field({ label, value, onChange, numeric, prefix, problem, maxLength = 80, placeholder, secret, autoFocus, onBlur }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">{label}</label>
      <div className="relative">
        {prefix && <span aria-hidden className="absolute inset-y-0 left-4 grid place-items-center text-lg font-semibold">{prefix}</span>}
        <input id={id} className={`field text-lg ${prefix ? 'pl-10' : ''}`} value={value} maxLength={maxLength} type={secret ? 'password' : 'text'} placeholder={placeholder} inputMode={numeric ? 'decimal' : undefined} autoComplete={secret ? 'new-password' : 'off'} autoFocus={autoFocus} onBlur={onBlur}
          aria-describedby={problem ? `${id}-problem` : undefined} onChange={(e) => onChange(e.target.value)} />
      </div>
      {problem && <p id={`${id}-problem`} className="mt-1 text-sm font-semibold text-amber-900">{problem}</p>}
    </div>
  );
}
export function Pick({ label, checked, onChange, group }: { label: string; checked: boolean; onChange: (v: boolean) => void; group?: string }) {
  return (
    <label className="pick gap-2">
      <input className="absolute inset-0 size-full cursor-pointer opacity-0" type={group ? 'radio' : 'checkbox'} name={group} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {checked && <Icon name="check" className="size-5" />}{label}
    </label>
  );
}
export function Picks({ legend, children }: { legend: string; children: ReactNode }) {
  return <fieldset><legend className="mb-2 font-semibold">{legend}</legend><div className="flex flex-wrap gap-2">{children}</div></fieldset>;
}
export const PRICE_PROBLEM = 'ใส่ราคาเป็นตัวเลข เช่น 39 หรือ 39.50';
