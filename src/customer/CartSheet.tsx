import { useState } from 'react';
import { type CartLine, lineTotal } from '../domain/cart';
import { formatBaht } from '../domain/money';
import type { PayMethod } from '../domain/order';
import { MAX_QTY, type ShopMenu } from '../domain/table-order';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';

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
    <Dialog title="ตะกร้าของคุณ" onClose={onClose}>
      <div className="space-y-5">
        <ul className="divide-y divide-stone-200">
          {cart.map(({ line: l, gone: out }) => (
            <li key={l.id} className="py-3 first:pt-0">
              <div className="flex justify-between gap-3">
                <p className="min-w-0 font-semibold wrap-break-word">{l.name}
                  {l.options.length > 0 && <span className="block text-sm font-normal text-stone-700">{l.options.map((o) => o.name).join(', ')}</span>}
                  {l.note && <span className="block text-sm font-normal text-amber-900">“{l.note}”</span>}
                </p>
                {!out && <p className="shrink-0 font-bold tabular-nums">{formatBaht(lineTotal(l))}</p>}
              </div>
              {out ? (
                <div className="mt-1 flex items-center justify-between gap-3"><p className="font-semibold text-red-700">หมดหรือเปลี่ยนตัวเลือกแล้ว</p><button className="btn-soft" disabled={busy} onClick={() => onQty(l.id, 0)}>เอาออก</button></div>
              ) : (
                <div className="flex items-center justify-end">
                  <button className={step} aria-label={`ลด ${l.name}`} disabled={busy} onClick={() => onQty(l.id, l.qty - 1)}><span className="grid size-9 place-items-center rounded-full bg-ink text-white"><Icon name="minus" className="size-5" /></span></button>
                  <span className="min-w-8 text-center text-lg font-bold tabular-nums">{l.qty}</span>
                  <button className={step} aria-label={`เพิ่ม ${l.name}`} disabled={busy || l.qty >= MAX_QTY} onClick={() => onQty(l.id, l.qty + 1)}><span className="grid size-9 place-items-center rounded-full bg-ink text-white"><Icon name="plus" className="size-5" /></span></button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <label className="block"><span className="mb-1 block font-semibold">บอกร้านเพิ่มเติม</span>
          <input className="field" value={note} maxLength={200} disabled={busy} onChange={(e) => setNote(e.target.value)} />
        </label>
        <fieldset disabled={busy}>
          <legend className="mb-2 font-semibold">จ่ายด้วย</legend>
          <div className="grid grid-cols-2 gap-2">
            {([['promptpay', 'พร้อมเพย์'], ['cash', 'เงินสด']] as const).map(([m, label]) => (
              <label key={m} className="pick justify-center"><input type="radio" name="pay" className="absolute inset-0 size-full cursor-pointer opacity-0" checked={method === m} disabled={m === 'promptpay' && !canTransfer} onChange={() => setWish(m)} />{label}</label>
            ))}
          </div>
          <p className="mt-2 text-stone-600">{method === 'cash' ? 'จ่ายที่เคาน์เตอร์ ร้านจะเริ่มทำเมื่อได้รับเงิน' : 'กดสั่งแล้วจะเห็น QR สำหรับโอน'}</p>
        </fieldset>
        {error && <p role="alert" className="rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
        <button className="btn-main min-h-14 w-full justify-between text-lg" disabled={busy || gone || !menu.open} onClick={() => onSend(method, note.trim())}>
          <span>{busy ? 'กำลังส่ง…' : gone ? 'เอารายการที่หมดออกก่อน' : 'สั่งเลย'}</span><span>{formatBaht(total)} บาท</span>
        </button>
      </div>
    </Dialog>
  );
}
