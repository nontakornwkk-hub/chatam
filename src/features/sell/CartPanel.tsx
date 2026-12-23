import { useLiveQuery } from 'dexie-react-hooks';
import { type FormEvent, useState } from 'react';
import { type Discount, lineTotal, priceCart } from '../../domain/cart';
import { formatBaht, parseBaht } from '../../domain/money';
import type { PayMethod } from '../../domain/order';
import { db } from '../../local/db';
import { Dialog } from '../../ui/Dialog';
import type { Cart, CartIssue } from './use-cart';

export type PayBlocks = Record<PayMethod, string | null>;
type Props = { cart: Cart; blocks: PayBlocks; onPay: (method: PayMethod) => void; onBack: () => void };

export function CartPanel({ cart, blocks, onPay, onBack }: Props) {
  const [dialog, setDialog] = useState<'discount' | 'held' | null>(null);
  const heldCount = useLiveQuery(() => db.heldBills.count()) ?? 0;
  const { subtotal, discount, total } = priceCart(cart.lines, cart.discount);
  const empty = cart.lines.length === 0;
  const unsettled = cart.issues.length > 0;
  const reasons = empty ? [] : unsettled ? ['ตรวจรายการที่เปลี่ยนก่อนรับเงิน'] : [...new Set([blocks.cash, blocks.promptpay].filter((r) => r !== null))];

  return (
    <section aria-label="บิลนี้" className="flex h-full flex-col bg-white">
      <div className="flex items-center gap-2 border-b border-stone-200 p-2">
        <button className="btn-soft md:hidden" onClick={onBack}>กลับ</button>
        <div role="group" aria-label="รับแบบไหน" className="flex flex-1 rounded-xl bg-stone-100 p-1">
          {([['takeaway', 'กลับบ้าน'], ['dine_in', 'ทานที่ร้าน']] as const).map(([id, label]) => (
            <button key={id} aria-pressed={cart.service === id} onClick={() => cart.setService(id)}
              className="min-h-12 flex-1 rounded-lg font-semibold aria-pressed:bg-white aria-pressed:shadow">{label}</button>
          ))}
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {empty && <li className="p-8 text-center text-stone-600">ยังไม่มีรายการ</li>}
        {cart.lines.map((l) => (
          <li key={l.id} className="border-b border-stone-100 p-3">
            <div className="flex justify-between gap-2 text-lg font-semibold"><span>{l.name}</span><span>{formatBaht(lineTotal(l))}</span></div>
            <p className="text-stone-600">{l.options.map((o) => o.name).join(', ')}{l.note && ` · ${l.note}`}</p>
            <div className="mt-1 flex items-center gap-2">
              <button className="btn-soft text-xl" aria-label={`ลด ${l.name}`} onClick={() => cart.setQty(l.id, l.qty - 1)}>−</button>
              <span className="min-w-8 text-center text-lg font-bold">{l.qty}</span>
              <button className="btn-soft text-xl" aria-label={`อีกแก้ว ${l.name}`} disabled={l.qty >= 99} onClick={() => cart.setQty(l.id, l.qty + 1)}>+</button>
            </div>
            {cart.issues.filter((i) => i.lineId === l.id).map((i) => <Issue key={i.kind} issue={i} cart={cart} />)}
          </li>
        ))}
      </ul>
      <div className="space-y-2 border-t border-stone-200 p-3">
        {!empty && (
          <input className="field" aria-label="หมายเหตุของบิล" placeholder="หมายเหตุของบิล" value={cart.note} maxLength={200} onChange={(e) => cart.setNote(e.target.value)} />
        )}
        <div className="grid grid-cols-3 gap-2">
          <button className="btn-soft px-1" disabled={empty} onClick={() => setDialog('discount')}>ส่วนลด</button>
          <button className="btn-soft px-1" disabled={empty} onClick={() => void cart.hold()}>พักบิล</button>
          <button className="btn-soft px-1" aria-label={`บิลที่พักไว้ ${heldCount}`} disabled={heldCount === 0} onClick={() => setDialog('held')}>พักไว้ {heldCount}</button>
        </div>
        {discount > 0 && <p className="flex justify-between"><span>ราคา {formatBaht(subtotal)}</span><span>ลด {formatBaht(discount)}</span></p>}
        <p className="flex items-baseline justify-between"><span className="text-lg">รวม</span><span data-testid="cart-total" className="text-4xl font-bold">{formatBaht(total)}</span></p>
        {reasons.map((r) => <p key={r} className="text-sm font-semibold text-amber-800">{r}</p>)}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-main min-h-16 text-xl" disabled={empty || unsettled || blocks.cash !== null} onClick={() => onPay('cash')}>เงินสด</button>
          <button className="btn-main min-h-16 text-xl" disabled={empty || unsettled || blocks.promptpay !== null} onClick={() => onPay('promptpay')}>พร้อมเพย์</button>
        </div>
      </div>
      {dialog === 'discount' && <DiscountDialog current={cart.discount} onSave={(d) => { cart.setDiscount(d); setDialog(null); }} onClose={() => setDialog(null)} />}
      {dialog === 'held' && <HeldDialog onPick={(id) => { void cart.resume(id); setDialog(null); }} onClose={() => setDialog(null)} />}
    </section>
  );
}

