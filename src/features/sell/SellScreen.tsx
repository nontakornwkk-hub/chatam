import { type ReactNode, useState } from 'react';
import type { Catalog } from '../../domain/api';
import { priceSale } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import type { PayMethod } from '../../domain/order';
import { isPromptPayId } from '../../domain/promptpay';
import { useCatalog, useIsMainDevice } from '../../local/catalog';
import { lookUp } from '../members/lookup';
import { useConnection } from '../../local/connection';
import { CartPanel, type PayBlocks } from './CartPanel';
import { OptionSheet } from './OptionSheet';
import { PaymentSheet } from './PaymentSheet';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { ProductPhoto } from '../../ui/ProductPhoto';
import { useCart } from './use-cart';

export function SellScreen({ header }: { header?: ReactNode }) {
  const catalog = useCatalog();
  return catalog ? <Sell catalog={catalog} header={header} /> : null;
}

function payBlocks(input: { online: boolean; isMain: boolean; total: number; promptpayId: string }): PayBlocks {
  if (!input.online && !input.isMain) return { cash: 'ขายออฟไลน์ได้เฉพาะเครื่องหลัก', promptpay: 'ขายออฟไลน์ได้เฉพาะเครื่องหลัก' };
  const promptpay = !input.online ? 'พร้อมเพย์ใช้ไม่ได้ตอนไม่มีเน็ต'
    : !isPromptPayId(input.promptpayId) ? 'ยังไม่ได้ใส่หมายเลขพร้อมเพย์ในหน้าตั้งค่า'
    : input.total === 0 ? 'บิลนี้ไม่มียอดให้โอน กดเงินสดเพื่อบันทึก' : null;
  return { cash: null, promptpay };
}

const BEST = 'best';
/** ข้อมูลร้านที่เก็บไว้จากรุ่นก่อนยังไม่มีเรื่องแต้ม */
const POINTS_OFF = { on: false, earnPer: 1000, redeemPoints: 100, redeemValue: 5000 };

function Sell({ catalog, header }: { catalog: Catalog; header?: ReactNode }) {
  const cart = useCart(catalog);
  const online = useConnection() === 'online';
  const isMain = useIsMainDevice();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const product = catalog.products.find((p) => p.id === productId);
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const best = catalog.bestSellers.flatMap((id) => catalog.products.filter((p) => p.id === id));
  const byCategory = catalog.categories.flatMap((c) => catalog.products.filter((p) => p.categoryId === c.id));
  // ขายดีนำหน้า แต่ยังเห็นเมนูที่เหลือต่อท้ายในหน้าเดียว
  const active = category ?? BEST;
  const wanted = search.trim().toLocaleLowerCase();
  const products = wanted ? byCategory.filter((p) => p.name.toLocaleLowerCase().includes(wanted))
    : active === BEST ? [...best, ...byCategory.filter((p) => !best.includes(p))] : catalog.products.filter((p) => p.categoryId === active);
  const rules = catalog.settings.points ?? POINTS_OFF;
  const price = priceSale(cart, rules);
  const { total } = price;
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** แต้มอาจถูกใช้จากบิลอื่นหลังเลือกสมาชิก จึงเช็กอีกครั้งก่อนรับเงิน */
  const pay = async (next: PayMethod) => {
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
  const cups = cart.lines.reduce((s, l) => s + l.qty, 0);
  const chips = [{ id: BEST, name: best.length > 0 ? 'ขายดี' : 'ทั้งหมด' }, ...catalog.categories];

  return (
    <div className="flex h-full min-w-0 gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {header}
        <label className="flex min-h-12 shrink-0 items-center gap-3 rounded-full bg-white px-5 focus-within:outline-2">
          <Icon name="search" />
          <input type="search" aria-label="ค้นหาเมนู" placeholder="ค้นหาเมนู" className="min-h-12 min-w-0 flex-1 bg-transparent outline-none" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div className="flex shrink-0 gap-2 overflow-x-auto">
          {chips.map((c) => (
            <button key={c.id} aria-pressed={!wanted && active === c.id} onClick={() => { setCategory(c.id); setSearch(''); }}
              className="chip">{c.name}</button>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3 overflow-y-auto">
          {catalog.products.length === 0 && <p className="col-span-full p-8 text-center text-stone-600">ยังไม่มีเมนู เพิ่มได้ที่แท็บเมนู</p>}
          {wanted && products.length === 0 && catalog.products.length > 0 && <p className="col-span-full p-8 text-center text-stone-600">ไม่พบเมนูที่ค้นหา</p>}
          {products.map((p) => (
            <button key={p.id} disabled={p.soldOut} onClick={() => setProductId(p.id)}
              className="card relative flex flex-col overflow-hidden text-center active:bg-brand-soft disabled:text-stone-600">
              <ProductPhoto catalog={catalog} product={p} />
              <span className="flex min-h-14 w-full items-center justify-center px-2 py-1.5 leading-snug font-semibold">{p.name}</span>{' '}
              <span className={`absolute top-2 right-2 rounded-full px-3 py-0.5 font-bold ${p.soldOut ? 'bg-red-700 text-white' : 'bg-brand-tint'}`}>{p.soldOut ? 'หมด' : formatBaht(p.price)}</span>
            </button>
          ))}
        </div>
        <button className="btn-main min-h-14 justify-between text-lg md:hidden" onClick={() => setCartOpen(true)}>
          <span>ดูบิล {cups} ชิ้น</span><span>{formatBaht(total)} บาท</span>
        </button>
      </div>
      <div className={`w-80 shrink-0 min-[1600px]:w-md max-md:fixed max-md:inset-0 max-md:z-10 max-md:w-full ${cartOpen ? '' : 'max-md:hidden'}`}>
        <CartPanel cart={cart} price={price} rules={rules} busy={checking} blocks={payBlocks({ online, isMain, total, promptpayId: catalog.settings.promptpayId })} onPay={(m) => void pay(m)} onBack={() => setCartOpen(false)} />
      </div>
      {product && <OptionSheet catalog={catalog} product={product} onClose={() => setProductId(null)} onAdd={(line) => { cart.add(line); setProductId(null); }} />}
      {productId && !product && <Dialog title="เพิ่มไม่ได้" onClose={() => setProductId(null)}><p>เมนูนี้เลิกขายแล้ว</p></Dialog>}
      {notice && <Dialog title="ยังแลกแต้มไม่ได้" onClose={() => setNotice(null)}><p>{notice}</p></Dialog>}
      {method && (
        <PaymentSheet cart={{ lines: cart.lines, service: cart.service, note: cart.note, member: cart.member }} price={price} method={method} settings={catalog.settings}
          onSold={cart.clear} onClose={() => { setMethod(null); setCartOpen(false); }} />
      )}
    </div>
  );
}
