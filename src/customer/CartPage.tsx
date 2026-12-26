import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Product } from '../domain/api';
import { type CartLine, lineTotal } from '../domain/cart';
import type { LineCustomer } from '../domain/line';
import { needOf, rewardText } from '../domain/member';
import { formatBaht } from '../domain/money';
import { makeLine } from '../domain/options';
import type { PayMethod } from '../domain/order';
import { normalCode, type PromoProblem, type Quote, readyAt, type Slot } from '../domain/shop';
import { suggestFor } from '../domain/suggest';
import { MAX_QTY, type ShopMenu } from '../domain/table-order';
import { Dialog } from '../ui/Dialog';
import { Icon, type IconName } from '../ui/Icon';
import { pastelOf } from '../ui/pastel';
import { ProductPhoto } from '../ui/ProductPhoto';
import { codeOf, problemOf, shopCall } from './api';
import { DeliveryPlace, isStale, type Place } from './DeliveryPlace';
import { type Mode, slotNote, SlotPicker } from './SlotPicker';
import { clock, dayName } from './time';
import { type Slip, Transfer } from './Transfer';
import { Choice, Page, PHOTOS, Price, Problem } from './ui';
import { type Cart, wantedOf } from './use-cart';
import { useStored } from './use-stored';

const PROMO_PROBLEMS: Record<PromoProblem, string> = { none: 'ไม่มีโค้ดนี้', min: 'ยอดยังไม่ถึงขั้นต่ำของโค้ดนี้', ended: 'โค้ดนี้หมดอายุแล้ว', used: 'โค้ดนี้ถูกใช้ครบแล้ว' };
const NOWHERE: Place = { address: '', pin: null, note: '' };
const SLIP = 'slip-file';

type Online = { mode: Mode; slot: Slot | null; modes: readonly (readonly [Mode, string])[]; onMode: (m: Mode) => void; onSlot: (s: Slot) => void };
/** ออเดอร์ตอนบันทึก QR หรือแนบสลิป ต้องไม่เปลี่ยนระหว่างที่ลูกค้าไปโอน key คือสิ่งที่มีผลต่อยอด */
type Paying = { key: string; mode: Mode; slot: Slot };
/** สิ่งที่ยังขาด at คือช่องที่แตะปุ่มล่างแล้วพาไป หรือสิ่งที่ทำให้เลย */
type Stop = { text: string; at?: string | (() => void) };

type Props = {
  code: string; menu: ShopMenu; cart: Cart; me: LineCustomer | null; /** ไม่มีคือสั่งที่โต๊ะ */ online: Online | null; remember: (id: string) => void;
  slip: Slip | null; onSlip: (s: Slip | null) => void; /** เปิดหน้าเมนู line คือรายการที่กลับไปแก้ */ onItem: (productId: string, line?: string) => void;
  reload: () => Promise<void>; onSent: () => void; onBack: () => void;
};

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

