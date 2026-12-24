import { type ReactNode, useEffect, useId, useRef } from 'react';

/** เปิดทันทีที่แสดง เบราว์เซอร์ดูแลโฟกัสและปุ่ม Esc ให้ */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current!;
    if (el.showModal) el.showModal();
    else el.setAttribute('open', '');
    // showModal ย้ายโฟกัสไปปุ่มปิดเสมอ ช่องที่ต้องพิมพ์ทันทีจึงติด data-autofocus ไว้
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => el.close?.();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      // กด Esc ซ้ำ Chrome จะปิดเองโดยไม่ถาม จึงรับปุ่มนี้เอง
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}
      className={`m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-3xl bg-white p-5 text-ink backdrop:bg-black/60 ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-bold">{title}</h2>
        <button type="button" className="btn-soft" onClick={onClose}>ปิด</button>
      </div>
      {children}
    </dialog>
  );
}
