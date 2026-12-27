import { type ReactNode, useState } from 'react';
import type { Catalog } from '../../domain/api';
import type { DeliveryDraft } from '../../domain/delivery';
import { feeFor } from '../../domain/delivery-fee';
import { drinkIds } from '../../domain/drinks';
import { priceSale } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import type { PaidBy } from '../../domain/order';
import { isPromptPayId } from '../../domain/promptpay';
import { useCatalog, useIsMainDevice } from '../../local/catalog';
import { lookUp } from '../members/lookup';
import { useConnection } from '../../local/connection';
import { blockOf, type Rounds, useRounds } from '../delivery/use-rounds';
import { CartPanel } from './CartPanel';
import { OptionSheet } from './OptionSheet';
import type { PayBlocks } from './PayPanel';
import { PaymentSheet } from './PaymentSheet';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { pastelOf } from '../../ui/pastel';
import { ProductPhoto } from '../../ui/ProductPhoto';
import { useCart } from './use-cart';

export function SellScreen({ header }: { header?: ReactNode }) {
  const catalog = useCatalog();
  return catalog ? <Sell catalog={catalog} header={header} /> : null;
}

/** รอบอาจเต็มหรือออกไปแล้วระหว่างคีย์บิลหรือพักบิลไว้ */
function deliveryProblem(draft: DeliveryDraft | null, r: Rounds): string | null {
  if (!draft) return 'ใส่ที่อยู่และรอบส่งก่อน';
  const round = r.rounds.find((x) => x.depart === draft.depart);
  return draft.day === r.day && round && blockOf(r, round) === null ? null : `รอบ ${draft.depart} รับเพิ่มไม่ได้แล้ว เลือกรอบใหม่`;
}

/** delivery เป็น undefined เมื่อไม่ใช่บิลจัดส่ง */
function payBlocks(input: { online: boolean; isMain: boolean; total: number; promptpayId: string; delivery: string | null | undefined }): PayBlocks {
  const wait = input.delivery === undefined ? null : !input.online ? 'รับออเดอร์จัดส่งไม่ได้ตอนไม่มีเน็ต' : input.delivery;
  if (wait) return { cash: wait, promptpay: wait };
  if (!input.online && !input.isMain) return { cash: 'ขายออฟไลน์ได้เฉพาะเครื่องหลัก', promptpay: 'ขายออฟไลน์ได้เฉพาะเครื่องหลัก' };
  const promptpay = !input.online ? 'พร้อมเพย์ใช้ไม่ได้ตอนไม่มีเน็ต'
    : !isPromptPayId(input.promptpayId) ? 'ยังไม่ได้ใส่หมายเลขพร้อมเพย์ในหน้าตั้งค่า'
    : input.total === 0 ? 'บิลนี้ไม่มียอดให้โอน กดเงินสดเพื่อบันทึก' : null;
  return { cash: input.delivery !== undefined && input.total > 0 ? 'บิลจัดส่งรับเฉพาะพร้อมเพย์' : null, promptpay };
}

const BEST = 'best';
/** ติดป้ายขายดีเฉพาะอันดับต้น ถ้าติดทุกใบจะไม่ช่วยให้หาเร็วขึ้น */
const TOP = 3;
/** ข้อมูลร้านที่เก็บไว้จากรุ่นก่อนยังไม่มีเรื่องแต้ม */
const POINTS_OFF = { on: false, earnPer: 1000, redeemPoints: 100, redeemValue: 5000 };

