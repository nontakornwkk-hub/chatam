import { useLiveQuery } from 'dexie-react-hooks';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { Catalog } from '../../domain/api';
import { type Discount, lineTotal } from '../../domain/cart';
import { feeFor, feeNote } from '../../domain/delivery-fee';
import { drinkIds } from '../../domain/drinks';
import { canRedeem, memberName, needOf, type PointRules, rewardText, type SalePrice } from '../../domain/member';
import { formatBaht, parseBaht } from '../../domain/money';
import { type PayMethod, SERVICE_NAMES } from '../../domain/order';
import { tableLabel } from '../../domain/table';
import { db } from '../../local/db';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { pastelOf } from '../../ui/pastel';
import { ProductPhoto } from '../../ui/ProductPhoto';
import { DeliveryDialog } from '../delivery/DeliveryDialog';
import type { Rounds } from '../delivery/use-rounds';
import { MemberDialog } from '../members/MemberDialog';
import { Avatar, PointsBar } from '../members/parts';
import { TablePicker } from '../tables/TablePicker';
import type { Cart, CartIssue } from './use-cart';

export type PayBlocks = Record<PayMethod, string | null>;
type Props = { catalog: Catalog; cart: Cart; price: SalePrice; rules: PointRules; rounds: Rounds; busy: boolean; blocks: PayBlocks; onPay: (method: PayMethod) => void; onBack: () => void };