function Issue({ issue, cart }: { issue: CartIssue; cart: Cart }) {
  return (
    <div role="alert" className="mt-2 rounded-xl bg-amber-100 p-3">
      {issue.kind === 'price_changed' ? (
        <>
          <p className="font-semibold">ราคาเปลี่ยนจาก {formatBaht(issue.oldPrice)} เป็น {formatBaht(issue.newPrice)} บาท</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button className="btn-soft px-1" onClick={() => cart.resolve(issue.lineId, 'keep')}>ใช้ราคาเดิม</button>
            <button className="btn-soft px-1" onClick={() => cart.resolve(issue.lineId, 'new_price')}>ใช้ราคาใหม่</button>
          </div>
        </>
      ) : (
        <>
          <p className="font-semibold">รายการนี้หมดหรือเลิกขายแล้ว</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button className="btn-soft px-1" onClick={() => cart.remove(issue.lineId)}>เอาออก</button>
            <button className="btn-soft px-1" onClick={() => cart.resolve(issue.lineId, 'keep')}>ขายต่อ</button>
          </div>
        </>
      )}
    </div>
  );
}

function DiscountDialog({ current, onSave, onClose }: { current: Discount; onSave: (d: Discount) => void; onClose: () => void }) {
  const [kind, setKind] = useState(current?.kind ?? 'baht');
  const [text, setText] = useState(current ? (current.kind === 'baht' ? String(current.value / 100) : String(current.value)) : '');
  const baht = parseBaht(text);
  const valid = baht !== null && (kind === 'baht' || baht <= 10000);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (valid) onSave(baht === 0 ? null : kind === 'baht' ? { kind, value: baht } : { kind, value: baht / 100 });
  };
  return (
    <Dialog title="ส่วนลด" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <div className="flex gap-2">
          {([['baht', 'บาท'], ['percent', 'เปอร์เซ็นต์']] as const).map(([id, label]) => (
            <label key={id} className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white has-checked:border-leaf-700 has-checked:bg-leaf-100">
              <input type="radio" name="kind" checked={kind === id} onChange={() => setKind(id)} />{label}
            </label>
          ))}
        </div>
        <label className="block"><span className="mb-1 block font-semibold">จำนวน</span>
          <input className="field text-xl" inputMode="decimal" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn-soft" onClick={() => onSave(null)}>ไม่ลด</button>
          <button className="btn-main" disabled={!valid}>ใช้ส่วนลด</button>
        </div>
      </form>
    </Dialog>
  );
}

function HeldDialog({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const bills = useLiveQuery(() => db.heldBills.orderBy('heldAt').toArray()) ?? [];
  return (
    <Dialog title="บิลที่พักไว้" onClose={onClose}>
      <p className="mb-3 text-stone-600">บิลที่พักเก็บไว้ในเครื่องนี้เท่านั้น เครื่องอื่นมองไม่เห็น</p>
      <ul className="space-y-2">
        {bills.map((b) => (
          <li key={b.id}>
            <button className="btn-soft w-full justify-between py-2 text-left" onClick={() => onPick(b.id)}>
              <span>{b.lines.map((l) => `${l.name} x${l.qty}`).join(', ')}{b.note && ` · ${b.note}`}</span>
              <span>{new Date(b.heldAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
