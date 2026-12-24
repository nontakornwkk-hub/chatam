import { type PointerEvent, useRef, useState } from 'react';
import { Icon } from './Icon';

const KNOB = 56;
/** ต้องเลื่อนไปทางขวาจึงทำงาน กันมือโดนระหว่างขี่ คีย์บอร์ดกด Enter ได้ */
export function SlideButton({ label, children, onDone }: { label: string; children: string; onDone: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const from = useRef<number | null>(null);
  const [x, setX] = useState(0);
  const [hint, setHint] = useState(false);
  const room = () => ref.current!.clientWidth - KNOB - 8;
  const at = (e: PointerEvent) => Math.min(room(), Math.max(0, e.clientX - from.current!));
  const drop = (e: PointerEvent) => {
    if (from.current === null) return;
    const far = at(e) > room() * 0.7;
    from.current = null;
    setX(0);
    setHint(!far);
    if (far) onDone();
  };
  return (
    <button ref={ref} type="button" aria-label={label} className="relative h-16 w-full touch-none overflow-hidden rounded-[1.4rem] bg-brand text-lg font-semibold"
      onPointerDown={(e) => { from.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (from.current !== null) setX(at(e)); }}
      onPointerUp={drop} onPointerCancel={() => { from.current = null; setX(0); }}
      onClick={(e) => { if (e.detail === 0) onDone(); }}>
      <span aria-hidden className="absolute inset-y-0 left-0 bg-brand-press" style={{ width: x ? x + KNOB : 0 }} />
      <span className="relative pl-12">{hint ? 'เลื่อนปุ่มดำไปทางขวา' : children}</span>
      <span aria-hidden className={`absolute top-1 left-1 grid size-14 place-items-center rounded-[1.15rem] bg-ink text-white ${x ? '' : 'transition-transform motion-reduce:transition-none'}`} style={{ transform: `translateX(${x}px)` }}><Icon name="up" className="size-7 rotate-90" /></span>
    </button>
  );
}
