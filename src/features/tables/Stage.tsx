import { useCallback, useEffect, useRef, useState } from 'react';
import type { Spot } from '../../domain/floor';
import { type ShopTable, tableLabel } from '../../domain/table';
import type { TableScene, Thumbs, View } from './scene';

const status = (view: View, t: ShopTable) => (view.food.has(t.id) ? 'กำลังทำ' : null);

/** ปุ่มเลขโต๊ะ ใช้แทนการแตะบนภาพได้ */
export function TableButtons({ view, pressed, onTap }: { view: View; pressed: boolean; onTap: (id: string) => void }) {
  return (
    <ul className="grid grid-cols-3 gap-2">
      {view.tables.map((t) => (
        <li key={t.id}>
          <button aria-label={`${tableLabel(t)}${status(view, t) ? ` ${status(view, t)}` : ''}`} aria-pressed={pressed && t.id === view.selected} onClick={() => onTap(t.id)}
            className="flex min-h-16 w-full flex-col items-center justify-center rounded-[1.25rem] bg-brand-soft px-1 active:bg-brand-tint aria-pressed:bg-brand">
            <span className="max-w-full truncate text-xl font-bold">{t.name}</span>
            <span className={`text-sm ${status(view, t) ? 'font-semibold' : 'text-stone-600'}`}>{status(view, t) ?? `${t.seats} ที่`}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** โหลด three.js ตอนเปิดดูเท่านั้น */
export function Stage({ view, onTap, onThumbs, onMove }: { view: View; onTap: (id: string | null) => void; onThumbs?: (t: Thumbs) => void; /** มีเมื่อให้ลากโต๊ะย้ายที่ได้ */ onMove?: (spots: Map<string, Spot>) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<TableScene | 'failed' | null>(null);
  const calls = useRef({ onTap, onMove });
  const movable = !!onMove;
  useEffect(() => { calls.current = { onTap, onMove }; });
  const ready = useCallback((s: TableScene) => { setScene(s); onThumbs?.(s.thumbs); }, [onThumbs]);
  useEffect(() => {
    let stopped = false;
    let made: TableScene | null = null;
    void (async () => {
      try {
        const [{ createScene }] = await Promise.all([import('./scene'), document.fonts?.load('700 48px Prompt', 'โต๊ะ 1')]);
        if (stopped) return;
        made = createScene(host.current!, (id) => calls.current.onTap(id), movable ? (spots) => calls.current.onMove?.(spots) : undefined);
        ready(made);
      } catch (e) {
        console.warn('3D view unavailable', e);
        if (!stopped) setScene('failed');
      }
    })();
    return () => { stopped = true; made?.dispose(); };
  }, [ready, movable]);
  useEffect(() => { if (scene && scene !== 'failed') scene.update(view); }, [scene, view]);
  const live = scene !== null && scene !== 'failed';
  return (
    <div ref={host} className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-[2rem] bg-radial-[circle_at_50%_35%] from-[#fff8f0] to-[#fbe3cd]">
      {live ? <div aria-hidden className="pointer-events-none absolute inset-0">
          {view.tables.map((t) => (
            <button key={t.id} data-chip={t.id} tabIndex={-1} onClick={() => onTap(t.id)}
              className={`pointer-events-auto touch-none absolute top-0 left-0 min-h-12 min-w-12 rounded-3xl px-4 py-1 leading-tight font-semibold whitespace-nowrap shadow-lg ${status(view, t) ? 'bg-ink text-white' : 'bg-white'} ${t.id === view.selected ? 'outline-3 outline-offset-2 outline-ink' : ''}`}>
              {tableLabel(t)}{status(view, t) && <span className="block text-sm font-medium">{status(view, t)}</span>}
            </button>
          ))}
        </div>
        : <p role="status" className="grid h-full place-items-center p-6 text-center text-stone-600">{scene === 'failed' ? 'เครื่องนี้แสดงภาพ 3 มิติไม่ได้ ใช้ปุ่มเลขโต๊ะแทนได้' : 'กำลังเปิดภาพร้าน…'}</p>}
    </div>
  );
}