export function CartPanel({ catalog, cart, price, rules, rounds, busy, blocks, onPay, onBack }: Props) {
  const [dialog, setDialog] = useState<'discount' | 'held' | 'member' | 'table' | 'delivery' | null>(null);
  const heldCount = useLiveQuery(() => db.heldBills.count()) ?? 0;
  const { subtotal, discount, total } = price;
  const home = cart.delivery;
  const feeWhy = home && !home.typed ? feeNote(rounds.rules, feeFor(rounds.rules, subtotal - discount, home.meters ?? null), home.meters ?? null) : null;
  const cups = cart.lines.reduce((s, l) => s + l.qty, 0);
  const empty = cart.lines.length === 0;
  // รายการที่เพิ่งเพิ่มอยู่ล่างสุด เลื่อนให้เห็นทันทีเมื่อบิลยาวเกินจอ
  const list = useRef<HTMLDivElement>(null);
  const shown = useRef(cart.lines.length);
  useEffect(() => {
    if (cart.lines.length > shown.current && list.current) list.current.scrollTop = list.current.scrollHeight;
    shown.current = cart.lines.length;
  }, [cart.lines.length]);
  /** ไม่มีส่วนลดหรือค่าส่ง ยอดสินค้ากับยอดสุทธิคือเลขเดียวกัน บอกครั้งเดียวพอ */
  const plain = subtotal === total && discount === 0 && !(cart.service === 'delivery' && home);
  const pieces = <span className="ml-1 rounded-full bg-brand px-2.5 py-0.5 font-semibold text-ink">{cups} ชิ้น</span>;
  const unsettled = cart.issues.length > 0;
  const reasons = empty ? [] : unsettled ? ['ตรวจรายการที่เปลี่ยนก่อนรับเงิน'] : [...new Set([blocks.cash, blocks.promptpay].filter((r) => r !== null))];

  return (
    <section aria-label="บิลนี้" className="side-panel flex h-full flex-col max-md:border-0 md:rounded-[2rem]">
      <div className="space-y-2 bg-brand p-3 lg:p-4 lg:pt-3">
        <div className="flex items-center gap-1">
          <button className="btn-soft px-4 md:hidden" onClick={onBack}>กลับ</button>
          <h2 className="mr-auto pl-1 text-2xl font-semibold max-md:pl-2">บิลใหม่</h2>
          <button className="btn px-2 font-medium active:bg-brand-press" disabled={empty} onClick={() => void cart.hold()}><Icon name="pause" className="size-5" />พักบิล</button>
          <button className="btn px-2 font-medium active:bg-brand-press" aria-label={`บิลที่พักไว้ ${heldCount}`} disabled={heldCount === 0} onClick={() => setDialog('held')}><Icon name="recall" className="size-5" />พักไว้ {heldCount > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-ink px-1.5 text-sm text-white">{heldCount}</span>}</button>
        </div>
        {rules.on && (cart.member ? <MemberRow catalog={catalog} cart={cart} price={price} rules={rules} /> : (
          <button aria-label="เลือกสมาชิก" onClick={() => setDialog('member')} className="flex min-h-16 w-full items-center gap-3 rounded-[1.25rem] bg-brand-soft px-2.5 text-left active:bg-brand-tint">
            <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-white"><Icon name="plus" className="size-5" /></span>
            <span className="leading-snug"><span className="block font-semibold">เลือกสมาชิก</span><span className="block text-sm text-stone-600">สะสมแต้ม · แลกส่วนลด</span></span>
          </button>
        ))}
      </div>
      <div ref={list} className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 lg:px-5">
        {empty && <p className="p-8 text-center text-stone-600">แตะเมนูเพื่อเริ่มขาย</p>}
        <ul>
          {cart.lines.map((l) => (
            <li key={l.id} className="border-b border-brand-tint pt-2.5 pb-1 @md:pb-2.5">
              {/* แผงกว้างเรียงบรรทัดเดียว แผงแคบปุ่มจำนวนลงมาอยู่ใต้ราคา ชื่อจึงไม่ถูกบีบ */}
              <div className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] gap-x-2.5 @md:grid-cols-[2.25rem_minmax(0,1fr)_auto_4.5rem]">
                <Thumb catalog={catalog} productId={l.productId} />
                <p className="self-center leading-snug font-medium wrap-break-word">{l.name}</p>
                <span className="self-center text-right text-lg font-semibold tabular-nums @md:col-start-4">฿{formatBaht(lineTotal(l))}</span>
                <p className="col-start-2 row-start-2 text-sm leading-snug text-stone-600">{l.options.map((o) => o.name).join(', ')}{l.note && ` · ${l.note}`}</p>
                <div className="relative col-start-3 row-start-2 flex items-center -mt-1 -mr-1.5 self-start justify-self-end @md:-mt-1.5 @md:mr-0 @md:row-span-2 @md:row-start-1">
                  <span aria-hidden className="absolute inset-x-1.5 inset-y-1.5 rounded-full bg-brand-soft" />
                  <QtyButton icon="minus" label={`ลด ${l.name}`} onClick={() => cart.setQty(l.id, l.qty - 1)} />
                  <span className="relative min-w-6 text-center font-semibold tabular-nums">{l.qty}</span>
                  <QtyButton icon="plus" label={`อีกชิ้น ${l.name}`} disabled={l.qty >= 99} onClick={() => cart.setQty(l.id, l.qty + 1)} />
                </div>
              </div>
              {cart.issues.filter((i) => i.lineId === l.id).map((i) => <Issue key={i.kind} issue={i} cart={cart} />)}
            </li>
          ))}
        </ul>
        {!empty && <input className="my-3 min-h-12 w-full rounded-2xl bg-panel px-4" aria-label="หมายเหตุของบิล" placeholder="หมายเหตุของบิล" value={cart.note} maxLength={200} onChange={(e) => cart.setNote(e.target.value)} />}
      </div>
      <div className="@container space-y-3 p-3 lg:p-4">
        {cart.service === 'delivery' && cart.delivery && (
          <button aria-label="แก้ข้อมูลจัดส่ง" onClick={() => setDialog('delivery')} className="flex min-h-14 w-full items-center gap-3 rounded-[1.25rem] bg-brand-soft px-3 text-left active:bg-brand-tint">
            <Icon name="delivery" />
            <span className="min-w-0 flex-1 leading-snug"><span className="block truncate font-semibold">รอบ {cart.delivery.depart} · {cart.delivery.name}</span><span className="block truncate text-sm text-stone-600">{cart.delivery.address}</span></span>
            <Icon name="edit" className="size-5" />
          </button>
        )}
        <div className="flex gap-2">
          <div role="group" aria-label="รับแบบไหน" className="flex min-w-0 flex-1 rounded-[1.25rem] border border-brand-tint">
            {(['takeaway', 'dine_in', 'delivery'] as const).map((id) => (
              <button key={id} aria-pressed={cart.service === id} onClick={() => { cart.setService(id); if (id === 'delivery' && !cart.delivery) setDialog('delivery'); if (id === 'dine_in' && catalog.tables?.length) setDialog('table'); }}
                className="min-h-12 min-w-0 flex-auto truncate rounded-[1.2rem] font-medium aria-pressed:bg-ink aria-pressed:text-white">{id === 'dine_in' && cart.table ? tableLabel(cart.table) : SERVICE_NAMES[id]}</button>
            ))}
          </div>
          <button aria-label="ส่วนลด" className="btn shrink-0 border border-brand-tint bg-white px-3 font-medium active:bg-brand-soft" disabled={empty} onClick={() => setDialog('discount')}><Icon name="tag" className="size-5 text-brand-press" /><span className="hidden @sm:inline">ส่วนลด</span></button>
        </div>
        <div className="rounded-[1.6rem] bg-brand-soft p-3 lg:p-4">
          {!plain && <p className="flex items-center justify-between gap-2 text-stone-600">
            <span>ยอดสินค้า {pieces}</span>
            <span className="tabular-nums">฿{formatBaht(subtotal)}</span>
          </p>}
          {discount > 0 && <p className="mt-1 flex justify-between text-stone-600"><span>ส่วนลด</span><span className="tabular-nums">-฿{formatBaht(discount)}</span></p>}
          {cart.service === 'delivery' && cart.delivery && <p className="mt-1 flex justify-between text-stone-600"><span>ค่าส่ง{feeWhy && <span className="block text-sm">{feeWhy}</span>}</span><span className="tabular-nums">฿{formatBaht(cart.delivery.fee)}</span></p>}
          <p className={`flex items-center justify-between ${plain ? '' : 'mt-2 border-t border-dashed border-brand pt-2'}`}><span className="text-stone-600">ยอดสุทธิ{plain && <> {pieces}</>}</span><span className="text-4xl font-bold tabular-nums">฿<span data-testid="cart-total">{formatBaht(total)}</span></span></p>
          {reasons.map((r) => <p key={r} className="mt-1 text-sm font-semibold text-amber-900">{r}</p>)}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button className="btn-main min-h-14 rounded-full px-2 text-lg" disabled={empty || unsettled || busy || blocks.cash !== null} onClick={() => onPay('cash')}>เงินสด</button>
            <button className="btn-dark min-h-14 rounded-full px-2 text-lg" disabled={empty || unsettled || busy || blocks.promptpay !== null} onClick={() => onPay('promptpay')}>พร้อมเพย์</button>
          </div>
        </div>
      </div>
      {dialog === 'discount' && <DiscountDialog current={cart.discount} onSave={(d) => { cart.setDiscount(d); setDialog(null); }} onClose={() => setDialog(null)} />}
      {dialog === 'delivery' && <DeliveryDialog rounds={rounds} shop={catalog.settings.map?.shop ?? null} goods={subtotal - discount} current={cart.delivery} member={cart.member} onSave={cart.setDelivery} onClose={() => { setDialog(null); }} />}
      {dialog === 'member' && <MemberDialog rules={rules} onPick={(m) => { cart.setMember(m); setDialog(null); }} onClose={() => setDialog(null)} />}
      {dialog === 'table' && <TablePicker catalog={catalog} title="เลือกโต๊ะ" current={cart.table} onPick={(t) => { cart.setTable(t); setDialog(null); }} onClose={() => setDialog(null)} />}
      {dialog === 'held' && <HeldDialog onPick={(id) => { void cart.resume(id); setDialog(null); }} onClose={() => setDialog(null)} />}
    </section>
  );
}

