import { useLiveQuery } from 'dexie-react-hooks';
import { type FormEvent, useState } from 'react';
import type { Catalog } from '../../domain/api';
import { type Discount, lineTotal } from '../../domain/cart';
import { canRedeem, memberName, type PointRules, type SalePrice } from '../../domain/member';
import { formatBaht, parseBaht } from '../../domain/money';
import type { PayMethod } from '../../domain/order';
import { db } from '../../local/db';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { pastelOf } from '../../ui/pastel';
import { ProductPhoto } from '../../ui/ProductPhoto';
import { MemberDialog } from '../members/MemberDialog';
import { Avatar, PointsBar } from '../members/parts';
import type { Cart, CartIssue } from './use-cart';

export type PayBlocks = Record<PayMethod, string | null>;
type Props = { catalog: Catalog; cart: Cart; price: SalePrice; rules: PointRules; busy: boolean; blocks: PayBlocks; onPay: (method: PayMethod) => void; onBack: () => void };

export function CartPanel({ catalog, cart, price, rules, busy, blocks, onPay, onBack }: Props) {
  const [dialog, setDialog] = useState<'discount' | 'held' | 'member' | null>(null);
  const heldCount = useLiveQuery(() => db.heldBills.count()) ?? 0;
  const { subtotal, discount, total } = price;
  const cups = cart.lines.reduce((s, l) => s + l.qty, 0);
  const empty = cart.lines.length === 0;
  const unsettled = cart.issues.length > 0;
  const reasons = empty ? [] : unsettled ? ['ตรวจรายการที่เปลี่ยนก่อนรับเงิน'] : [...new Set([blocks.cash, blocks.promptpay].filter((r) => r !== null))];

  return (
    <section aria-label="บิลนี้" data-dark className="flex h-full flex-col overflow-hidden bg-rail text-white md:rounded-[2rem]">
      <div className="space-y-2 p-3">
        <div className="flex items-center gap-1">
          <button className="btn-ghost px-4 md:hidden" onClick={onBack}>กลับ</button>
          <h2 className="mr-auto pl-2 text-xl font-semibold">บิลใหม่</h2>
          <button className="btn px-2 active:bg-rail-control" disabled={empty} onClick={() => void cart.hold()}><Icon name="pause" className="size-5" />พักบิล</button>
          <button className="btn px-2 active:bg-rail-control" aria-label={`บิลที่พักไว้ ${heldCount}`} disabled={heldCount === 0} onClick={() => setDialog('held')}><Icon name="recall" className="size-5" />พักไว้ {heldCount}</button>
        </div>
        <div role="group" aria-label="รับแบบไหน" className="flex gap-1 rounded-[1.25rem] bg-rail-control p-1">
          {([['takeaway', 'กลับบ้าน'], ['dine_in', 'ทานที่ร้าน']] as const).map(([id, label]) => (
            <button key={id} aria-pressed={cart.service === id} onClick={() => cart.setService(id)}
              className="min-h-12 flex-1 rounded-2xl font-medium text-stone-300 aria-pressed:bg-white aria-pressed:text-ink">{label}</button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3">
      {rules.on && cart.member && <MemberRow cart={cart} price={price} rules={rules} />}
      <ul>
        {empty && <li className="p-8 text-center text-stone-300">ยังไม่มีรายการ</li>}
        {cart.lines.map((l) => (
          <li key={l.id} className="border-b border-rail-control px-1 py-3 last:border-0">
            <div className="flex items-start gap-3">
              <Thumb catalog={catalog} productId={l.productId} />
              <div className="min-w-0 flex-1"><p className="text-lg leading-snug font-semibold">{l.name}</p>
                <p className="text-sm text-stone-300">{l.options.map((o) => o.name).join(', ')}{l.note && ` · ${l.note}`}</p></div>
              <span className="shrink-0 rounded-xl bg-white px-3 py-1 font-semibold text-ink tabular-nums">฿{formatBaht(lineTotal(l))}</span>
            </div>
            <div className="mt-1 flex items-center gap-2 pl-17">
              <button className="btn-ghost px-0 text-xl" aria-label={`ลด ${l.name}`} onClick={() => cart.setQty(l.id, l.qty - 1)}>−</button>
              <span className="min-w-8 text-center text-lg font-bold">{l.qty}</span>
              <button className="btn px-0 bg-white text-xl text-ink active:bg-stone-300" aria-label={`อีกชิ้น ${l.name}`} disabled={l.qty >= 99} onClick={() => cart.setQty(l.id, l.qty + 1)}>+</button>
            </div>
            {cart.issues.filter((i) => i.lineId === l.id).map((i) => <Issue key={i.kind} issue={i} cart={cart} />)}
          </li>
        ))}
      </ul>
      </div>
      <div data-light className="m-3 space-y-2 rounded-[1.6rem] bg-white p-3 text-ink">
        {!empty && (
          <input className="field" aria-label="หมายเหตุของบิล" placeholder="หมายเหตุของบิล" value={cart.note} maxLength={200} onChange={(e) => cart.setNote(e.target.value)} />
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-stone-600">ยอดสินค้า <span className="ml-1 rounded-lg bg-brand-tint px-2 py-0.5 font-semibold text-ink">{cups} ชิ้น</span></span>
          <span>฿{formatBaht(subtotal)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2">
          <div className="flex gap-1">
            <button className="btn-soft px-4" disabled={empty} onClick={() => setDialog('discount')}>ส่วนลด</button>
            {rules.on && !cart.member && <button className="btn-soft px-4" disabled={empty} onClick={() => setDialog('member')}>สมาชิก</button>}
          </div>
          {discount > 0 && <span>ลด ฿{formatBaht(discount)}</span>}
        </div>
        <p className="flex items-baseline justify-between"><span className="text-stone-600">ยอดสุทธิ</span><span className="text-4xl font-bold">฿<span data-testid="cart-total">{formatBaht(total)}</span></span></p>
        {reasons.map((r) => <p key={r} className="text-sm font-semibold text-amber-900">{r}</p>)}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-main min-h-14 px-2 text-lg" disabled={empty || unsettled || busy || blocks.cash !== null} onClick={() => onPay('cash')}>เงินสด</button>
          <button className="btn-dark min-h-14 px-2 text-lg" disabled={empty || unsettled || busy || blocks.promptpay !== null} onClick={() => onPay('promptpay')}>พร้อมเพย์</button>
        </div>
      </div>
      {dialog === 'discount' && <DiscountDialog current={cart.discount} onSave={(d) => { cart.setDiscount(d); setDialog(null); }} onClose={() => setDialog(null)} />}
      {dialog === 'member' && <MemberDialog rules={rules} onPick={(m) => { cart.setMember(m); setDialog(null); }} onClose={() => setDialog(null)} />}
      {dialog === 'held' && <HeldDialog onPick={(id) => { void cart.resume(id); setDialog(null); }} onClose={() => setDialog(null)} />}
    </section>
  );
}

/** เมนูที่เลิกขายไปแล้วระหว่างคีย์บิลจะไม่มีรูปให้โชว์ */
function Thumb({ catalog, productId }: { catalog: Catalog; productId: string }) {
  const product = catalog.products.find((p) => p.id === productId);
  return (
    <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full" style={{ backgroundColor: pastelOf(productId) }}>
      {product && <ProductPhoto catalog={catalog} product={{ ...product, soldOut: false }} className={product.imageId ? 'size-full' : 'size-10'} />}
    </span>
  );
}

function MemberRow({ cart, price, rules }: { cart: Cart; price: SalePrice; rules: PointRules }) {
  const member = cart.member!;
  const state = canRedeem(cart, rules);
  const offer = `${rules.redeemPoints} แต้ม ลด ${formatBaht(rules.redeemValue)}`;
  return (
    <div role="group" aria-label="สมาชิกของบิลนี้" className="space-y-2 rounded-[1.4rem] bg-rail-raised p-3">
      <div className="flex items-center gap-2">
        <Avatar name={member.name} className="size-10 text-lg text-ink" />
        <p className="min-w-0 flex-1 leading-snug"><span className="block truncate font-semibold">{memberName(member)}{member.balance !== null && ` · ${member.balance} แต้ม`}</span><span className="text-sm text-stone-300">บิลนี้ได้ {price.member?.earned ?? 0} แต้ม</span></p>
        <button className="btn -my-1 -mr-2 px-3 active:bg-rail-control" aria-label={`เอา ${memberName(member)} ออกจากบิล`} onClick={() => cart.setMember(null)}><Icon name="close" className="size-5" /></button>
      </div>
      {state === 'points' && <PointsBar points={member.balance!} rules={rules} dark />}
      {state === 'ready' && <button className="btn w-full bg-white text-ink aria-pressed:bg-brand" aria-pressed={cart.usePoints} onClick={() => cart.setUsePoints(!cart.usePoints)}>{cart.usePoints && <Icon name="check" className="size-5" />}{cart.usePoints ? `ใช้แล้ว ${offer}` : `ใช้ ${offer}`}</button>}
      {state === 'offline' && <p className="text-sm text-stone-300">แต้มจะเข้าเมื่อส่งบิลแล้ว</p>}
      {state === 'total' && <p className="text-sm text-stone-300">แลกแต้มได้เมื่อยอดครบ {formatBaht(rules.redeemValue)} บาท</p>}
    </div>
  );
}

function Issue({ issue, cart }: { issue: CartIssue; cart: Cart }) {
  return (
    <div role="alert" className="mt-2 rounded-2xl bg-amber-100 p-3 text-ink" data-light>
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
            <label key={id} className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-stone-300 bg-white has-checked:border-brand has-checked:bg-brand-soft">
              <input type="radio" name="kind" checked={kind === id} onChange={() => setKind(id)} />{label}
            </label>
          ))}
        </div>
        <label className="block"><span className="mb-1 block font-semibold">จำนวน</span>
          <input className="field text-xl" inputMode="decimal" data-autofocus value={text} onChange={(e) => setText(e.target.value)} />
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
