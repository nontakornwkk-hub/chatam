import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { lineTotal } from '../domain/cart';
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
import { type Mode, SlotPicker, slotNote } from './SlotPicker';
import { type Slip, Transfer } from './Transfer';
import { Choice, Page, PHOTOS, Pill, Price, Problem } from './ui';
import { type Cart, wantedOf } from './use-cart';
import { useStored } from './use-stored';

const PinPicker = lazy(() => import('../map/PinPicker').then((m) => ({ default: m.PinPicker })));
const PROMO_PROBLEMS: Record<PromoProblem, string> = { none: 'ไม่มีโค้ดนี้', min: 'ยอดยังไม่ถึงขั้นต่ำของโค้ดนี้', ended: 'โค้ดนี้หมดอายุแล้ว', used: 'โค้ดนี้ถูกใช้ครบแล้ว' };
type Contact = { name: string; phone: string; address: string; pin: { lat: number; lng: number } | null; note: string };
const NOBODY: Contact = { name: '', phone: '', address: '', pin: null, note: '' };

type Online = { mode: Mode; slot: Slot | null; modes: readonly (readonly [Mode, string])[]; onMode: (m: Mode) => void; onSlot: (s: Slot) => void };
type Props = { code: string; menu: ShopMenu; cart: Cart; me: LineCustomer | null; /** ไม่มีคือสั่งที่โต๊ะ */ online: Online | null; remember: (id: string) => void; reload: () => Promise<void>; onSent: () => void; onBack: () => void };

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

