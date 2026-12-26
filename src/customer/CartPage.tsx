import { useEffect, useRef, useState } from 'react';
import { type CartLine, lineTotal } from '../domain/cart';
import { needOf, parsePhone, rewardText } from '../domain/member';
import { formatBaht } from '../domain/money';
import type { PayMethod } from '../domain/order';
import type { PromoProblem, Quote, Slot } from '../domain/shop';
import { MAX_QTY, type ShopMenu } from '../domain/table-order';
import type { LineCustomer } from '../domain/line';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/Icon';
import { pastelOf } from '../ui/pastel';
import { ProductPhoto } from '../ui/ProductPhoto';
import { SlideButton } from '../ui/SlideButton';
import { codeOf, problemOf, shopCall } from './api';
import { DeliveryPlace } from './DeliveryPlace';
import { type Mode, SlotPicker, slotNote } from './SlotPicker';
import { type Slip, Transfer } from './Transfer';
import { Choice, Page, PHOTOS, Price, Problem } from './ui';
import { type Cart, wantedOf } from './use-cart';
import { useStored } from './use-stored';


const PROMO_PROBLEMS: Record<PromoProblem, string> = { none: 'ไม่มีโค้ดนี้', min: 'ยอดยังไม่ถึงขั้นต่ำของโค้ดนี้', ended: 'โค้ดนี้หมดอายุแล้ว', used: 'โค้ดนี้ถูกใช้ครบแล้ว' };
type Contact = { name: string; phone: string; address: string; pin: { lat: number; lng: number } | null; note: string };
const NOBODY: Contact = { name: '', phone: '', address: '', pin: null, note: '' };

type Online = { mode: Mode; slot: Slot | null; modes: readonly (readonly [Mode, string])[]; onMode: (m: Mode) => void; onSlot: (s: Slot) => void };
/** สิ่งที่ยังขาด at คือช่องที่แตะปุ่มล่างแล้วพาไป */
type Stop = { text: string; at?: string | (() => void) };
const SLIP = 'slip-file';

type Props = { code: string; menu: ShopMenu; cart: Cart; me: LineCustomer | null; /** ไม่มีคือสั่งที่โต๊ะ */ online: Online | null; remember: (id: string) => void; /** หน้าโอนเงิน */ paying: boolean; onPay: () => void; onEdit: (line: CartLine) => void; reload: () => Promise<void>; onSent: () => void; onBack: () => void };

/** ยอดจากเซิร์ฟเวอร์ คิดใหม่ทุกครั้งที่ตะกร้าหรือเงื่อนไขเปลี่ยน */
function useQuote(args: object | null, reload: () => Promise<void>) {
  const key = args && JSON.stringify(args);
  const [answer, setAnswer] = useState<{ key: string; quote: Quote | null; problem: string | null }>();
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!key) return;
    let on = true;
    const timer = setTimeout(() => {
      shopCall<Quote>('quote', JSON.parse(key) as object).then((quote) => { if (on) setAnswer({ key, quote, problem: null }); }, (e: unknown) => {
        if (!on) return;
        setAnswer({ key, quote: null, problem: problemOf(e) });
        if (codeOf(e) === 'MENU_CHANGED') void reload();
      });
    }, 250);
    return () => { on = false; clearTimeout(timer); };
  }, [key, round, reload]);
  return { quote: answer?.key === key ? answer.quote : null, last: answer?.quote ?? null, problem: answer?.key === key ? answer.problem : null, again: () => setRound((n) => n + 1) };
}

