import { type ReactNode, useEffect, useId, useRef } from 'react';

/** เปิดทันทีที่แสดง เบราว์เซอร์ดูแลโฟกัสและปุ่ม Esc ให้ */
export function Dialog({ title, onClose, children, wide, full, bleed }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; /** เต็มจอ เนื้อหาวาดหัวและปุ่มปิดเอง */ full?: boolean; /** เต็มจอแบบไม่มีขอบ */ bleed?: boolean }) {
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
    <dialog ref={ref} aria-labelledby={full ? undefined : id} aria-label={full ? title : undefined} onCancel={(e) => { e.preventDefault(); onClose(); }}
      // กด Esc ซ้ำ Chrome จะปิดเองโดยไม่ถาม จึงรับปุ่มนี้เอง
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}
      className={`bg-white text-ink backdrop:bg-black/60 ${full ? `m-0 h-dvh max-h-none w-full max-w-none ${bleed ? 'p-0' : 'p-2 md:p-3'}` : `m-auto max-h-[92dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-3xl p-5 ${wide ? 'max-w-3xl' : 'max-w-lg'}`}`}>
      {!full && <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-bold">{title}</h2>
        <button type="button" className="btn-soft" onClick={onClose}>ปิด</button>
      </div>}
      {children}
    </dialog>
  );
}
