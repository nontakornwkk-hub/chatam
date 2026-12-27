import { type FormEvent, useEffect, useRef, useState } from 'react';
import { getBackend, RejectedError } from '../../backend';
import { CODE_MAX, CODE_MIN, CODE_WAIT_MIN } from '../../domain/shop-code';
import { Icon } from '../../ui/Icon';

const why = (e: unknown) => (!(e instanceof RejectedError) ? 'ต่อเน็ตไม่ได้ ลองอีกครั้ง'
  : e.code === 'LOCKED' ? `ใส่ผิดหลายครั้ง รอ ${CODE_WAIT_MIN} นาทีแล้วลองใหม่`
    : e.code === 'LOCKED_DAY' ? 'ใส่ผิดมากเกินไป ลองใหม่ใน 24 ชั่วโมง' : 'รหัสไม่ถูกต้อง');
// ขนาดตามความสูงจอ เห็นครบทุกปุ่มโดยไม่เลื่อนตั้งแต่มือถือเล็กถึง iPad
const round = 'grid size-[min(5.375rem,11dvh)] place-items-center rounded-full transition-colors disabled:cursor-not-allowed';
const key = `${round} border border-stone-200 bg-white text-2xl font-semibold active:bg-stone-300`;

/** แป้นตัวเลขสำหรับเข้าร้าน พิมพ์จากคีย์บอร์ดก็ได้ */
export function CodePage({ onIn, onBack }: { onIn: () => void; /** เครื่องที่ยังเปิดร้านจากข้อมูลเดิมได้ */ onBack?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  /** รหัสที่ตั้งไว้ก่อนมีแป้นตัวเลขอาจมีตัวอักษร */
  const [letters, setLetters] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => input.current?.focus(), [letters]);
  const type = (raw: string) => { setCode((letters ? raw : raw.replace(/\D/g, '')).slice(0, CODE_MAX)); setError(null); };
  const ready = !busy && code.trim().length >= CODE_MIN;
  const enter = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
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
    <main className="h-dvh overflow-y-auto bg-stone-200/60">
      {/* แตะแป้นแล้วโฟกัสอยู่ที่ช่องรหัสเหมือนเดิม จึงสลับไปพิมพ์จากคีย์บอร์ดได้ */}
      <form onSubmit={(e) => void enter(e)} onMouseDown={(e) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }} className="mx-auto flex min-h-full w-full max-w-sm flex-col items-center justify-center px-4 py-2 text-center">
        <span aria-hidden className="grid size-[min(5rem,10dvh)] place-items-center rounded-full bg-butter text-3xl font-bold">C</span>
        <h1 className="mt-[1.5dvh] text-2xl font-bold">สวัสดี ChaTam</h1>
        <p className="text-stone-600">ใส่รหัสร้านแล้วกดตกลง · เจ้าของร้าน</p>
        <div className={`relative mt-[1.5dvh] ${letters ? 'w-full' : 'flex min-h-8 min-w-48 flex-wrap items-center justify-center gap-3'}`}>
          {!letters && Array.from({ length: Math.max(CODE_MIN, code.length) }, (_, i) => <span key={i} aria-hidden className={`size-4 rounded-full ${i < code.length ? 'bg-ink' : 'bg-stone-300'}`} />)}
          <input ref={input} aria-label="รหัสร้าน" className={letters ? 'field text-center text-xl' : 'absolute inset-0 w-full cursor-default opacity-0'} type="password" inputMode={letters ? undefined : 'none'} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            aria-invalid={error !== null} value={code} onChange={(e) => type(e.target.value)} />
        </div>
        <p role={error ? 'alert' : undefined} className="my-1 min-h-6 font-semibold text-red-800">{busy ? <span className="text-stone-600">กำลังเข้าร้าน…</span> : error}</p>
        {letters ? <button className="btn-main min-h-14 w-full text-lg" disabled={!ready}>ตกลง</button> : (
          <div className="grid grid-cols-3 gap-x-4 gap-y-[min(1rem,1.75dvh)]">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} type="button" className={key} disabled={busy} onClick={() => type(code + k)}>{k}</button>)}
            <button type="button" aria-label="ลบตัวท้าย" className={`${round} text-stone-600 active:bg-stone-300 disabled:opacity-50`} disabled={busy || code === ''} onClick={() => type(code.slice(0, -1))}><Icon name="erase" /></button>
            <button type="button" className={key} disabled={busy} onClick={() => type(`${code}0`)}>0</button>
            <button className={`${round} bg-brand text-lg font-semibold active:bg-brand-press disabled:bg-white/50 disabled:text-stone-600`} disabled={!ready}>ตกลง</button>
          </div>
        )}
        <div className="mt-[1dvh] flex flex-wrap justify-center">
          <button type="button" className="btn px-3 text-sm font-normal text-stone-600 underline active:bg-stone-300" onClick={() => { setLetters(!letters); setCode(''); setError(null); }}>{letters ? 'กลับไปใช้แป้นตัวเลข' : 'รหัสของฉันมีตัวอักษร'}</button>
          {onBack && <button type="button" className="btn px-3 text-sm active:bg-stone-300" onClick={onBack}>กลับไปที่ร้าน</button>}
        </div>
      </form>
    </main>
  );
}
