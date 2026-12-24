import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type CartLine, lineTotal } from '../domain/cart';
import { formatBaht } from '../domain/money';
import type { PayMethod } from '../domain/order';
import { isActive, linesFrom, MAX_LINES, MAX_QTY, type ShopMenu, type WantedLine } from '../domain/table-order';
import { OptionSheet } from '../features/sell/OptionSheet';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { pastelOf } from '../ui/pastel';
import { ProductPhoto } from '../ui/ProductPhoto';
import { codeOf, problemOf, shopCall } from './api';
import { CartSheet } from './CartSheet';
import { MyOrders } from './MyOrders';
import { useOrders } from './use-orders';

const BEST = 'best';
const wantedOf = (l: CartLine): WantedLine => ({ productId: l.productId, optionIds: l.options.map((o) => o.optionId), qty: l.qty, note: l.note });
const sameItem = (a: CartLine, b: CartLine) => {
  const [x, y] = [wantedOf(a), wantedOf(b)];
  return x.productId === y.productId && x.note === y.note && x.optionIds.join() === y.optionIds.join();
};

/** หน้าที่ลูกค้าเห็นหลังสแกน QR ที่โต๊ะ */
export function CustomerApp() {
  const [code] = useState(() => decodeURIComponent(window.location.pathname.split('/')[2] ?? ''));
  const [menu, setMenu] = useState<ShopMenu | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const loadMenu = useCallback(async () => {
    try {
      setMenu(await shopCall<ShopMenu>('menu', { code }));
      setProblem(null);
    } catch (e) {
      setProblem(problemOf(e));
      if (codeOf(e) === 'BAD_LINK') setMenu(null);
    }
  }, [code]);
  // ลูกค้าอาจเปิดหน้าค้างไว้นาน กลับมาแล้วต้องเห็นของหมดและราคาล่าสุด
  useEffect(() => {
    const look = () => { if (!document.hidden) void loadMenu(); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [loadMenu]);
  useEffect(() => { if (menu) document.title = `${menu.shopName} โต๊ะ ${menu.table}`; }, [menu]);

  if (menu) return <Shop code={code} menu={menu} reload={loadMenu} />;
  return (
    <main className="mx-auto flex h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      {problem ? <><p role="alert" className="text-xl font-semibold">{problem}</p><button className="btn-main min-h-14 px-8" onClick={() => void loadMenu()}>ลองอีกครั้ง</button></>
        : <p role="status" className="text-lg text-stone-600">กำลังเปิดเมนู…</p>}
    </main>
  );
}

function useCustomerCart(code: string) {
  const key = `chatam-cart-${code}`;
  const [lines, setLines] = useState<CartLine[]>(() => {
    try { return JSON.parse(sessionStorage.getItem(key) ?? '[]') as CartLine[]; } catch { return []; }
  });
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(lines)); } catch { /* เก็บไม่ได้ก็ยังสั่งได้ */ } }, [key, lines]);
  return [lines, setLines] as const;
}

