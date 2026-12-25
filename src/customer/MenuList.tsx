import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import type { Product } from '../domain/api';
import { formatBaht } from '../domain/money';
import type { ShopMenu } from '../domain/table-order';
import { Icon } from '../ui/Icon';
import { pastelOf } from '../ui/pastel';
import { ProductPhoto } from '../ui/ProductPhoto';

const BEST = 'best';
/** ความสูงของแถบหมวดที่ติดขอบบน */
const TABS_H = 72;

type Props = { menu: ShopMenu; /** จำนวนในตะกร้าของแต่ละเมนู */ counts: Map<string, number>; onPick: (p: Product) => void; /** ส่วนบนที่เลื่อนหายไปได้ */ children: ReactNode };
export function MenuList({ menu, counts, onPick, children }: Props) {
  const box = useRef<HTMLElement>(null);
  const best = menu.bestSellers.flatMap((id) => menu.products.filter((p) => p.id === id)).slice(0, 8);
  const sections = [
    ...(best.length > 0 ? [{ id: BEST, name: 'ขายดี', products: best }] : []),
    ...menu.categories.map((c) => ({ id: c.id, name: c.name, products: menu.products.filter((p) => p.categoryId === c.id) })).filter((s) => s.products.length > 0),
  ];
  const { at, go, tabs } = useSpy(box, sections.map((s) => s.id).join(' '));
  const card = (p: Product, className: string) => <MenuCard key={p.id} menu={menu} product={p} count={counts.get(p.id) ?? 0} className={className} onPick={() => onPick(p)} />;
  return (
    <main ref={box} className="relative min-h-0 flex-1 overflow-y-auto pb-4">
      {children}
      {sections.length > 1 && (
        <div ref={tabs} className="sticky top-0 z-10 flex gap-2 overflow-x-auto bg-white p-3 [scrollbar-width:none]">
          {sections.map((s) => <button key={s.id} data-tab={s.id} className="chip" aria-pressed={at === s.id} onClick={() => go(s.id)}>{s.name}</button>)}
        </div>
      )}
      {sections.length === 0 && <p className="p-8 text-center text-stone-600">ร้านยังไม่มีเมนู</p>}
      {sections.map((s) => (
        <section key={s.id} data-section={s.id} aria-label={s.name} className="mb-6 last:mb-0" style={{ scrollMarginTop: TABS_H }}>
          <h2 className="px-5 pb-2 text-xl font-semibold">{s.name}</h2>
          {s.id === BEST
            ? <div className="flex gap-3 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">{s.products.map((p) => card(p, 'w-40 shrink-0'))}</div>
            : <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3 px-3 max-[343px]:grid-cols-2">{s.products.map((p) => card(p, ''))}</div>}
        </section>
      ))}
    </main>
  );
}

/** หมวดที่กำลังดูอยู่ตามตำแหน่งที่เลื่อน และเลื่อนไปหมวดที่กด */
function useSpy(box: RefObject<HTMLElement | null>, ids: string) {
  const [at, setAt] = useState(ids.split(' ')[0]!);
  const tabs = useRef<HTMLDivElement>(null);
  const going = useRef(0);
  const find = (id: string) => [...box.current!.querySelectorAll<HTMLElement>('[data-section]')].find((el) => el.dataset.section === id);
  useEffect(() => {
    const el = box.current!;
    const look = () => {
      if (Date.now() < going.current) return; // กำลังเลื่อนไปหมวดที่กด ไม่ให้แท็บกระพริบผ่านหมวดระหว่างทาง
      const all = [...el.querySelectorAll<HTMLElement>('[data-section]')];
      const top = el.getBoundingClientRect().top + TABS_H + 24;
      const end = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
      const now = end ? all.at(-1) : all.filter((s) => s.getBoundingClientRect().top <= top).at(-1) ?? all[0];
      if (now) setAt(now.dataset.section!);
    };
    const settle = () => { going.current = 0; };
    look();
    el.addEventListener('scroll', look, { passive: true });
    el.addEventListener('scrollend', settle);
    return () => { el.removeEventListener('scroll', look); el.removeEventListener('scrollend', settle); };
  }, [box, ids]);
  useEffect(() => {
    const strip = tabs.current;
    const tab = strip && [...strip.children].find((c) => (c as HTMLElement).dataset.tab === at) as HTMLElement | undefined;
    if (tab) strip!.scrollTo({ left: tab.offsetLeft - (strip!.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
  }, [at]);
  const go = (id: string) => {
    going.current = Date.now() + 1000;
    setAt(id);
    find(id)?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  return { at, go, tabs };
}

function MenuCard({ menu, product: p, count, className, onPick }: { menu: ShopMenu; product: Product; count: number; className: string; onPick: () => void }) {
  return (
    <button disabled={p.soldOut || !menu.open} onClick={onPick} style={{ backgroundColor: p.soldOut ? undefined : pastelOf(p.id) }}
      className={`flex flex-col rounded-[1.75rem] bg-panel p-3 text-left -outline-offset-2 active:brightness-95 disabled:text-stone-600 ${className}`}>
      <ProductPhoto catalog={menu} product={p} photos="/api/shop/images" className="h-24 w-full rounded-2xl" />
      <span className="mt-2 w-full px-1 leading-snug font-semibold wrap-break-word">{p.name}</span>{' '}
      <span className="mt-auto flex min-h-11 w-full items-end justify-between pt-1 pl-1">
        {p.soldOut ? <span className="rounded-xl bg-red-700 px-3 py-0.5 font-semibold text-white">หมด</span> : (
          <>
            <span className="text-xl leading-9 font-bold tabular-nums"><span aria-hidden>฿</span>{formatBaht(p.price)}</span>
            {menu.open && (count > 0
              ? <span className="grid h-9 min-w-11 place-items-center rounded-xl bg-brand px-2 text-lg font-bold tabular-nums"><span className="sr-only">ในตะกร้า </span>{count}</span>
              : <span aria-hidden className="grid h-9 w-11 place-items-center rounded-xl bg-ink text-white"><Icon name="plus" className="size-5" /></span>)}
          </>
        )}
      </span>
    </button>
  );
}
