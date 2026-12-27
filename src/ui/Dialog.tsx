import { type MouseEvent, type ReactNode, useEffect, useId, useRef } from 'react';
import { Icon } from './Icon';

/** เปิดทันทีที่แสดง เบราว์เซอร์ดูแลโฟกัสและปุ่ม Esc ให้ */
export function Dialog({ title, onClose, children, wide, full, bleed, sheet, tall }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; /** เต็มจอ เนื้อหาวาดหัวและปุ่มปิดเอง */ full?: boolean; /** เต็มจอแบบไม่มีขอบ */ bleed?: boolean; /** มือถือเป็นแผ่นติดขอบล่าง แตะข้างนอกเพื่อปิด จอกว้างอยู่กลางเหมือนเดิม */ sheet?: boolean; /** เนื้อหาสูงเต็มจอ iPad ปุ่มปิดเป็นกากบาท */ tall?: boolean }) {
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
  const outside = (e: MouseEvent) => {
    const box = ref.current!.getBoundingClientRect();
    return e.target === ref.current && (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right);
  };
  return (
    <dialog ref={ref} onClick={sheet ? (e) => { if (outside(e)) onClose(); } : undefined} aria-labelledby={full ? undefined : id} aria-label={full ? title : undefined} onCancel={(e) => { e.preventDefault(); onClose(); }}
      // กด Esc ซ้ำ Chrome จะปิดเองโดยไม่ถาม จึงรับปุ่มนี้เอง
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}
      className={`bg-white text-ink backdrop:bg-black/60 ${full ? `m-0 h-dvh max-h-none w-full max-w-none ${bleed ? 'p-0' : 'p-2 md:p-3'}` : `${tall ? 'max-h-[97dvh] p-4 md:p-5 short:py-4' : 'max-h-[92dvh] p-5'} overflow-y-auto ${sheet ? `sheet-in mt-auto mb-0 w-full max-w-none rounded-t-[1.75rem] md:m-auto md:w-[calc(100%-1.5rem)] md:rounded-3xl ${wide ? 'md:max-w-3xl' : 'md:max-w-lg'}` : `m-auto w-[calc(100%-1.5rem)] rounded-3xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}`}`}>
      {!full && <div className={`flex items-center justify-between gap-3 ${sheet ? 'sticky -top-5 z-10 -mx-5 -mt-5 mb-1 bg-white px-5 pt-5 pb-3' : tall ? 'mb-2 md:mb-3' : 'mb-4'}`}>
        <h2 id={id} className="text-xl font-bold">{title}</h2>
        {tall ? <button type="button" aria-label="ปิด" className="btn -mr-1 px-3 active:bg-stone-100" onClick={onClose}><Icon name="close" /></button> : <button type="button" className="btn-soft" onClick={onClose}>ปิด</button>}
      </div>}
      {children}
    </dialog>
  );
}