function Sell({ catalog, header }: { catalog: Catalog; header?: ReactNode }) {
  const saved = useCart(catalog);
  const online = useConnection() === 'online';
  const isMain = useIsMainDevice();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const product = catalog.products.find((p) => p.id === productId);
  const [method, setMethod] = useState<PaidBy | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const best = catalog.bestSellers.flatMap((id) => catalog.products.filter((p) => p.id === id));
  const byCategory = catalog.categories.flatMap((c) => catalog.products.filter((p) => p.categoryId === c.id));
  // ขายดีนำหน้า แต่ยังเห็นเมนูที่เหลือต่อท้ายในหน้าเดียว
  const active = category ?? BEST;
  const wanted = search.trim().toLocaleLowerCase();
  const products = wanted ? byCategory.filter((p) => p.name.toLocaleLowerCase().includes(wanted))
    : active === BEST ? [...best, ...byCategory.filter((p) => !best.includes(p))] : catalog.products.filter((p) => p.categoryId === active);
  const rules = catalog.settings.points ?? POINTS_OFF;
  const rounds = useRounds(catalog);
  const goods = priceSale(saved, rules, drinkIds(catalog));
  // ของในบิลเปลี่ยนได้หลังใส่ที่อยู่ ค่าส่งจึงคิดใหม่ทุกครั้ง ยกเว้นราคาที่เจ้าของพิมพ์เอง
  const home = saved.delivery;
  const cart = { ...saved, delivery: home && !home.typed ? { ...home, fee: feeFor(rounds.rules, goods.total, home.meters ?? null).fee } : home };
  const delivering = cart.service === 'delivery';
  // ส่วนลดและแต้มไม่คิดจากค่าส่ง
  const price = { ...goods, total: goods.total + (delivering ? cart.delivery?.fee ?? 0 : 0) };
  const { total } = price;
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** แต้มอาจถูกใช้จากบิลอื่นหลังเลือกสมาชิก จึงเช็กอีกครั้งก่อนรับเงิน */
  const pay = async (next: PaidBy) => {
    if (!cart.member || !price.member?.used) return setMethod(next);
    setChecking(true);
    try {
      const fresh = await lookUp(cart.member.phone);
      if ((fresh?.balance ?? 0) >= price.member.used) return setMethod(next);
      cart.setMember({ ...cart.member, balance: fresh?.balance ?? 0 });
      setNotice('แต้มของลูกค้าเปลี่ยนไปและไม่พอแล้ว บิลกลับเป็นราคาก่อนใช้แต้ม');
    } catch {
      cart.setUsePoints(false);
      setNotice('เช็กแต้มไม่ได้ จึงยังแลกแต้มไม่ได้ บิลกลับเป็นราคาก่อนใช้แต้ม');
    } finally {
      setChecking(false);
    }
  };
  const blocks = payBlocks({ delivery: delivering ? deliveryProblem(cart.delivery, rounds) : undefined, online, isMain, total, promptpayId: catalog.settings.promptpayId });
  const cups = cart.lines.reduce((s, l) => s + l.qty, 0);
  const chips = [{ id: BEST, name: best.length > 0 ? 'ขายดี' : 'ทั้งหมด' }, ...catalog.categories];

  return (
    <div className="flex h-full min-w-0 gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {/* แท็บเล็ตเอาช่องค้นหาไว้แถวเดียวกับหัวข้อ เห็นเมนูเพิ่มอีกแถว */}
        <div className="flex shrink-0 flex-col gap-3 md:flex-row md:items-center">
        <div className="min-w-0 empty:hidden md:max-w-[45%] md:shrink-0">{header}</div>
        <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-[1.25rem] bg-panel px-5 focus-within:outline-2 max-md:flex-none">
          <Icon name="search" />
          <input type="search" aria-label="ค้นหาเมนู" placeholder="ค้นหาเมนู" className="min-h-12 min-w-0 flex-1 bg-transparent outline-none" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        </div>
        <div className="flex shrink-0 gap-2 overflow-x-auto">
          {chips.map((c) => (
            <button key={c.id} aria-pressed={!wanted && active === c.id} onClick={() => { setCategory(c.id); setSearch(''); }}
              className="chip">{c.name}</button>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(max(9.25rem,11.5vw),1fr))] gap-3 overflow-y-auto rounded-[1.75rem]">
          {catalog.products.length === 0 && <p className="col-span-full p-8 text-center text-stone-600">ยังไม่มีเมนู เพิ่มได้ที่แท็บเมนู</p>}
          {wanted && products.length === 0 && catalog.products.length > 0 && <p className="col-span-full p-8 text-center text-stone-600">ไม่พบเมนูที่ค้นหา</p>}
          {products.map((p) => (
            <button key={p.id} disabled={p.soldOut} onClick={() => setProductId(p.id)}
              style={{ backgroundColor: p.soldOut ? undefined : pastelOf(p.id) }}
              className="relative flex flex-col gap-1 rounded-[1.75rem] bg-panel p-3 pb-2.5 text-left -outline-offset-2 active:brightness-95 disabled:text-stone-600">
              <span className="min-h-[2.6em] w-full px-1 leading-[1.3] font-semibold wrap-break-word">{p.name}</span>{' '}
              <ProductPhoto catalog={catalog} product={p} className="aspect-3/2 w-full rounded-2xl" />
              {best.indexOf(p) >= 0 && best.indexOf(p) < TOP && !p.soldOut && <span aria-hidden className="absolute top-16 left-4 rounded-lg bg-white px-2 py-0.5 text-sm font-semibold">ขายดี</span>}
              <span className="mt-auto flex min-h-9 w-full items-center justify-between pl-1">
                {p.soldOut ? <span className="rounded-xl bg-red-700 px-3 py-0.5 font-semibold text-white">หมด</span> : (
                  <>
                    <span className="text-xl font-bold tabular-nums"><span aria-hidden>฿</span>{formatBaht(p.price)}</span>
                    <span aria-hidden className="grid h-9 w-11 place-items-center rounded-xl bg-ink text-white"><Icon name="plus" className="size-5" /></span>
                  </>
                )}
              </span>
            </button>
          ))}
        </div>
        <button className="btn-main min-h-14 justify-between text-lg md:hidden" onClick={() => setCartOpen(true)}>
          <span>ดูบิล {cups} ชิ้น</span><span>{formatBaht(total)} บาท</span>
        </button>
      </div>
      <div className={`side-width shrink-0 max-md:fixed max-md:inset-0 max-md:z-10 max-md:w-full ${cartOpen ? '' : 'max-md:hidden'}`}>
        <CartPanel catalog={catalog} cart={cart} price={price} rules={rules} rounds={rounds} busy={checking} blocks={blocks} onPay={(m) => void pay(m)} onBack={() => setCartOpen(false)} />
      </div>
      {product && <OptionSheet catalog={catalog} product={product} onClose={() => setProductId(null)} onAdd={(line) => { cart.add(line); setProductId(null); }} />}
      {productId && !product && <Dialog title="เพิ่มไม่ได้" onClose={() => setProductId(null)}><p>เมนูนี้เลิกขายแล้ว</p></Dialog>}
      {notice && <Dialog title="ยังแลกแต้มไม่ได้" onClose={() => setNotice(null)}><p>{notice}</p></Dialog>}
      {method && (
        <PaymentSheet cart={{ lines: cart.lines, service: cart.service, note: cart.note, member: cart.member, table: cart.table, delivery: cart.delivery }} price={price} method={method} blocks={blocks} settings={catalog.settings}
          onSold={cart.clear} onClose={() => { setMethod(null); setCartOpen(false); }} />
      )}
    </div>
  );
}