/** ทั้งตะกร้า การรับของ และชำระเงินอยู่หน้าเดียว ส่วนที่ครบแล้วพับเหลือแถวเดียว */
export function CartPage({ code, menu, cart, me, online, remember, slip, onSlip, onItem, reload, onSent, onBack }: Props) {
  const [saved, setSaved] = useStored<Place>('chatam-contact', NOWHERE, () => localStorage);
  const [method, setMethod] = useStored<PayMethod>('chatam-pay', 'promptpay');
  const [promo, setPromo] = useStored('chatam-promo', '');
  const [typed, setTyped] = useState(promo);
  const [usePoints, setUsePoints] = useStored('chatam-use-points', false);
  const [paying, setPaying] = useStored<Paying | null>('chatam-paying', null);
  const [unlocking, setUnlocking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef({ content: '', id: '' });

  // ยังไม่เคยบอกที่ส่งใช้ที่อยู่แรกในบัญชี
  const home = me?.addresses[0];
  const place: Place = !saved.address && !saved.pin && home ? { address: home.text, pin: home.pin, note: home.note } : { address: saved.address, pin: saved.pin, note: saved.note, from: saved.from, foundAt: saved.foundAt };
  const byKm = !!menu.online?.byKm;
  const placed = !!place.address.trim() && (!byKm || !!place.pin);
  const [placing, setPlacing] = useState(!placed || isStale(place));
  const [timing, setTiming] = useState(false);
  const [saving, setSaving] = useState(false);
  const setPlace = (change: Partial<Place>) => { setPlacing(true); setSaved({ ...place, ...change }); };

  const lost = cart.items.find((c) => c.gone);
  const lines = cart.items.map((c) => wantedOf(c.line));
  const wish = (mode: Mode) => ({ kind: mode, lines, promo, usePoints, pin: mode === 'delivery' ? place.pin : null });
  const locked = online && !lost && paying && JSON.stringify(wish(paying.mode)) === paying.key ? paying : null;
  const mode = locked?.mode ?? online?.mode;
  const slot = locked?.slot ?? online?.slot ?? null;
  const delivery = mode === 'delivery';
  const { quote, last, problem, again } = useQuote(mode && !lost && lines.length > 0 ? wish(mode) : null, reload);
  const total = online ? quote?.total ?? last?.total ?? cart.total : cart.total;
  const free = quote?.total === 0;
  const pay: PayMethod = free ? 'cash' : delivery || locked ? 'promptpay' : menu.promptpay ? method : 'cash';
  const rules = menu.points;
  const canUse = rules && me?.points != null && me.points >= needOf(rules);
  const choosing = delivery && !locked && (placing || !placed || !!quote?.far);
  const applyCode = () => { setPromo(normalCode(typed)); setTyped(normalCode(typed)); };
  // โค้ดที่พิมพ์ค้างไว้ใช้ให้เลยเมื่อแตะที่อื่น แถวเดิมบอกผล
  const doneSaving = () => { applyCode(); setSaving(false); };

  const missing: (Stop | false | null | undefined)[] = !online ? [] : [
    !slot && { text: 'เลือกรอบก่อน', at: () => setTiming(true) },
    delivery && byKm && !place.pin && { text: 'เลือกที่ส่งก่อน', at: 'cart-pin' },
    delivery && !place.address.trim() && { text: 'ใส่ที่อยู่ก่อน', at: 'cart-address' },
    quote?.far && { text: 'ไกลเกินระยะที่ร้านส่ง', at: 'cart-pin' },
    problem !== null && { text: 'ลองคิดยอดอีกครั้ง', at: again },
    !quote && { text: 'กำลังคิดยอด…' },
    pay === 'promptpay' && quote && !quote.payload && { text: 'ร้านยังไม่เปิดรับโอน' },
    pay === 'promptpay' && !(locked && slip) && { text: 'แนบสลิปเพื่อยืนยัน', at: SLIP },
  ];
  // คนที่กำลังโอนส่งได้แม้รอบเพิ่งปิด
  const stop: Stop | null = lost ? { text: 'เอารายการที่หมดออกก่อน', at: `line-${lost.line.id}` } : !menu.open && !locked ? { text: 'ร้านพักรับออเดอร์อยู่' } : missing.find((s): s is Stop => !!s) ?? null;
  const fix = ({ at }: Stop) => {
    if (typeof at === 'function') return at();
    const el = document.getElementById(at!);
    if (at === SLIP) return el?.click();
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  };
  const lock = () => { if (locked) return; onSlip(null); setError(null); setPlacing(false); setPaying({ key: JSON.stringify(wish(mode!)), mode: mode!, slot: slot! }); };
  const unlock = () => { onSlip(null); setError(null); setPaying(null); setUnlocking(false); };

  const send = async () => {
    if (busy || stop) return;
    const order = {
      code, lines, note: '', total,
      ...(online && { kind: mode, payMethod: pay, slot: { day: slot!.day, time: slot!.time }, contact: delivery ? { address: place.address.trim(), pin: place.pin, note: place.note } : null, promo, usePoints, ...(pay === 'promptpay' && { slip: slip!.data }) }),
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
      setPromo('');
      setUsePoints(false);
      setPaying(null);
      onSlip(null);
      if (delivery) setSaved(place);
      cart.clear();
      onSent();
    } catch (e) {
      setError(`${problemOf(e)}${codeOf(e) && locked && menu.phone ? ` ถ้าโอนเงินไปแล้วโทรหาร้านได้ที่ ${menu.phone}` : ''}`);
      setBusy(false);
      if (codeOf(e)) { await reload(); again(); }
    }
  };

  const add = (p: Product) => {
    if (p.optionGroupIds.length > 0) return onItem(p.id);
    setError(cart.add(makeLine(menu, p.id, [], 1, '')));
  };
  const frozen = busy || !!locked;
  const suggested = locked ? [] : suggestFor(menu, cart.items.map((c) => c.line.productId));
  const leave = busy ? () => {} : onBack;

  if (cart.count === 0) {
    return (
      <Page title="ตะกร้า" onBack={leave}>
        <div className={sheet}>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <span className="grid size-18 place-items-center rounded-full bg-white"><Icon name="menu" className="size-8" /></span>
            <p className="text-lg font-semibold">ยังไม่มีอะไรในตะกร้า</p>
            <button type="button" className="btn-main min-h-14 px-10" onClick={onBack}>ดูเมนู</button>
          </div>
          {menu.open && <Suggest title="เมนูแนะนำ" menu={menu} products={suggested} onAdd={add} />}
          {error && <Trouble text={error} />}
        </div>
      </Page>
    );
  }

  const sum = `฿${formatBaht(total)}`;
  const foot = stop && !busy ? <Bar disabled={!stop.at} onClick={() => fix(stop)} sum={sum}>{stop.text}</Bar>
    : <Bar main disabled={busy} onClick={() => void send()} sum={sum}>{busy ? 'กำลังส่ง…' : online ? 'ยืนยันคำสั่งซื้อ' : 'ส่งเข้าครัว'}</Bar>;
  // QR ขึ้นเมื่อยอดนิ่งแล้วเท่านั้น ลูกค้าจะได้ไม่โอนยอดเก่า
  const ready = !stop || stop.at === SLIP;
  const goods = last ? last.total - last.fee : 0;
  const freeOver = menu.online?.freeOver ?? 0;
  const short = delivery && last && last.fee > 0 && !last.far && !last.needPin && freeOver > goods ? freeOver - goods : 0;

  const found = promo && normalCode(typed) === promo ? (quote ?? last)?.promo : null;
  const applied = found && !found.problem ? found : null;
  const wrong = quote ? found?.problem : null;
  const byPoints = (last?.discount ?? 0) - (last?.promo && !last.promo.problem ? last.promo.amount : 0);
  return (
    <Page title="ตะกร้า" foot={foot} onBack={leave} top={online && mode && (
      <>
        <section aria-label="รอบ" className="flex items-center gap-2.5 rounded-[1.5rem] bg-panel p-2.5 leading-snug">
          <span className="shrink-0 rounded-[1rem] bg-ink px-3 py-1.5 text-sm font-semibold text-white">{delivery ? 'จัดส่ง' : 'มารับเอง'}</span>
          <p className="min-w-0 flex-1">{slot ? <><b className="block font-semibold">{`${delivery ? 'รอบส่ง' : 'รอบรับ'} ${!delivery && dayName(slot.at) !== 'วันนี้' ? `${dayName(slot.at)} ` : ''}${slot.time}`}</b><span className="block text-sm text-stone-600">{delivery ? slotNote(mode, slot, menu.online!) : `${slot.orders ? `คิวก่อนหน้า ${slot.orders} คิว` : 'ยังไม่มีคิว'} · พร้อมรับประมาณ ${clock(readyAt(slot, Date.now(), menu.online!.pickup.pieceMin))}`}</span></> : <b className="font-semibold">ยังไม่ได้เลือกรอบ</b>}</p>
          {!locked && <button type="button" aria-label="เปลี่ยนรอบหรือวิธีรับ" className={`${small} bg-white`} disabled={busy} onClick={() => setTiming(true)}>เปลี่ยน</button>}
        </section>
        {locked && (
          <div className="flex items-center gap-3 rounded-[1.5rem] bg-butter py-2 pr-2 pl-4 leading-snug">
            <p role="status" className="min-w-0 flex-1 text-sm">ล็อกรายการไว้ให้ตรงกับยอดโอน</p>
            <button type="button" className={`${small} bg-white`} disabled={busy} onClick={() => setUnlocking(true)}>แก้ออเดอร์</button>
          </div>
        )}
      </>
    )}>
      <div className={sheet}>
        {paying && !locked && (
          <div className="rounded-[1.5rem] bg-butter p-4 leading-snug">
            <p role="alert"><b className="font-semibold">ออเดอร์เปลี่ยนไปหลังบันทึก QR</b> ถ้าโอนไปแล้ว อย่าโอนซ้ำ โทรหาร้านก่อน</p>
            <div className="mt-2 flex flex-wrap gap-2">{menu.phone && <CallShop phone={menu.phone} />}<button type="button" className={`${small} bg-white`} onClick={unlock}>ยังไม่ได้โอน</button></div>
          </div>
        )}
        <section aria-label="รายการ" className="space-y-4">
          <ul className="space-y-4">{cart.items.map((c) => <Item key={c.line.id} menu={menu} item={c} frozen={frozen} onQty={(n) => cart.setQty(c.line.id, n)} onEdit={() => onItem(c.line.productId, c.line.id)} />)}</ul>
          {!locked && <button type="button" className="min-h-11 w-full rounded-full border border-dashed border-stone-400 font-semibold active:bg-stone-200" onClick={leave}>+ เพิ่มเมนู</button>}
        </section>
        {!online && <p className="text-center text-sm text-stone-600">สั่งเพิ่มได้เรื่อย ๆ จ่ายทีเดียวตอนเช็คบิล</p>}

        {online && mode && (
          <>
            {delivery && !choosing && <Row icon="pin" title={place.address.trim()} detail={place.note.trim()} label="แก้ที่ส่ง" onEdit={locked ? undefined : () => setPlacing(true)} />}
            {choosing && (
              <div className="space-y-2.5">
                <DeliveryPlace place={place} set={setPlace} menu={menu} me={me} />
                {placed && !quote?.far && <button type="button" className="btn-dark w-full" onClick={() => setPlacing(false)}>ใช้ที่ส่งนี้</button>}
              </div>
            )}

            <section aria-label="ส่วนลด" className="space-y-2.5">
              {applied ? (
                <div className={saveRow}>
                  <SaveIcon name="tag" on />
                  <p role="status" className="min-w-0 flex-1 wrap-break-word"><b className="block font-semibold">โค้ด {promo}</b><span className="block text-sm font-semibold text-green-800">ลด {formatBaht(applied.amount)} บาท</span></p>
                  {!locked && <button type="button" className={`${small} bg-panel`} aria-label={`เอาโค้ด ${promo} ออก`} disabled={busy} onClick={() => { setTyped(''); setPromo(''); }}>เอาออก</button>}
                </div>
              ) : saving && !frozen ? (
                <form className={`${saveRow} outline-2 outline-brand`} onSubmit={(e) => { e.preventDefault(); doneSaving(); }}>
                  <SaveIcon name="tag" />
                  <input aria-label="โค้ดส่วนลด" autoFocus className="min-h-11 w-full min-w-0 flex-1 bg-transparent uppercase outline-none placeholder:text-stone-600 placeholder:normal-case" maxLength={20} placeholder="พิมพ์โค้ดส่วนลด" autoComplete="off" enterKeyHint="done" value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={doneSaving} />
                  {typed.trim() && <button className={`${small} bg-ink text-white active:bg-stone-800`}>ใช้โค้ด</button>}
                </form>
              ) : !locked && (
                <button type="button" aria-label="โค้ดส่วนลด" aria-describedby="cart-saving" disabled={busy} onClick={() => setSaving(true)} className={`${saveRow} w-full text-left active:bg-stone-200`}>
                  <SaveIcon name="tag" />
                  <span className="min-w-0 flex-1"><b className="block font-semibold">โค้ดส่วนลด</b><span id="cart-saving" role="status" className={`block text-sm wrap-break-word ${wrong ? 'font-semibold text-red-800' : 'text-stone-700'}`}>{wrong ? `${promo} · ${PROMO_PROBLEMS[wrong]}` : 'แตะเพื่อพิมพ์โค้ด'}</span></span>
                </button>
              )}
              {!locked && canUse && (
                <label className={`${saveRow} cursor-pointer`}>
                  <SaveIcon name="star" on={usePoints} />
                  <span className="min-w-0 flex-1"><b className="block font-semibold">ใช้ {needOf(rules)} แต้ม {rewardText(rules)}</b><span className="block text-sm text-stone-700">{usePoints && quote && quote.reward === 0 ? (rules.mode === 'cup' ? 'ต้องมีเครื่องดื่มในตะกร้า' : 'ยอดยังไม่พอให้ลดได้เต็ม') : `มีอยู่ ${me!.points} แต้ม`}</span></span>
                  <input type="checkbox" className="mr-1.5 size-6 shrink-0" disabled={busy} checked={usePoints} onChange={(e) => setUsePoints(e.target.checked)} />
                </label>
              )}
            </section>

            {!free && (
              <section aria-label="วิธีชำระเงิน" className="space-y-2.5">
                <h2 className={heading}>วิธีชำระเงิน</h2>
                <Pay label="โอน / สแกน QR พร้อมเพย์" hint={menu.promptpay ? 'แนบสลิป ร้านตรวจสอบก่อนยืนยันการชำระ' : 'ร้านยังไม่เปิดรับโอน'} checked={pay === 'promptpay'} disabled={frozen || !menu.promptpay} onPick={() => setMethod('promptpay')} />
                {!delivery && !locked && <Pay label="ชำระที่ร้านตอนรับ" hint="เงินสดหรือโอนที่เคาน์เตอร์" checked={pay === 'cash'} disabled={busy} onPick={() => setMethod('cash')} />}
                {pay === 'promptpay' && (ready && quote?.payload
                  ? <Transfer total={quote.total} payload={quote.payload} shopName={menu.shopName} slip={locked ? slip : null} disabled={busy} inputId={SLIP} onSave={lock} onSlip={(next) => { lock(); onSlip(next); }} />
                  : <p className="grid min-h-40 place-items-center rounded-[1.5rem] bg-white p-4 text-center text-stone-600">{stop?.at ? 'กรอกข้อมูลให้ครบ แล้ว QR จะขึ้นตรงนี้' : stop?.text}</p>)}
              </section>
            )}

            <section aria-label="สรุปยอด" className="rounded-[1.5rem] bg-white px-4 py-3.5">
              <h2 className="text-lg font-semibold">รายละเอียดคำสั่งซื้อ</h2>
              <ul className="my-2.5 space-y-2.5 border-b border-stone-200 pb-3">{cart.items.filter((c) => !c.gone).map((c) => <Detail key={c.line.id} line={c.line} />)}</ul>
              <dl className="space-y-1 *:flex *:justify-between *:gap-3">
                <div><dt>ค่าสินค้า {cart.count} ชิ้น</dt><dd><Price v={last?.subtotal ?? cart.total} /></dd></div>
                {applied && <div><dt className="min-w-0 wrap-break-word">โค้ด {promo}</dt><dd className="font-semibold text-green-800">-<Price v={applied.amount} /></dd></div>}
                {byPoints > 0 && <div><dt>ส่วนลดจากแต้ม</dt><dd className="font-semibold text-green-800">-<Price v={byPoints} /></dd></div>}
                {delivery && <div><dt>ค่าส่ง{last?.meters ? ` ${(last.meters / 1000).toFixed(1)} กม.` : ''}</dt><dd>{!last ? 'กำลังคิด…' : last.needPin ? 'รอเลือกที่ส่ง' : last.far ? 'ไกลเกินระยะส่ง' : last.fee ? <Price v={last.fee} /> : 'ส่งฟรี'}</dd></div>}
                <div className="border-t border-stone-200 pt-1.5 text-lg font-bold"><dt>รวม</dt><dd><Price v={total} /></dd></div>
              </dl>
              {short > 0 && !locked && <div className="mt-2 rounded-2xl bg-sky px-3 py-2 text-sm font-semibold">สั่งอีก {formatBaht(short)} บาท ส่งฟรี<span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full bg-ink" style={{ width: `${(goods / freeOver) * 100}%` }} /></span></div>}
              {menu.login && quote && quote.earned > 0 && <p className="mt-1 text-sm text-stone-600">ได้ {quote.earned} แต้มเมื่อชำระแล้ว</p>}
            </section>
          </>
        )}
        {suggested.length > 0 && menu.open && <Suggest title="สั่งคู่กันไหม" menu={menu} products={suggested} onAdd={add} />}
        {(error ?? problem) && <Trouble text={(error ?? problem)!} />}
      </div>
      {timing && online && mode && !locked && (
        <Dialog sheet title="รับของเมื่อไหร่" onClose={() => setTiming(false)}>
          <div className="space-y-3">
            {online.modes.length > 1 && <Choice label="วิธีรับของ" value={mode} options={online.modes} onChange={online.onMode} />}
            <SlotPicker mode={mode} shop={menu.online!} slot={slot} onPick={online.onSlot} />
            <button type="button" className="btn-main min-h-14 w-full" onClick={() => setTiming(false)}>ใช้รอบนี้</button>
          </div>
        </Dialog>
      )}
      {unlocking && (
        <Dialog title="แก้ออเดอร์" onClose={() => setUnlocking(false)}>
          <p>ถ้าโอนเงินไปแล้ว อย่าเพิ่งแก้ โทรหาร้านก่อน ยอดในสลิปจะได้ตรงกับบิล</p>
          <div className="mt-4 grid gap-2">{menu.phone && <a className="btn-soft min-h-14" href={`tel:${menu.phone}`}><Icon name="phone" />โทรหาร้าน</a>}<button type="button" className="btn-main min-h-14" onClick={unlock}>ยังไม่ได้โอน แก้ออเดอร์</button></div>
        </Dialog>
      )}
    </Page>
  );
}

const sheet = '-mx-4 -mb-28 min-h-[calc(100%+7rem)] space-y-6 rounded-t-[2rem] bg-panel px-4 pt-6 pb-28';
const heading = 'px-0.5 text-lg font-semibold';
const small = 'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[1rem] px-3 text-sm font-semibold active:bg-stone-200';
const saveRow = 'flex min-h-16 items-center gap-3 rounded-[1.5rem] bg-white py-2.5 pr-2 pl-3 leading-snug';
const SaveIcon = ({ name, on }: { name: IconName; on?: boolean }) => <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full ${on ? 'bg-brand' : 'bg-brand-tint'}`}><Icon name={name} className="size-5" /></span>;
/** ปุ่มล่างของหน้า เทาคือยังขาดอะไรอยู่ แตะแล้วพาไปทำ ส้มคือสั่งได้ */
const Bar = ({ children, sum, main, disabled, onClick }: { children: string; sum: string; main?: boolean; disabled: boolean; onClick: () => void }) => (
  <button type="button" disabled={disabled} onClick={onClick} className={`flex h-15 w-full items-center justify-center rounded-full px-5 text-lg font-semibold whitespace-pre shadow-xl ${main && !disabled ? 'bg-brand active:bg-brand-press' : 'bg-stone-300 text-stone-700 active:bg-stone-400'}`}>
    <span className="truncate">{children}</span><span className="shrink-0 tabular-nums">{` · ${sum}`}</span>
  </button>
);
const CallShop = ({ phone }: { phone: string }) => <a className={`${small} bg-white`} href={`tel:${phone}`}><Icon name="phone" className="size-4.5" />โทรหาร้าน</a>;

/** หน้ายาว สิ่งที่เพิ่งโผล่มาต้องเลื่อนมาให้เห็น */
function Arrive({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'center' }); }, []);
  return <div ref={ref}>{children}</div>;
}
const Trouble = ({ text }: { text: string }) => <Arrive key={text}><Problem>{text}</Problem></Arrive>;

/** เรื่องที่ครบแล้วพับเหลือแถวเดียว ไม่มี onEdit คือแก้ไม่ได้ตอนนี้ */
function Row({ icon, title, detail, label, onEdit }: { icon: IconName; title: string; detail: string; label: string; onEdit?: () => void }) {
  return (
    <div className="flex min-h-16 items-center gap-3 rounded-[1.5rem] bg-white py-2.5 pr-2 pl-3 leading-snug">
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-tint"><Icon name={icon} className="size-5" /></span>
      <p className="min-w-0 flex-1 wrap-break-word"><b className="block font-semibold">{title}</b>{detail && <span className="block text-sm text-stone-700">{detail}</span>}</p>
      {onEdit && <button type="button" aria-label={label} className={`${small} bg-panel`} onClick={onEdit}>แก้</button>}
    </div>
  );
}

/** หนึ่งรายการในสรุปยอด แยกราคาเมนูกับตัวเลือกที่คิดเงินเพิ่ม บวกกันได้เท่ายอดของรายการ */
function Detail({ line: l }: { line: CartLine }) {
  const free = l.options.filter((o) => o.priceDelta === 0).map((o) => o.name).join(' · ');
  return (
    <li className="leading-snug">
      <p className="flex justify-between gap-3"><span className="min-w-0 wrap-break-word"><span className="tabular-nums">{l.qty} ×</span> {l.name}</span><Price v={l.unitPrice * l.qty} /></p>
      {free && <p className="text-sm text-stone-600">{free}</p>}
      {l.options.filter((o) => o.priceDelta !== 0).map((o) => <p key={o.optionId} className="flex justify-between gap-3 text-sm text-stone-600"><span className="min-w-0 wrap-break-word">{o.priceDelta > 0 ? '+ ' : ''}{o.name}</span><span className="shrink-0">{o.priceDelta < 0 && '-'}<Price v={Math.abs(o.priceDelta) * l.qty} /></span></p>)}
      {l.note && <p className="text-sm text-amber-900">“{l.note}”</p>}
    </li>
  );
}

function Suggest({ title, menu, products, onAdd }: { title: string; menu: ShopMenu; products: Product[]; onAdd: (p: Product) => void }) {
  return (
    <section aria-label={title}>
      <h2 className={`${heading} mb-2.5`}>{title}</h2>
      <div className="relative -mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
        {products.map((p) => (
          <button key={p.id} type="button" aria-label={`เพิ่ม ${p.name} ${formatBaht(p.price)} บาท`} onClick={() => onAdd(p)} className="flex w-44 shrink-0 items-center gap-2.5 rounded-[1.5rem] bg-white p-2 text-left leading-snug active:bg-stone-200">
            <Photo menu={menu} id={p.id} className="size-12 rounded-[1rem]" />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{p.name}</span><span className="block text-sm"><Price v={p.price} /></span></span>
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-white"><Icon name="plus" className="size-4" /></span>
          </button>
        ))}
      </div>
    </section>
  );
}

function Photo({ menu, id, className }: { menu: ShopMenu; id: string; className: string }) {
  const product = menu.products.find((p) => p.id === id);
  return <span className={`grid shrink-0 place-items-center overflow-hidden ${className}`} style={{ backgroundColor: pastelOf(id) }}>{product && <ProductPhoto catalog={menu} product={product} photos={PHOTOS} className={product.imageId ? 'size-full' : 'size-4/5'} />}</span>;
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

function Item({ menu, item: { line: l, gone }, frozen, onQty, onEdit }: { menu: ShopMenu; item: Cart['items'][number]; frozen: boolean; onQty: (qty: number) => void; onEdit: () => void }) {
  const product = menu.products.find((p) => p.id === l.productId);
  const step = 'grid size-11 place-items-center disabled:opacity-45';
  const detail = [...l.options.map((o) => o.name), ...(l.qty > 1 && !gone ? [`ชิ้นละ ฿${formatBaht(lineTotal(l) / l.qty)}`] : [])].join(' · ');
  return (
    <li id={`line-${l.id}`} tabIndex={-1} className="flex items-center gap-3 outline-none">
      <Photo menu={menu} id={l.productId} className="size-14 rounded-full" />
      <div className="min-w-0 flex-1 leading-snug">
        <p className="font-semibold wrap-break-word">{l.name}</p>
        {detail && <p className="text-sm text-stone-600">{detail}</p>}
        {l.note && <p className="text-sm text-amber-900">“{l.note}”</p>}
        {gone ? <p className="mt-1 font-semibold text-red-700">หมดหรือเปลี่ยนตัวเลือกแล้ว</p> : frozen ? <p className="text-sm font-semibold">{l.qty} ชิ้น</p> : (
          <div className="-mb-1.5 -ml-1.5 flex items-center">
            <button type="button" className={step} aria-label={`${l.qty === 1 ? 'เอาออก' : 'ลด'} ${l.name}`} onClick={() => onQty(l.qty - 1)}><span className="grid size-8 place-items-center rounded-full bg-stone-200"><Icon name={l.qty === 1 ? 'trash' : 'minus'} className="size-4" /></span></button>
            <span className="min-w-6 text-center font-bold tabular-nums">{l.qty}</span>
            <button type="button" className={step} aria-label={`เพิ่ม ${l.name}`} disabled={l.qty >= MAX_QTY} onClick={() => onQty(l.qty + 1)}><span className="grid size-8 place-items-center rounded-full bg-ink text-white"><Icon name="plus" className="size-4" /></span></button>
            {product && !product.soldOut && <button type="button" className="ml-1 min-h-11 px-2 text-sm font-semibold underline underline-offset-4" aria-label={`แก้ ${l.name}`} onClick={onEdit}>แก้</button>}
          </div>
        )}
      </div>
      {gone ? <button type="button" className="btn-soft shrink-0" onClick={() => onQty(0)}>เอาออก</button> : <span className="shrink-0 rounded-xl bg-white px-2.5 py-1 font-bold"><Price v={lineTotal(l)} /></span>}
    </li>
  );
}
