import { useCallback, useEffect, useState } from 'react';
import type { LoginResult } from '../domain/line';
import { SHOP_CODE, type Slots } from '../domain/shop';
import type { ShopMenu } from '../domain/table-order';
import { Dialog } from '../ui/Dialog';
import { AccountPage } from './AccountPage';
import { codeOf, problemOf, shopCall } from './api';
import { CartPage, type Step } from './CartPage';
import { HomeHead, OnlineTop } from './Home';
import { ItemPage } from './ItemPage';
import { MenuList } from './MenuList';
import { newsCount, OrdersPage } from './OrdersPage';
import { PointsPage } from './PointsPage';
import { type Mode, slotKey } from './SlotPicker';
import { TablePage, useTable } from './TablePage';
import { Foot, Price, RoundButton } from './ui';
import { useCart } from './use-cart';
import { takeResult, useMe } from './use-me';
import { useOrders } from './use-orders';
import { useRoute } from './use-route';
import { useStored } from './use-stored';

const FAILED: Partial<Record<LoginResult, string>> = {
  cancelled: 'ยังไม่ได้เข้าสู่ระบบ สั่งต่อได้เลย หรือกดอีกครั้งเมื่อพร้อม',
  again: 'LINE เปิดกลับมาคนละเบราว์เซอร์ กดเข้าสู่ระบบอีกครั้งจากหน้านี้',
  failed: 'เข้าสู่ระบบด้วย LINE ไม่สำเร็จ ลองอีกครั้ง หรือสั่งต่อโดยไม่เข้าสู่ระบบได้',
};
const SLOTS_MS = 30_000;

/** ร้านออนไลน์ และหน้าที่ลูกค้าเห็นหลังสแกน QR ที่โต๊ะ */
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
  const online = code === SHOP_CODE;
  // รอบเต็มหรือปิดรับได้ระหว่างที่เลือกของอยู่
  useEffect(() => {
    if (!online) return;
    const timer = setInterval(() => { if (!document.hidden) void shopCall<Slots>('slots', {}).then((slots) => setMenu((m) => (m?.online ? { ...m, open: slots.pickup.length + slots.delivery.length > 0, online: { ...m.online, slots } } : m)), () => {}); }, SLOTS_MS);
    return () => clearInterval(timer);
  }, [online]);
  useEffect(() => { if (menu) document.title = menu.table ? `${menu.shopName} โต๊ะ ${menu.table}` : `สั่งล่วงหน้า ${menu.shopName}`; }, [menu]);

  if (menu) return <Shop code={code} menu={menu} reload={loadMenu} />;
  return (
    <main className="mx-auto flex h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      {problem ? <><p role="alert" className="text-xl font-semibold">{problem}</p><button className="btn-main min-h-14 px-8" onClick={() => void loadMenu()}>ลองอีกครั้ง</button></>
        : <p role="status" className="text-lg text-stone-600">กำลังเปิดเมนู…</p>}
    </main>
  );
}

const NAMES: Record<Mode, string> = { pickup: 'มารับเอง', delivery: 'จัดส่ง' };
function useSlot(menu: ShopMenu) {
  const [wish, setWish] = useStored<Mode>('chatam-mode', 'pickup');
  const [chosen, setChosen] = useStored<Record<Mode, string>>('chatam-slot', { pickup: '', delivery: '' });
  const slots = menu.online?.slots;
  const modes = (['pickup', 'delivery'] as const).filter((m) => (slots?.[m].length ?? 0) > 0).map((m) => [m, NAMES[m]] as const);
  const mode = modes.some(([m]) => m === wish) ? wish : modes[0]?.[0] ?? 'pickup';
  // รอบที่เลือกไว้ปิดไปแล้วใช้รอบแรกที่ยังว่าง
  const slot = slots?.[mode].find((s) => slotKey(s) === chosen[mode]) ?? slots?.[mode].find((s) => s.left > 0) ?? null;
  return { mode, modes, slot, onMode: setWish, onSlot: (s: { day: string; time: string }) => setChosen({ ...chosen, [mode]: slotKey(s) }) };
}