export function CartPage({ code, menu, cart, me, online, remember, paying, onPay, onEdit, reload, onSent, onBack }: Props) {
  const [note, setNote] = useStored(`chatam-note-${code}`, '');
  const [contact, setContact] = useStored<Contact>('chatam-contact', NOBODY, () => localStorage);
  const [method, setMethod] = useStored<PayMethod>('chatam-pay', 'promptpay');
  const [promo, setPromo] = useStored('chatam-promo', '');
  const [typed, setTyped] = useState(promo);
  const [usePoints, setUsePoints] = useState(false);
  const [slip, setSlip] = useState<Slip | null>(null);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef({ content: '', id: '' });

  const [noting, setNoting] = useState(note !== '');
  // ช่องที่ยังว่างใช้ข้อมูลจากบัญชี
  const home = me?.addresses[0];
  const who: Contact = { ...contact, name: contact.name || (me?.name ?? ''), phone: contact.phone || (me?.phone ?? ''), ...(!contact.address && !contact.pin && home && { address: home.text, pin: home.pin, note: home.note }) };
  const set = (change: Partial<Contact>) => setContact({ ...who, ...change });
  const [asking, setAsking] = useState(!who.name.trim() || !parsePhone(who.phone));
  const delivery = online?.mode === 'delivery';
  const gone = cart.items.some((c) => c.gone);
  const lines = cart.items.map((c) => wantedOf(c.line));
  const { quote, last, problem, again } = useQuote(online && !gone && lines.length > 0 ? { kind: online.mode, lines, promo, usePoints, pin: delivery ? who.pin : null } : null, reload);
  const total = online ? quote?.total ?? last?.total ?? cart.total : cart.total;
  const free = quote?.total === 0;
  const pay: PayMethod = free ? 'cash' : delivery ? 'promptpay' : menu.promptpay ? method : 'cash';
  const phone = parsePhone(who.phone);
  const rules = menu.points;
  const canUse = rules && me?.points != null && me.points >= needOf(rules);

  const atPay = paying && online !== null && cart.count > 0 && pay === 'promptpay' && !free;
  const lost = cart.items.find((c) => c.gone);
  const stop: Stop | null = lost ? { text: 'เอารายการที่หมดออกก่อน', at: `line-${lost.line.id}` } : !menu.open ? { text: 'ร้านพักรับออเดอร์อยู่' } : !online ? null
    : !online.slot ? { text: 'เลือกรอบก่อน', at: () => setChanging(true) }
    : delivery && menu.online!.byKm && !who.pin ? { text: 'ปักหมุดที่ส่งก่อน', at: 'cart-pin' } : delivery && !who.address.trim() ? { text: 'ใส่ที่อยู่ก่อน', at: 'cart-address' }
    : !who.name.trim() ? { text: 'ใส่ชื่อก่อน', at: 'cart-name' } : !phone ? { text: 'ใส่เบอร์โทรให้ครบก่อน', at: 'cart-phone' }
    : quote?.far ? { text: 'ไกลเกินระยะที่ร้านส่ง', at: 'cart-pin' } : problem ? { text: 'ลองคิดยอดอีกครั้ง', at: again } : !quote ? { text: 'กำลังคิดยอด…' }
    : pay === 'promptpay' && !quote.payload ? { text: 'ร้านยังไม่เปิดรับโอน' } : atPay && !slip ? { text: 'แนบสลิปเพื่อยืนยัน', at: SLIP } : null;
  const fix = ({ at }: Stop) => {
    if (typeof at === 'function') return at();
    if (at === SLIP) return document.getElementById(SLIP)?.click();
    if (atPay) return onBack();
    const el = document.getElementById(at!);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  };

  const send = async () => {
    if (busy || stop || (online && pay === 'promptpay' && !slip)) return;
    const order = {
      code, lines, note: note.trim(), total,
      ...(online && { kind: online.mode, payMethod: pay, slot: { day: online.slot!.day, time: online.slot!.time }, contact: { ...who, name: who.name.trim(), phone, address: delivery ? who.address.trim() : '', pin: delivery ? who.pin : null, note: delivery ? who.note : '' }, promo, usePoints, ...(pay === 'promptpay' && { slip: slip!.data }) }),
    };
    // เนื้อหาเดิมใช้รหัสเดิม กดซ้ำจึงไม่เกิดสองออเดอร์
    const content = JSON.stringify(order);
    if (attempt.current.content !== content) attempt.current = { content, id: crypto.randomUUID() };
    const { id } = attempt.current;
    setBusy(true);
    setError(null);
    remember(id);
    try {
      await shopCall('order', { ...order, id });
      setNote('');
      setPromo('');
      if (online) setContact(who);
      cart.clear();
      onSent();
    } catch (e) {
      setError(`${problemOf(e)}${codeOf(e) && slip && menu.phone ? ` ถ้าโอนเงินไปแล้วโทรหาร้านได้ที่ ${menu.phone}` : ''}`);
      setBusy(false);
      if (codeOf(e)) { await reload(); again(); }
    }
  };

  const sum = `฿${formatBaht(total)}`;
  const bar = 'flex min-h-15 w-full items-center justify-between gap-3 rounded-full px-6 text-lg font-semibold shadow-xl';
  const foot = cart.count > 0 && (
    stop && !busy ? <button type="button" className={`${bar} ${stop.at ? 'bg-ink text-white active:bg-stone-800' : 'bg-stone-300 text-stone-700'}`} disabled={!stop.at} onClick={() => fix(stop)}><span className="truncate">{stop.text}</span>{' '}<span className="shrink-0 tabular-nums">{sum}</span></button>
      : online && pay === 'promptpay' && !atPay ? <button type="button" className={`${bar} bg-brand active:bg-brand-press`} onClick={onPay}><span>ไปชำระเงิน</span>{' '}<span className="tabular-nums">{sum}</span></button>
        : <SlideButton round label={online ? 'ยืนยันคำสั่งซื้อ' : 'ส่งเข้าครัว'} disabled={busy} onDone={() => void send()}>{`${busy ? 'กำลังส่ง…' : online ? 'เลื่อนเพื่อสั่ง' : 'เลื่อนเพื่อส่งออเดอร์'} · ${sum}`}</SlideButton>
  );
  const trouble = (error ?? problem) && <Problem>{error ?? problem}</Problem>;
  if (atPay) {
    const shown = quote ?? last;
    return (
      <Page title="ชำระเงิน" onBack={busy ? () => {} : onBack} foot={foot || undefined}>
        <div className="space-y-3 rounded-[2rem] bg-panel p-3">
          <p className="px-1.5 pt-1 leading-snug"><b className="block font-semibold">{delivery ? 'จัดส่ง' : 'มารับเอง'}{online.slot && ` รอบ ${online.slot.time}`} · {cart.count} ชิ้น</b><span className="block text-sm wrap-break-word text-stone-700">{who.name.trim()} {who.phone}{delivery && ` · ${who.address.trim()}`}</span></p>
          {shown?.payload ? <Transfer total={shown.total} payload={shown.payload} shopName={menu.shopName} slip={slip} disabled={busy} inputId={SLIP} onSlip={setSlip} /> : !trouble && <p role="status" className="py-8 text-center text-stone-600">กำลังคิดยอด…</p>}
          {trouble}
        </div>
      </Page>
    );
  }
  const dashed = 'min-h-11 flex-1 rounded-full border border-dashed border-stone-400 font-medium active:bg-stone-200';
  return (
    <Page title="ตะกร้า" onBack={onBack} foot={foot || undefined}>
      <div className="space-y-3">
        {online && (
          <section aria-label="รอบที่เลือก" className="flex items-center gap-3 rounded-[1.5rem] bg-panel p-3">
            <span className="shrink-0 rounded-[1rem] bg-ink px-2.5 py-1.5 text-sm font-semibold text-white">{delivery ? 'จัดส่ง' : 'มารับเอง'}</span>
            <p className="min-w-0 flex-1 leading-snug"><b className="block font-semibold">{online.slot ? `${delivery ? 'รอบส่ง' : 'รอบรับ'} ${online.slot.time}` : 'ยังไม่ได้เลือกรอบ'}</b>{online.slot && <span className="block text-sm text-stone-600">{slotNote(online.mode, online.slot, menu.online!)}</span>}</p>
            <button type="button" className="min-h-11 shrink-0 rounded-[1rem] bg-white px-3 text-sm font-medium active:bg-stone-200" onClick={() => setChanging(true)}>เปลี่ยน</button>
          </section>
        )}
        <div className="-mx-4 -mb-28 space-y-5 rounded-t-[2rem] bg-panel px-4 pt-5 pb-28 max-sm:min-h-[calc(100dvh-10rem)]">
          {cart.count === 0 && <p className="py-8 text-center text-stone-600">ยังไม่มีอะไรในตะกร้า</p>}
          <ul className="space-y-4">{cart.items.map((c) => <Item key={c.line.id} menu={menu} item={c} busy={busy} onQty={(n) => cart.setQty(c.line.id, n)} onEdit={() => onEdit(c.line)} />)}</ul>
          <div className="flex gap-2">
            <button type="button" className={dashed} onClick={onBack}>+ เพิ่มเมนู</button>
            {cart.count > 0 && !noting && <button type="button" className={dashed} onClick={() => setNoting(true)}>+ บอกร้าน</button>}
          </div>
          {cart.count > 0 && (
            <fieldset disabled={busy} className="min-w-0 space-y-5">
              {noting && <label className="block"><span className="mb-1.5 block px-0.5 font-semibold">บอกร้านเพิ่มเติม</span><input autoFocus={!note} className="field border-transparent" value={note} maxLength={150} placeholder={online ? 'เช่น แยกน้ำแข็ง' : 'เช่น ขอช้อนเพิ่ม'} onChange={(e) => setNote(e.target.value)} /></label>}
              {!online && <p className="text-center text-sm text-stone-600">สั่งเพิ่มได้เรื่อย ๆ จ่ายทีเดียวตอนเช็คบิล</p>}
              {online && (
                <>
                  {delivery && <DeliveryPlace place={who} set={set} menu={menu} me={me} />}
                  <section aria-label="ผู้รับ" className="space-y-2">
                    <h2 className="px-0.5 text-lg font-semibold">{delivery ? 'ส่งให้ใคร' : 'ใครมารับ'}</h2>
                    {asking || !who.name.trim() || !phone ? (
                      <div className="grid grid-cols-2 gap-2">
                        <input id="cart-name" aria-label="ชื่อ" className="field border-transparent" autoComplete="name" maxLength={60} placeholder="ชื่อ" value={who.name} onChange={(e) => { setAsking(true); set({ name: e.target.value }); }} />
                        <input id="cart-phone" aria-label="เบอร์โทร" className="field border-transparent" type="tel" autoComplete="tel" maxLength={20} placeholder="เบอร์โทร" value={who.phone} onChange={(e) => { setAsking(true); set({ phone: e.target.value }); }} />
                      </div>
                    ) : (
                      <div className="flex min-h-14 items-center gap-3 rounded-[1.25rem] bg-white py-1.5 pr-1.5 pl-4">
                        <p className="min-w-0 flex-1 leading-snug wrap-break-word"><b className="font-semibold">{who.name}</b> <span className="text-stone-700 tabular-nums">{who.phone}</span></p>
                        <button type="button" aria-label="แก้ชื่อและเบอร์โทร" className="min-h-11 shrink-0 rounded-[1rem] bg-panel px-3 text-sm font-medium active:bg-stone-200" onClick={() => setAsking(true)}>แก้</button>
                      </div>
                    )}
                  </section>
                  {!free && (
                    <section aria-label="วิธีชำระเงิน" className="space-y-2.5">
                      <h2 className="px-0.5 text-lg font-semibold">วิธีชำระเงิน</h2>
                      <Pay label="โอน / สแกน QR พร้อมเพย์" hint={menu.promptpay ? 'ดู QR และแนบสลิปในหน้าถัดไป' : 'ร้านยังไม่เปิดรับโอน'} checked={pay === 'promptpay'} disabled={!menu.promptpay} onPick={() => setMethod('promptpay')} />
                      {!delivery && <Pay label="ชำระที่ร้านตอนรับ" hint="เงินสดหรือโอนที่เคาน์เตอร์" checked={pay === 'cash'} onPick={() => setMethod('cash')} />}
                    </section>
                  )}
                  {(menu.online!.promo || promo) && (
                    <div className="space-y-1.5">
                      <form className="flex rounded-full bg-white p-0.5 has-focus-visible:outline-2" onSubmit={(e) => { e.preventDefault(); setPromo(typed.trim().toUpperCase()); }}>
                        <input aria-label="โค้ดส่วนลด" className="min-w-0 flex-1 bg-transparent px-4 uppercase outline-none placeholder:normal-case" maxLength={20} placeholder="ใส่โค้ดส่วนลด" value={typed} onChange={(e) => { setTyped(e.target.value); if (!e.target.value) setPromo(''); }} />
                        <button className="min-h-11 shrink-0 rounded-full bg-ink px-4 text-sm font-semibold text-white disabled:bg-stone-500" disabled={!typed.trim()}>ใช้โค้ด</button>
                      </form>
                      {promo && quote?.promo && <p role="status" className={`px-3 text-sm font-semibold ${quote.promo.problem ? 'text-red-800' : 'text-green-800'}`}>{quote.promo.problem ? PROMO_PROBLEMS[quote.promo.problem] : `ใช้โค้ด ${promo} ลด ${formatBaht(quote.promo.amount)} บาท`}</p>}
                    </div>
                  )}
                  {canUse && (
                    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-[1.25rem] bg-white px-4 py-2 leading-snug"><input type="checkbox" className="size-5 shrink-0" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />
                      <span><b className="block font-semibold">ใช้ {needOf(rules)} แต้ม {rewardText(rules)}</b><span className="block text-sm text-stone-600">{usePoints && quote && quote.reward === 0 ? (rules.mode === 'cup' ? 'ต้องมีเครื่องดื่มในตะกร้า' : 'ยอดยังไม่พอให้ลดได้เต็ม') : `มีอยู่ ${me!.points} แต้ม`}</span></span></label>
                  )}
                  <section aria-label="สรุปยอด" className="rounded-[1.5rem] bg-white p-4">
                    <dl className="space-y-1.5 *:flex *:justify-between *:gap-3">
                      <div><dt>ค่าสินค้า {cart.count} ชิ้น</dt><dd><Price v={last?.subtotal ?? cart.total} /></dd></div>
                      {last && last.discount > 0 && <div><dt>ส่วนลด</dt><dd>-<Price v={last.discount} /></dd></div>}
                      {delivery && <div><dt>ค่าส่ง{last?.meters ? ` ${(last.meters / 1000).toFixed(1)} กม.` : ''}</dt><dd>{!last ? 'กำลังคิด…' : last.needPin ? 'รอปักหมุด' : last.far ? 'ไกลเกินระยะส่ง' : last.fee ? <Price v={last.fee} /> : 'ส่งฟรี'}</dd></div>}
                      <div className="border-t border-stone-200 pt-2 text-lg font-bold"><dt>รวม</dt><dd><Price v={total} /></dd></div>
                    </dl>
                    {menu.login && quote && quote.earned > 0 && <p className="mt-1 text-sm text-stone-600">ได้ {quote.earned} แต้มเมื่อชำระแล้ว</p>}
                  </section>
                </>
              )}
            </fieldset>
          )}
          {trouble}
        </div>
      </div>
      {changing && online && (
        <Dialog sheet title="เปลี่ยนรอบ" onClose={() => setChanging(false)}>
          <div className="space-y-3">
            {online.modes.length > 1 && <Choice label="วิธีรับของ" value={online.mode} options={online.modes} onChange={online.onMode} />}
            <SlotPicker mode={online.mode} shop={menu.online!} slot={online.slot} onPick={online.onSlot} />
            <button type="button" className="btn-dark min-h-14 w-full" onClick={() => setChanging(false)}>ใช้รอบนี้</button>
          </div>
        </Dialog>
      )}
    </Page>
  );
}

