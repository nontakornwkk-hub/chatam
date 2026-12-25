import { useState } from 'react';
import { type CartLine, lineTotal } from '../domain/cart';
import { formatBaht } from '../domain/money';
import type { PayMethod } from '../domain/order';
import { MAX_QTY, type ShopMenu } from '../domain/table-order';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { pastelOf } from '../ui/pastel';
import { ProductPhoto } from '../ui/ProductPhoto';

type Props = {
  cart: { line: CartLine; gone: boolean }[]; total: number; menu: ShopMenu; busy: boolean; error: string | null;
  onQty: (id: string, qty: number) => void; onSend: (payMethod: PayMethod, note: string) => void; onClose: () => void;
};

export function CartSheet({ cart, total, menu, busy, error, onQty, onSend, onClose }: Props) {
  const canTransfer = menu.promptpay && total > 0;
  const [wish, setWish] = useState<PayMethod>('promptpay');
  const [note, setNote] = useState('');
  const method = canTransfer ? wish : 'cash';
  const gone = cart.some((c) => c.gone);
  const step = 'grid size-12 place-items-center rounded-full disabled:opacity-45';
  return (
    <Dialog sheet title="ตะกร้าของคุณ" onClose={onClose}>
      <div className="space-y-5">
        <ul className="divide-y divide-stone-200">
          {cart.map(({ line: l, gone: out }) => {
            const product = menu.products.find((p) => p.id === l.productId);
            return (
              <li key={l.id} className="flex gap-3 py-3 first:pt-0">
                <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl" style={{ backgroundColor: pastelOf(l.productId) }}>
                  {product && <ProductPhoto catalog={menu} product={product} photos="/api/shop/images" className={product.imageId ? 'size-full' : 'size-11'} />}
                </span>
                <div className="min-w-0 flex-1 leading-snug">
                  <p className="font-semibold wrap-break-word">{l.name}</p>
                  {l.options.length > 0 && <p className="text-sm text-stone-700">{l.options.map((o) => o.name).join(', ')}</p>}
                  {l.note && <p className="text-sm text-amber-900">“{l.note}”</p>}
                  {out ? <p className="mt-1 font-semibold text-red-700">หมดหรือเปลี่ยนตัวเลือกแล้ว</p> : <p className="mt-1 font-bold tabular-nums">{formatBaht(lineTotal(l))} บาท</p>}
                </div>
                {out ? <button className="btn-soft shrink-0 self-center" disabled={busy} onClick={() => onQty(l.id, 0)}>เอาออก</button> : (
                  <div className="flex shrink-0 items-center self-center">
                    <button className={step} aria-label={`ลด ${l.name}`} disabled={busy} onClick={() => onQty(l.id, l.qty - 1)}><span className="grid size-9 place-items-center rounded-full bg-ink text-white"><Icon name="minus" className="size-5" /></span></button>
                    <span className="min-w-6 text-center text-lg font-bold tabular-nums">{l.qty}</span>
                    <button className={step} aria-label={`เพิ่ม ${l.name}`} disabled={busy || l.qty >= MAX_QTY} onClick={() => onQty(l.id, l.qty + 1)}><span className="grid size-9 place-items-center rounded-full bg-ink text-white"><Icon name="plus" className="size-5" /></span></button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <label className="block"><span className="mb-1 block font-semibold">บอกร้านเพิ่มเติม</span>
          <input className="field" value={note} maxLength={200} placeholder="เช่น ขอช้อนเพิ่ม" disabled={busy} onChange={(e) => setNote(e.target.value)} />
        </label>
        <fieldset disabled={busy}>
          <legend className="mb-2 font-semibold">จ่ายด้วย</legend>
          <div className="grid grid-cols-2 gap-2">
            {([['promptpay', 'พร้อมเพย์', canTransfer ? 'กดสั่งแล้วเห็น QR' : 'ร้านยังไม่เปิดรับ'], ['cash', 'เงินสด', 'จ่ายที่เคาน์เตอร์']] as const).map(([m, label, hint]) => (
              <label key={m} className="pick px-4 py-2.5 leading-snug"><input type="radio" name="pay" className="absolute inset-0 size-full cursor-pointer opacity-0" checked={method === m} disabled={m === 'promptpay' && !canTransfer} onChange={() => setWish(m)} /><span>{label}<span className="block text-sm font-normal">{hint}</span></span></label>
            ))}
          </div>
          <p className="mt-2 text-sm text-stone-600">ร้านเริ่มทำเมื่อได้รับเงินแล้ว</p>
        </fieldset>
        {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
        <div className="sticky -bottom-5 -mx-5 -mb-5 border-t border-stone-200 bg-white px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <button className="btn-main min-h-14 w-full justify-between text-lg" disabled={busy || gone || !menu.open} onClick={() => onSend(method, note.trim())}>
          <span>{busy ? 'กำลังส่ง…' : gone ? 'เอารายการที่หมดออกก่อน' : 'สั่งเลย'}</span><span>{formatBaht(total)} บาท</span>
        </button>
        </div>
      </div>
    </Dialog>
  );
}