function Shop({ code, menu, reload }: { code: string; menu: ShopMenu; reload: () => Promise<void> }) {
  const online = menu.online !== null;
  const { route, go, back } = useRoute(online ? 'home' : 'table');
  const { me = null, reload: reloadMe } = useMe();
  const { orders, remember, refresh: refreshOrders, recent } = useOrders();
  const table = useTable(code, recent, !online);
  const cart = useCart(code, menu);
  const round = useSlot(menu);
  const [since] = useStored(`chatam-since-${code}`, Date.now());
  const [result] = useState(takeResult);
  const [error, setError] = useState(result ? FAILED[result] ?? null : null);
  useEffect(() => { if (result === 'ok') go('account'); }, [result, go]);

  const refresh = async () => { await Promise.all([online ? refreshOrders() : table.refresh(), reloadMe()]); };
  // โต๊ะสั่งจบในหน้าตะกร้า ร้านออนไลน์มีสามขั้น
  const buying = route.page === 'cart' || route.page === 'receive' || route.page === 'pay' ? route.page : null;
  const step: Step | null = buying && (!online || cart.count === 0) ? 'cart' : buying;
  /** ย้อนกลับจากหน้าออเดอร์ต้องไม่เจอขั้นตอนที่สั่งไปแล้ว */
  const sent = () => {
    const next = () => go(online ? 'orders' : 'table', { replace: true });
    if (route.page !== 'pay') return next();
    window.addEventListener('popstate', next, { once: true });
    window.history.go(-2);
  };
  const shown = online ? orders : table.view?.orders ?? [];
  const product = route.page === 'item' ? menu.products.find((p) => p.id === route.item && !p.soldOut) : undefined;
  const editing = route.line ? cart.items.find((c) => c.line.id === route.line)?.line : undefined;
  const atTable = !online && route.page !== 'menu' && route.page !== 'item' && route.page !== 'cart';
  const covered = !['home', 'table', 'menu'].includes(route.page);
  const news = newsCount(shown);

  return (
    <div className="relative mx-auto h-dvh max-w-2xl overflow-hidden bg-white">
      {/* หน้าเมนูค้างอยู่ข้างใต้ ปิดหน้าเมนูย่อยแล้วกลับมาที่เดิม */}
      <div className="flex h-full flex-col" inert={covered} aria-hidden={covered || undefined}>
        {atTable ? <TablePage code={code} menu={menu} me={me} since={since} view={table.view} refresh={table.refresh} onStart={() => go('menu')} onOrders={() => go('orders')} onAccount={() => go('account')} /> : (
          <>
            <MenuList menu={menu} counts={cart.counts} onPick={(p) => go('item', { item: p.id })}>
              {online ? (
                <>
                  <HomeHead menu={menu} me={me} news={news} onOrders={() => go('orders')} onPoints={() => go('points')} onAccount={() => go('account')} />
                  {!menu.open && <p role="status" className="mx-4 mt-3 rounded-2xl bg-amber-200 px-4 py-3 text-center font-semibold">ตอนนี้ร้านยังไม่เปิดรับสั่งล่วงหน้า</p>}
                  <OnlineTop menu={menu} {...round} onItem={(item) => go('item', { item })} onPoints={() => go('points')} />
                </>
              ) : (
                <header className="flex items-center gap-3 px-4 pt-3"><RoundButton icon="back" label="กลับ" onClick={back} /><h1 className="min-w-0 flex-1 truncate text-center text-xl font-bold">เมนู</h1><span className="rounded-full bg-ink px-4 py-2 font-semibold text-white">โต๊ะ {menu.table}</span></header>
              )}
            </MenuList>
            {cart.count > 0 && (
              <Foot>
                <button className="flex min-h-15 w-full items-center gap-3 rounded-[1.75rem] bg-ink py-2 pr-4 pl-2.5 text-left text-white shadow-xl active:bg-stone-800" onClick={() => go('cart')}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-[0.9rem] bg-brand font-bold text-ink tabular-nums">{cart.count}</span>{' '}
                  <span className="min-w-0 flex-1 leading-snug"><span className="block font-semibold">ดูตะกร้า</span>{round.slot && <span className="block truncate text-sm text-stone-300">{round.mode === 'pickup' ? `รอบรับ ${round.slot.time} · ${round.slot.orders ? `คิวก่อนหน้า ${round.slot.orders} คิว` : 'ยังไม่มีคิว'}` : `รอบส่ง ${round.slot.time}`}</span>}</span>
                  <b className="text-lg"><Price v={cart.total} /></b>
                </button>
              </Foot>
            )}
          </>
        )}
      </div>
      {product && <ItemPage key={product.id} menu={menu} product={product} editing={editing} onBack={back} onAdd={(line) => { if (editing) { cart.replace(editing.id, line); back(); return; } const no = cart.add(line); if (no) setError(no); else back(); }} />}
      {route.page === 'item' && !product && <Gone onBack={back} />}
      {step && <CartPage code={code} menu={menu} cart={cart} me={me} online={online ? round : null} remember={remember} step={step} onStep={go} onEdit={(line) => go('item', { item: line.productId, line: line.id })} reload={reload} onBack={back} onSent={() => { sent(); void refresh().catch(() => {}); }} />}
      {route.page === 'orders' && <OrdersPage menu={menu} orders={shown} signedIn={me?.state === 'member'} refresh={refresh} onBack={back} />}
      {route.page === 'points' && <PointsPage code={code} me={me} rules={menu.points} reload={reloadMe} onAccount={() => go('account')} onBack={back} />}
      {route.page === 'account' && <AccountPage code={code} menu={menu} me={me} reload={reloadMe} onBack={back} />}
      {error && <Dialog title={result && error === FAILED[result] ? 'เข้าสู่ระบบด้วย LINE' : 'เพิ่มไม่ได้'} onClose={() => setError(null)}><p>{error}</p></Dialog>}
    </div>
  );
}

const Gone = ({ onBack }: { onBack: () => void }) => <div className="absolute inset-0 z-20 grid place-content-center gap-4 bg-white p-6 text-center"><p role="alert" className="text-lg font-semibold">เมนูนี้เพิ่งหมด</p><button className="btn-main min-h-14" onClick={onBack}>ดูเมนูอื่น</button></div>;
