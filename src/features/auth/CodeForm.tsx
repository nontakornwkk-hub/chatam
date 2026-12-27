import { type FormEvent, useRef, useState } from 'react';
import { getBackend, RejectedError } from '../../backend';
import { CODE_WAIT_MIN } from '../../domain/shop-code';

const why = (e: unknown) => (!(e instanceof RejectedError) ? 'ต่อเน็ตไม่ได้ ลองอีกครั้ง'
  : e.code === 'LOCKED' ? `ใส่ผิดหลายครั้ง รอ ${CODE_WAIT_MIN} นาทีแล้วลองใหม่` : 'รหัสไม่ถูกต้อง');

export function CodeForm({ onIn }: { onIn: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enter = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || code.trim() === '') return;
    setBusy(true);
    setError(null);
    try {
      await getBackend().enter(code);
      onIn();
    } catch (e) {
      setError(why(e));
      if (e instanceof RejectedError) setCode('');
      setBusy(false);
      input.current?.focus();
    }
  };
  return (
    <form onSubmit={(e) => void enter(e)} className="space-y-3">
      <div className="relative">
        <input ref={input} aria-label="รหัสร้าน" placeholder="รหัสร้าน" className="field min-h-16 pr-20 text-xl" type={shown ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus
          aria-invalid={error !== null} value={code} onChange={(e) => setCode(e.target.value)} />
        <button type="button" aria-pressed={shown} aria-label="แสดงรหัส" className="btn absolute inset-y-2 right-2 px-3 text-stone-700 active:bg-stone-100" onClick={() => setShown(!shown)}>{shown ? 'ซ่อน' : 'แสดง'}</button>
      </div>
      {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 text-center font-semibold text-red-900">{error}</p>}
      <button className="btn-main min-h-16 w-full text-lg" disabled={busy || code.trim() === ''}>{busy ? 'กำลังเข้าร้าน…' : 'เข้าร้าน'}</button>
    </form>
  );
}