export function CartPage({ code, menu, cart, me, online, remember, reload, onSent, onBack }: Props) {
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

  // ช่องที่ยังว่างใช้ข้อมูลจากบัญชี
  const home = me?.addresses[0];
  const who: Contact = { ...contact, name: contact.name || (me?.name ?? ''), phone: contact.phone || (me?.phone ?? ''), ...(!contact.address && home && { address: home.text, pin: home.pin, note: home.note }) };
  const set = (change: Partial<Contact>) => setContact({ ...who, ...change });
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

  const stop = gone ? 'เอารายการที่หมดออกก่อน' : !menu.open ? 'ร้านพักรับออเดอร์อยู่' : !online ? null
    : !online.slot ? 'เลือกรอบก่อน' : !who.name.trim() || !phone ? 'ใส่ชื่อและเบอร์โทรก่อน' : delivery && !who.address.trim() ? 'ใส่ที่อยู่ก่อน'
    : quote?.needPin ? 'ปักหมุดที่ส่งก่อน' : quote?.far ? 'ไกลเกินระยะที่ร้านส่ง' : problem ? 'คิดยอดไม่สำเร็จ' : !quote ? 'กำลังคิดยอด…'
    : pay === 'promptpay' && !quote.payload ? 'ร้านยังไม่เปิดรับโอน' : pay === 'promptpay' && !slip ? 'แนบสลิปเพื่อยืนยัน' : null;

  const send = async () => {
    if (busy || stop) return;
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

  const foot = cart.count > 0 && <SlideButton round label={online ? 'ยืนยันคำสั่งซื้อ' : 'ส่งเข้าครัว'} disabled={busy || !!stop} onDone={() => void send()}>{busy ? 'กำลังส่ง…' : `${stop ?? (online ? 'เลื่อนเพื่อสั่ง' : 'เลื่อนเพื่อส่งออเดอร์')} · ฿${formatBaht(total)}`}</SlideButton>;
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
        <div className="-mx-4 -mb-28 space-y-4 rounded-t-[2rem] bg-panel px-4 pt-5 pb-28 max-sm:min-h-[calc(100dvh-10rem)]">
          {cart.count === 0 && <p className="py-8 text-center text-stone-600">ยังไม่มีอะไรในตะกร้า</p>}
          <ul className="space-y-4">{cart.items.map((c) => <Item key={c.line.id} menu={menu} item={c} busy={busy} onQty={(n) => cart.setQty(c.line.id, n)} />)}</ul>
          <button type="button" className="min-h-11 w-full rounded-full border border-dashed border-stone-400 font-medium active:bg-stone-200" onClick={onBack}>+ เพิ่มเมนู</button>
          {cart.count > 0 && (
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              <Box label="บอกร้านเพิ่มเติม"><input className="field border-transparent" value={note} maxLength={150} placeholder={online ? 'เช่น แยกน้ำแข็ง' : 'เช่น ขอช้อนเพิ่ม'} onChange={(e) => setNote(e.target.value)} /></Box>
              {!online && <p className="text-center text-sm text-stone-600">สั่งเพิ่มได้เรื่อย ๆ จ่ายทีเดียวตอนเช็คบิล</p>}
              {online && (
                <>
                  <section aria-label="ผู้รับ" className="space-y-2">
                    <h2 className="px-0.5 text-lg font-semibold">{delivery ? 'ส่งให้ใคร' : 'ใครมารับ'}</h2>
                    <div className="grid grid-cols-2 gap-2">
                      <input aria-label="ชื่อ" className="field border-transparent" autoComplete="name" maxLength={60} placeholder="ชื่อ" value={who.name} onChange={(e) => set({ name: e.target.value })} />
                      <input aria-label="เบอร์โทร" className="field border-transparent" type="tel" autoComplete="tel" maxLength={20} placeholder="เบอร์โทร" value={who.phone} onChange={(e) => set({ phone: e.target.value })} />
                    </div>
                    {delivery && <Where who={who} set={set} menu={menu} me={me} />}
                  </section>
                  <form className="flex rounded-full bg-white p-0.5 has-focus-visible:outline-2" onSubmit={(e) => { e.preventDefault(); setPromo(typed.trim().toUpperCase()); }}>
                    <input aria-label="โค้ดส่วนลด" className="min-w-0 flex-1 bg-transparent px-4 uppercase outline-none placeholder:normal-case" maxLength={20} placeholder="ใส่โค้ดส่วนลด" value={typed} onChange={(e) => { setTyped(e.target.value); if (!e.target.value) setPromo(''); }} />
                    <button className="min-h-11 shrink-0 rounded-full bg-ink px-4 text-sm font-semibold text-white disabled:bg-stone-500" disabled={!typed.trim()}>ใช้โค้ด</button>
                  </form>
                  {promo && quote?.promo && <p role="status" className={`-mt-2 px-3 text-sm font-semibold ${quote.promo.problem ? 'text-red-800' : 'text-green-800'}`}>{quote.promo.problem ? PROMO_PROBLEMS[quote.promo.problem] : `ใช้โค้ด ${promo} ลด ${formatBaht(quote.promo.amount)} บาท`}</p>}
                  {canUse && (
                    <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-[1.25rem] bg-white px-4 py-2 leading-snug"><input type="checkbox" className="size-5 shrink-0" checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />
                      <span><b className="block font-semibold">ใช้ {needOf(rules)} แต้ม {rewardText(rules)}</b><span className="block text-sm text-stone-600">{usePoints && quote && quote.reward === 0 ? (rules.mode === 'cup' ? 'ต้องมีเครื่องดื่มในตะกร้า' : 'ยอดยังไม่พอให้ลดได้เต็ม') : `มีอยู่ ${me!.points} แต้ม`}</span></span></label>
                  )}
                  {last && (last.discount > 0 || delivery) && (
                    <dl className="space-y-1 px-1 *:flex *:justify-between">
                      <div><dt>ค่าสินค้า</dt><dd><Price v={last.subtotal} /></dd></div>
                      {last.discount > 0 && <div><dt>ส่วนลด</dt><dd>-<Price v={last.discount} /></dd></div>}
                      {delivery && <div><dt>ค่าส่ง{last.meters ? ` ${(last.meters / 1000).toFixed(1)} กม.` : ''}</dt><dd>{last.needPin ? 'รอปักหมุด' : <Price v={last.fee} />}</dd></div>}
                    </dl>
                  )}
                  {!free && (
                    <section aria-label="วิธีชำระเงิน" className="space-y-2.5">
                      <h2 className="px-0.5 text-lg font-semibold">วิธีชำระเงิน</h2>
                      <Pay label="โอน / สแกน QR พร้อมเพย์" hint={menu.promptpay ? 'แนบสลิป ร้านตรวจสอบก่อนยืนยันการชำระ' : 'ร้านยังไม่เปิดรับโอน'} checked={pay === 'promptpay'} disabled={!menu.promptpay} onPick={() => setMethod('promptpay')} />
                      {!delivery && <Pay label="ชำระที่ร้านตอนรับ" hint="เงินสดหรือโอนที่เคาน์เตอร์" checked={pay === 'cash'} onPick={() => setMethod('cash')} />}
                      {pay === 'promptpay' && quote?.payload && <Transfer total={quote.total} payload={quote.payload} shopName={menu.shopName} slip={slip} disabled={busy} onSlip={setSlip} />}
                    </section>
                  )}
                  {menu.login && quote && quote.earned > 0 && <p className="text-center text-sm text-stone-600">บิลนี้ได้ {quote.earned} แต้มเมื่อชำระแล้ว</p>}
                </>
              )}
            </fieldset>
          )}
          {(error ?? problem) && <Problem>{error ?? problem}</Problem>}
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

const Box = ({ label, children }: { label: string; children: ReactNode }) => <label className="block"><span className="mb-1.5 block px-0.5 font-semibold">{label}</span>{children}</label>;

function Pay({ label, hint, checked, disabled, onPick }: { label: string; hint: string; checked: boolean; disabled?: boolean; onPick: () => void }) {
  return (
    <label className="relative flex min-h-16 cursor-pointer items-center gap-3 rounded-[1.5rem] border border-stone-300 bg-white px-3.5 py-2.5 leading-snug has-checked:border-brand has-disabled:opacity-60 has-focus-visible:outline-2">
      <input type="radio" name="pay" className="peer absolute inset-0 size-full cursor-pointer opacity-0" checked={checked} disabled={disabled} onChange={onPick} />
      <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${checked ? 'border-brand' : 'border-stone-500'}`}>{checked && <span className="size-2.5 rounded-full bg-brand" />}</span>
      <span><span className="block font-semibold">{label}</span><span className="block text-sm text-stone-600">{hint}</span></span>
    </label>
  );
}

function Item({ menu, item: { line: l, gone }, busy, onQty }: { menu: ShopMenu; item: Cart['items'][number]; busy: boolean; onQty: (qty: number) => void }) {
  const product = menu.products.find((p) => p.id === l.productId);
  const step = 'grid size-11 place-items-center disabled:opacity-45';
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full" style={{ backgroundColor: pastelOf(l.productId) }}>{product && <ProductPhoto catalog={menu} product={product} photos={PHOTOS} className={product.imageId ? 'size-full' : 'size-11'} />}</span>
      <div className="min-w-0 flex-1 leading-snug">
        <p className="font-semibold wrap-break-word">{l.name}</p>
        {l.options.length > 0 && <p className="text-sm text-stone-600">{l.options.map((o) => o.name).join(' · ')}</p>}
        {l.note && <p className="text-sm text-amber-900">“{l.note}”</p>}
        {gone ? <p className="mt-1 font-semibold text-red-700">หมดหรือเปลี่ยนตัวเลือกแล้ว</p> : (
          <div className="-ml-1.5 flex items-center">
            <button type="button" className={step} aria-label={`ลด ${l.name}`} disabled={busy} onClick={() => onQty(l.qty - 1)}><span className="grid size-8 place-items-center rounded-full bg-stone-200"><Icon name="minus" className="size-4" /></span></button>
            <span className="min-w-6 text-center font-bold tabular-nums">{l.qty}</span>
            <button type="button" className={step} aria-label={`เพิ่ม ${l.name}`} disabled={busy || l.qty >= MAX_QTY} onClick={() => onQty(l.qty + 1)}><span className="grid size-8 place-items-center rounded-full bg-ink text-white"><Icon name="plus" className="size-4" /></span></button>
          </div>
        )}
      </div>
      {gone ? <button type="button" className="btn-soft shrink-0 self-center" disabled={busy} onClick={() => onQty(0)}>เอาออก</button> : <span className="shrink-0 self-center rounded-xl bg-white px-2.5 py-1 font-bold"><Price v={lineTotal(l)} /></span>}
    </li>
  );
}

function Where({ who, set, menu, me }: { who: Contact; set: (c: Partial<Contact>) => void; menu: ShopMenu; me: LineCustomer | null }) {
  const [pinning, setPinning] = useState(false);
  return (
    <>
      {(me?.addresses.length ?? 0) > 1 && <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">{me!.addresses.map((a) => <button key={a.id} type="button" className="chip min-h-11 bg-white" aria-pressed={who.address === a.text} onClick={() => set({ address: a.text, pin: a.pin, note: a.note })}>{a.label}</button>)}</div>}
      <textarea aria-label="ที่อยู่จัดส่ง" className="field min-h-20 resize-none border-transparent py-3" maxLength={300} placeholder="บ้านเลขที่ ซอย ถนน จุดสังเกต" value={who.address} onChange={(e) => set({ address: e.target.value })} />
      <button type="button" className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left ${who.pin ? 'bg-mint' : 'bg-butter'}`} onClick={() => setPinning(true)}><Icon name="navigate" /><span className="flex-1 font-semibold">{who.pin ? 'ปักหมุดแล้ว แตะเพื่อแก้' : 'ปักหมุดที่ส่งบนแผนที่'}</span>{menu.online!.byKm && !who.pin && <Pill>ใช้คิดค่าส่ง</Pill>}</button>
      {pinning && <Suspense><PinPicker title="ปักหมุดที่ส่ง" confirm="ยืนยันจุดนี้" here hint={{ noted: !!who.note }} spot={who.pin} shop={menu.online!.map.shop} onSave={(pin, note) => { set({ pin, ...(note && { note }) }); return Promise.resolve(null); }} onClose={() => setPinning(false)} /></Suspense>}
    </>
  );
}
