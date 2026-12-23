import { useState } from 'react';
import type { Catalog, Product } from '../../domain/api';
import { priceCart } from '../../domain/cart';
import { formatBaht } from '../../domain/money';
import type { PayMethod } from '../../domain/order';
import { isPromptPayId } from '../../domain/promptpay';
import { useCatalog, useIsMainDevice } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { CartPanel, type PayBlocks } from './CartPanel';
import { OptionSheet } from './OptionSheet';
import { PaymentSheet } from './PaymentSheet';
import { useCart } from './use-cart';

export function SellScreen() {
  const catalog = useCatalog();
  return catalog ? <Sell catalog={catalog} /> : null;
}

function payBlocks(input: { online: boolean; isMain: boolean; total: number; promptpayId: string }): PayBlocks {
  if (!input.online && !input.isMain) return { cash: 'ขายออฟไลน์ได้เฉพาะเครื่องหลัก', promptpay: 'ขายออฟไลน์ได้เฉพาะเครื่องหลัก' };
  const promptpay = !input.online ? 'พร้อมเพย์ใช้ไม่ได้ตอนไม่มีเน็ต'
    : !isPromptPayId(input.promptpayId) ? 'ยังไม่ได้ใส่หมายเลขพร้อมเพย์ในหน้าตั้งค่า'
    : input.total === 0 ? 'บิลนี้ไม่มียอดให้โอน กดเงินสดเพื่อบันทึก' : null;
  return { cash: null, promptpay };
}

const BEST = 'best';

function Sell({ catalog }: { catalog: Catalog }) {
  const cart = useCart(catalog);
  const online = useConnection() === 'online';
  const isMain = useIsMainDevice();
  const [category, setCategory] = useState<string | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [method, setMethod] = useState<PayMethod | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const best = catalog.bestSellers.flatMap((id) => catalog.products.filter((p) => p.id === id));
  const byCategory = catalog.categories.flatMap((c) => catalog.products.filter((p) => p.categoryId === c.id));
  // ขายดีนำหน้า แต่ยังเห็นเมนูที่เหลือต่อท้ายในหน้าเดียว
  const active = category ?? BEST;
  const products = active === BEST ? [...best, ...byCategory.filter((p) => !best.includes(p))] : catalog.products.filter((p) => p.categoryId === active);
  const { total } = priceCart(cart.lines, cart.discount);
  const cups = cart.lines.reduce((s, l) => s + l.qty, 0);
  const chips = [{ id: BEST, name: best.length > 0 ? 'ขายดี' : 'ทั้งหมด' }, ...catalog.categories];

  return (
    <div className="flex h-full min-w-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 gap-2 overflow-x-auto p-3">
          {chips.map((c) => (
            <button key={c.id} aria-pressed={active === c.id} onClick={() => setCategory(c.id)}
              className="btn-soft shrink-0 aria-pressed:border-leaf-700 aria-pressed:bg-leaf-700 aria-pressed:text-white">{c.name}</button>
          ))}
        </div>
        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3 overflow-y-auto px-3 pb-3">
          {catalog.products.length === 0 && <p className="col-span-full p-8 text-center text-stone-600">ยังไม่มีเมนู เพิ่มได้ที่แท็บเมนู</p>}
          {products.map((p) => (
            <button key={p.id} disabled={p.soldOut} onClick={() => setProduct(p)}
              className="flex min-h-28 flex-col justify-between overflow-hidden rounded-2xl border border-stone-300 bg-white p-3 text-left active:bg-leaf-50 disabled:bg-stone-100 disabled:text-stone-500">
              {p.imageId && <img src={`/api/images/${p.imageId}`} alt="" loading="lazy" className="mb-2 h-20 w-full rounded-lg object-cover" />}
              <span className="text-lg leading-snug font-semibold">{p.name}</span>{' '}
              <span className={p.soldOut ? 'font-bold text-red-700' : 'text-lg text-leaf-700'}>{p.soldOut ? 'หมด' : formatBaht(p.price)}</span>
            </button>
          ))}
        </div>
        <button className="btn-main m-3 min-h-14 justify-between text-lg md:hidden" onClick={() => setCartOpen(true)}>
          <span>ดูบิล {cups} แก้ว</span><span>{formatBaht(total)} บาท</span>
        </button>
      </div>
      <div className={`w-72 shrink-0 xl:w-80 border-l border-stone-200 max-md:fixed max-md:inset-0 max-md:z-10 max-md:w-full ${cartOpen ? '' : 'max-md:hidden'}`}>
        <CartPanel cart={cart} blocks={payBlocks({ online, isMain, total, promptpayId: catalog.settings.promptpayId })} onPay={setMethod} onBack={() => setCartOpen(false)} />
      </div>
      {product && <OptionSheet catalog={catalog} product={product} onClose={() => setProduct(null)} onAdd={(line) => { cart.add(line); setProduct(null); }} />}
      {method && (
        <PaymentSheet cart={{ lines: cart.lines, discount: cart.discount, service: cart.service, note: cart.note }} method={method} settings={catalog.settings}
          onSold={cart.clear} onClose={() => { setMethod(null); setCartOpen(false); }} />
      )}
    </div>
  );
}