function Pay({ label, hint, checked, disabled, onPick }: { label: string; hint: string; checked: boolean; disabled?: boolean; onPick: () => void }) {
  return (
    <label className="relative flex min-h-16 cursor-pointer items-center gap-3 rounded-[1.5rem] border border-stone-300 bg-white px-3.5 py-2.5 leading-snug has-checked:border-brand has-disabled:opacity-60 has-focus-visible:outline-2">
      <input type="radio" name="pay" className="peer absolute inset-0 size-full cursor-pointer opacity-0" checked={checked} disabled={disabled} onChange={onPick} />
      <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${checked ? 'border-brand' : 'border-stone-500'}`}>{checked && <span className="size-2.5 rounded-full bg-brand" />}</span>
      <span><span className="block font-semibold">{label}</span><span className="block text-sm text-stone-600">{hint}</span></span>
    </label>
  );
}

function Item({ menu, item: { line: l, gone }, busy, onQty, onEdit }: { menu: ShopMenu; item: Cart['items'][number]; busy: boolean; onQty: (qty: number) => void; onEdit: () => void }) {
  const product = menu.products.find((p) => p.id === l.productId);
  const step = 'grid size-11 place-items-center disabled:opacity-45';
  return (
    <li id={`line-${l.id}`} tabIndex={-1} className="flex items-start gap-3 outline-none">
      <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full" style={{ backgroundColor: pastelOf(l.productId) }}>{product && <ProductPhoto catalog={menu} product={product} photos={PHOTOS} className={product.imageId ? 'size-full' : 'size-11'} />}</span>
      <div className="min-w-0 flex-1 leading-snug">
        <p className="font-semibold wrap-break-word">{l.name}</p>
        {l.options.length > 0 && <p className="text-sm text-stone-600">{l.options.map((o) => o.name).join(' · ')}</p>}
        {l.note && <p className="text-sm text-amber-900">“{l.note}”</p>}
        {gone ? <p className="mt-1 font-semibold text-red-700">หมดหรือเปลี่ยนตัวเลือกแล้ว</p> : (
          <div className="-ml-1.5 flex items-center">
            <button type="button" className={step} aria-label={`${l.qty === 1 ? 'เอาออก' : 'ลด'} ${l.name}`} disabled={busy} onClick={() => onQty(l.qty - 1)}><span className="grid size-8 place-items-center rounded-full bg-stone-200"><Icon name={l.qty === 1 ? 'trash' : 'minus'} className="size-4" /></span></button>
            <span className="min-w-6 text-center font-bold tabular-nums">{l.qty}</span>
            <button type="button" className={step} aria-label={`เพิ่ม ${l.name}`} disabled={busy || l.qty >= MAX_QTY} onClick={() => onQty(l.qty + 1)}><span className="grid size-8 place-items-center rounded-full bg-ink text-white"><Icon name="plus" className="size-4" /></span></button>
            {product && !product.soldOut && <button type="button" className="ml-1 min-h-11 px-2 text-sm font-semibold underline underline-offset-4" aria-label={`แก้ ${l.name}`} disabled={busy} onClick={onEdit}>แก้</button>}
          </div>
        )}
      </div>
      {gone ? <button type="button" className="btn-soft shrink-0 self-center" disabled={busy} onClick={() => onQty(0)}>เอาออก</button> : <span className="shrink-0 self-center rounded-xl bg-white px-2.5 py-1 font-bold"><Price v={lineTotal(l)} /></span>}
    </li>
  );
}