/** เมนูที่เลิกขายไปแล้วระหว่างคีย์บิลจะไม่มีรูปให้โชว์ */
function Thumb({ catalog, productId }: { catalog: Catalog; productId: string }) {
  const product = catalog.products.find((p) => p.id === productId);
  return (
    <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full" style={{ backgroundColor: pastelOf(productId) }}>
      {product && <ProductPhoto catalog={catalog} product={{ ...product, soldOut: false }} className={product.imageId ? 'size-full' : 'size-7'} />}
    </span>
  );
}

/** วงกลมที่เห็นเล็ก แต่พื้นที่แตะเต็ม 48px */
function QtyButton({ icon, label, disabled, onClick }: { icon: 'plus' | 'minus'; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button aria-label={label} disabled={disabled} onClick={onClick} className="group relative grid size-12 place-items-center rounded-full disabled:opacity-50">
      <span className="grid size-8 place-items-center rounded-full bg-white group-active:bg-brand-tint"><Icon name={icon} className="size-4" /></span>
    </button>
  );
}

function MemberRow({ catalog, cart, price, rules }: { catalog: Catalog; cart: Cart; price: SalePrice; rules: PointRules }) {
  const member = cart.member!;
  const state = canRedeem(cart, rules, drinkIds(catalog));
  const offer = `${needOf(rules)} แต้ม ${rewardText(rules)}`;
  return (
    <div role="group" aria-label="สมาชิกของบิลนี้" className="space-y-2 rounded-[1.4rem] bg-brand-soft p-3">
      <div className="flex items-center gap-2">
        <Avatar name={member.name} className="size-10 bg-brand-tint text-lg" />
        <p className="min-w-0 flex-1 leading-snug"><span className="block truncate font-semibold">{memberName(member)}{member.balance !== null && ` · ${member.balance} แต้ม`}</span><span className="text-sm text-stone-600">บิลนี้ได้ {price.member?.earned ?? 0} แต้ม</span></p>
        <button className="btn -my-1 -mr-2 px-3 active:bg-brand-tint" aria-label={`เอา ${memberName(member)} ออกจากบิล`} onClick={() => cart.setMember(null)}><Icon name="close" className="size-5" /></button>
      </div>
      {state === 'points' && <PointsBar points={member.balance!} rules={rules} />}
      {state === 'ready' && <button className="btn-soft w-full aria-pressed:border-brand aria-pressed:bg-brand" aria-pressed={cart.usePoints} onClick={() => cart.setUsePoints(!cart.usePoints)}>{cart.usePoints && <Icon name="check" className="size-5" />}{cart.usePoints ? `ใช้แล้ว ${offer}` : `ใช้ ${offer}`}</button>}
      {state === 'offline' && <p className="text-sm text-stone-600">แต้มจะเข้าเมื่อส่งบิลแล้ว</p>}
      {state === 'total' && <p className="text-sm text-stone-600">{rules.mode === 'cup' ? 'ใส่เครื่องดื่มในบิลก่อน จึงแลกแก้วฟรีได้' : `แลกแต้มได้เมื่อยอดครบ ${formatBaht(rules.redeemValue)} บาท`}</p>}
    </div>
  );
}

function Issue({ issue, cart }: { issue: CartIssue; cart: Cart }) {
  return (
    <div role="alert" className="mt-2 rounded-2xl bg-amber-100 p-3">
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
              <span>{b.table && `${tableLabel(b.table)} · `}{b.lines.map((l) => `${l.name} x${l.qty}`).join(', ')}{b.note && ` · ${b.note}`}</span>
              <span>{new Date(b.heldAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