function Shop({ code, menu, reload }: { code: string; menu: ShopMenu; reload: () => Promise<void> }) {
  const [lines, setLines] = useCustomerCart(code);
  const { orders, remember, refresh } = useOrders();
  const [category, setCategory] = useState(BEST);
  const [productId, setProductId] = useState<string | null>(null);
  const [view, setView] = useState<'menu' | 'orders'>('menu');
  const [cartOpen, setCartOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef({ content: '', id: '' });

  /** ราคาและของหมดตามเมนูล่าสุดเสมอ gone คือรายการที่สั่งไม่ได้แล้ว */
  const cart = useMemo(() => lines.map((line) => {
    const fresh = linesFrom(menu, [wantedOf(line)])?.[0];
    return { line: fresh ? { ...fresh, id: line.id } : line, gone: !fresh };
  }), [lines, menu]);
  const total = cart.reduce((s, c) => s + (c.gone ? 0 : lineTotal(c.line)), 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const active = orders.filter(isActive);

  const add = (line: CartLine) => {
    const same = lines.find((l) => sameItem(l, line));
    if (!same && lines.length >= MAX_LINES) return setError(`สั่งได้ครั้งละไม่เกิน ${MAX_LINES} รายการ`);
    setLines(same ? lines.map((l) => (l === same ? { ...l, qty: Math.min(MAX_QTY, l.qty + line.qty) } : l)) : [...lines, { ...line, qty: Math.min(MAX_QTY, line.qty) }]);
  };
  const setQty = (id: string, qty: number) => setLines(qty < 1 ? lines.filter((l) => l.id !== id) : lines.map((l) => (l.id === id ? { ...l, qty } : l)));

  const send = async (payMethod: PayMethod, note: string) => {
    const order = { code, lines: cart.map((c) => wantedOf(c.line)), note, payMethod, total };
    // เนื้อหาเดิมใช้รหัสเดิม กดซ้ำจึงไม่เกิดสองออเดอร์
    const content = JSON.stringify(order);
    if (attempt.current.content !== content) attempt.current = { content, id: crypto.randomUUID() };
    const { id } = attempt.current;
    setBusy(true);
    setError(null);
    remember(id);
    try {
      await shopCall('order', { ...order, id });
      attempt.current = { content: '', id: '' };
      setLines([]);
      setCartOpen(false);
      setView('orders');
      await refresh().catch(() => {});
    } catch (e) {
      setError(problemOf(e));
      if (codeOf(e)) await reload();
    } finally {
      setBusy(false);
    }
  };

  const best = menu.bestSellers.flatMap((id) => menu.products.filter((p) => p.id === id));
  const sorted = menu.categories.flatMap((c) => menu.products.filter((p) => p.categoryId === c.id));
  const products = category === BEST ? [...best, ...sorted.filter((p) => !best.includes(p))] : sorted.filter((p) => p.categoryId === category);
  const product = menu.products.find((p) => p.id === productId);

  return (
    <div className="mx-auto flex h-dvh max-w-3xl flex-col">
      <header className="m-3 mb-0 flex items-center justify-between gap-3 rounded-[1.75rem] bg-brand py-3 pr-3 pl-5">
        <div className="min-w-0"><h1 className="truncate text-xl font-semibold">{menu.shopName}</h1><p>สั่งได้จากโต๊ะนี้เลย</p></div>
        <p className="shrink-0 rounded-2xl bg-ink px-4 py-2 text-xl font-bold text-white">โต๊ะ {menu.table}</p>
      </header>
      {view === 'orders' ? <MyOrders orders={orders} onChange={refresh} onMenu={() => setView('menu')} /> : (
        <>
          {!menu.open && <p role="status" className="m-3 mb-0 rounded-2xl bg-amber-200 px-4 py-3 text-center font-semibold">ร้านพักรับออเดอร์จากมือถืออยู่ สั่งที่เคาน์เตอร์ได้</p>}
          {orders.length > 0 && (
            <button className={`${active.length > 0 ? 'btn-dark' : 'btn-soft'} m-3 mb-0 min-h-14 justify-between`} onClick={() => setView('orders')}>
              <span>{active.length === 0 ? 'ออเดอร์ของคุณ' : active.some((o) => o.state === 'pay') ? 'มีออเดอร์รอจ่ายเงิน' : active.some((o) => o.state === 'checking') ? 'ร้านกำลังเช็กเงิน' : `กำลังทำ คิว ${active[0]!.queueNo}`}</span><span>ดู</span>
            </button>
          )}
          <div className="flex shrink-0 gap-2 overflow-x-auto p-3">
            {[{ id: BEST, name: best.length > 0 ? 'ขายดี' : 'ทั้งหมด' }, ...menu.categories].map((c) => (
              <button key={c.id} className="chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>{c.name}</button>
            ))}
          </div>
          <main className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3 overflow-y-auto px-3 pb-3">
            {products.length === 0 && <p className="col-span-full p-8 text-center text-stone-600">ยังไม่มีเมนูในหมวดนี้</p>}
            {products.map((p) => (
              <button key={p.id} disabled={p.soldOut || !menu.open} onClick={() => setProductId(p.id)} style={{ backgroundColor: p.soldOut ? undefined : pastelOf(p.id) }}
                className="flex flex-col gap-1 rounded-[1.75rem] bg-panel p-3 pb-2.5 text-left -outline-offset-2 active:brightness-95 disabled:text-stone-600">
                <span className="min-h-[2.6em] w-full px-1 leading-[1.3] font-semibold wrap-break-word">{p.name}</span>{' '}
                <ProductPhoto catalog={menu} product={p} photos="/api/shop/images" className="aspect-3/2 w-full rounded-2xl" />
                <span className="mt-auto flex min-h-9 w-full items-center justify-between pl-1">
                  {p.soldOut ? <span className="rounded-xl bg-red-700 px-3 py-0.5 font-semibold text-white">หมด</span> : (
                    <>
                      <span className="text-xl font-bold tabular-nums"><span aria-hidden>฿</span>{formatBaht(p.price)}</span>
                      {menu.open && <span aria-hidden className="grid h-9 w-11 place-items-center rounded-xl bg-ink text-white"><Icon name="plus" className="size-5" /></span>}
                    </>
                  )}
                </span>
              </button>
            ))}
          </main>
          {count > 0 && (
            <div className="p-3 pt-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button className="btn-main min-h-14 w-full justify-between text-lg" onClick={() => { setError(null); setCartOpen(true); }}><span>ดูตะกร้า {count} ชิ้น</span><span>{formatBaht(total)} บาท</span></button>
            </div>
          )}
        </>
      )}
      {product && <OptionSheet catalog={menu} product={product} onClose={() => setProductId(null)} onAdd={(line) => { add(line); setProductId(null); }} />}
      {cartOpen && count > 0 && <CartSheet cart={cart} total={total} menu={menu} busy={busy} error={error} onQty={setQty} onSend={(m, note) => void send(m, note)} onClose={() => { if (!busy) setCartOpen(false); }} />}
      {error && !cartOpen && <Dialog title="เพิ่มไม่ได้" onClose={() => setError(null)}><p>{error}</p></Dialog>}
    </div>
  );
}
