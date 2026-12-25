import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { BADGES, type Product } from '../domain/api';
import { drinkIds } from '../domain/drinks';
import type { ShopMenu } from '../domain/table-order';
import { MenuArt } from '../ui/MenuArt';
import { cupOf, pastelOf } from '../ui/pastel';
import { PHOTOS, Pill, Price } from './ui';

const BEST = 'best';
const MAX_BEST = 6;
/** ความสูงของแถบหมวดที่ติดขอบบน */
const TABS_H = 72;

type Props = { menu: ShopMenu; /** จำนวนในตะกร้าของแต่ละเมนู */ counts: Map<string, number>; onPick: (p: Product) => void; /** ส่วนบนที่เลื่อนหายไปได้ */ children: ReactNode };
export function MenuList({ menu, counts, onPick, children }: Props) {
  const box = useRef<HTMLElement>(null);
  const drinks = drinkIds(menu);
  const badged = menu.products.filter((p) => p.badge && !p.soldOut);
  const best = [...new Set([...badged, ...menu.bestSellers.flatMap((id) => menu.products.filter((p) => p.id === id && !p.soldOut))])].slice(0, MAX_BEST);
  const sections = [
    ...(best.length > 0 ? [{ id: BEST, name: 'แนะนำวันนี้', products: best }] : []),
    ...menu.categories.map((c) => ({ id: c.id, name: c.name, products: menu.products.filter((p) => p.categoryId === c.id) })).filter((s) => s.products.length > 0),
  ];
  const { at, go, tabs } = useSpy(box, sections.map((s) => s.id).join(' '));

  return (
    <main ref={box} className="relative min-h-0 flex-1 overflow-y-auto pb-28 [scrollbar-width:none]">
      {children}
      {sections.length > 1 && (
        <div ref={tabs} className="sticky top-0 z-10 flex gap-2 overflow-x-auto bg-white px-4 py-3 [scrollbar-width:none]">
          {sections.map((s) => <button key={s.id} data-tab={s.id} className="chip" aria-pressed={at === s.id} onClick={() => go(s.id)}>{s.name}</button>)}
        </div>
      )}
      {sections.length === 0 && <p className="p-8 text-center text-stone-600">ร้านยังไม่มีเมนู</p>}
      {sections.map((s) => (
        <section key={s.id} data-section={s.id} aria-label={s.name} className="mb-6 last:mb-0" style={{ scrollMarginTop: TABS_H }}>
          <h2 className="px-4 pb-3 text-xl font-bold">{s.name}</h2>
          <div className="grid grid-cols-2 gap-2.5 px-4 sm:grid-cols-3">{s.products.map((p) => <MenuCard key={p.id} menu={menu} product={p} drink={drinks.has(p.id)} count={counts.get(p.id) ?? 0} onPick={() => onPick(p)} />)}</div>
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

const badgeOf = (menu: ShopMenu, p: Product) => (p.badge ? BADGES[p.badge] : menu.bestSellers.slice(0, 3).includes(p.id) ? 'ขายดี' : null);

function MenuCard({ menu, product: p, drink, count, onPick }: { menu: ShopMenu; product: Product; drink: boolean; count: number; onPick: () => void }) {
  const badge = badgeOf(menu, p);
  const dim = p.soldOut ? 'opacity-40 grayscale' : '';
  return (
    <button disabled={p.soldOut || !menu.open} onClick={onPick} style={{ backgroundColor: p.soldOut ? undefined : pastelOf(p.id) }}
      className="relative flex min-h-41 flex-col items-start overflow-hidden rounded-[1.75rem] bg-panel p-3 text-left leading-snug -outline-offset-2 active:brightness-95 disabled:text-stone-600">
      {p.imageId ? <img src={`${PHOTOS}/${p.imageId}`} alt="" loading="lazy" className={`absolute right-0 bottom-0 h-[60%] w-[58%] rounded-tl-[1.75rem] object-cover ${dim}`} />
        : <MenuArt drink={drink} tint={cupOf(p.id)} className={`absolute right-1 bottom-1.5 h-[56%] ${dim}`} />}
      <span className={`relative font-semibold wrap-break-word ${count > 0 ? 'pr-8' : ''}`}>{p.name}</span>{' '}
      {badge && !p.soldOut && <span className="relative mt-1"><Pill className="bg-white px-2.5 py-0.5 text-xs">{badge}</Pill></span>}{' '}
      <span className={`relative mt-auto rounded-xl px-2.5 py-0.5 font-bold ${p.soldOut ? 'bg-red-700 text-white' : 'bg-white'}`}>{p.soldOut ? 'หมด' : <Price v={p.price} />}</span>
      {count > 0 && <span className="absolute top-2.5 right-2.5 grid h-7 min-w-7 place-items-center rounded-full bg-brand px-1.5 text-sm font-bold tabular-nums"><span className="sr-only">ในตะกร้า </span>{count}</span>}
    </button>
  );
}
