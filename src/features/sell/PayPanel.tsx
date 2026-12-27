import { toDataURL } from 'qrcode';
import { type FormEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { changeDue } from '../../domain/cart';
import { type BillMember, memberName } from '../../domain/member';
import { bahtExact, formatBaht, parseBaht, type Satang } from '../../domain/money';
import { PAY_NAMES, type PaidBy, type PayMethod } from '../../domain/order';
import { promptPayPayload } from '../../domain/promptpay';
import { Icon, type IconName } from '../../ui/Icon';
import { lookUp } from '../members/lookup';

/** เหตุผลที่ยังใช้วิธีนั้นไม่ได้ */
export type PayBlocks = Record<PaidBy, string | null>;
/** ที่พิมพ์ค้างไว้ เช่น 12. นับเป็น 12 */
const typedCash = (text: string): Satang => parseBaht(text.replace(/\.$/, '')) ?? 0;
type Props = {
  total: Satang;
  promptpayId: string;
  start?: PaidBy;
  busy: boolean;
  blocks: PayBlocks;
  /** ไม่ส่งมาคือที่นี่ติดหนี้ไม่ได้ จึงไม่แสดงเลย */
  credit?: { member: BillMember | null };
  /** ชื่อและแต้มของสมาชิก อยู่ใต้ยอดที่ต้องจ่าย */
  member?: ReactNode;
  /** received คือเงินสดที่รับมา */
  onPay: (method: PayMethod, received: Satang | null) => void;
};
const METHODS: [Exclude<PayMethod, 'credit'>, IconName[]][] = [['cash', ['cash']], ['promptpay', ['qr']], ['mixed', ['cash', 'qr']]];
/** ส่วนรับเงินในหน้าต่างชำระเงิน ใช้ร่วมกันทั้งหน้าขาย เก็บเงินโต๊ะ และรับชำระหนี้ */
export function PayPanel({ total, promptpayId, start = 'cash', busy, blocks, credit, member, onPay }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const [method, setMethod] = useState<PayMethod>(start);
  const [text, setText] = useState('');
  const usesCash = method === 'cash' || method === 'mixed';
  const cash = typedCash(text);
  const change = changeDue(total, cash);
  const split = method === 'mixed' && cash > 0 && change === null;
  // จ่ายผสมรอให้พิมพ์เงินสดเสร็จก่อน QR จะได้ไม่เปลี่ยนยอดทุกตัวที่กด
  const qrTotal = method === 'promptpay' ? total : split ? total - cash : null;
  const qr = usePromptPayQr(promptpayId, qrTotal, split ? 400 : 0);
  const ready = !busy && (method === 'credit' ? !!credit?.member : method === 'promptpay' || split ? qr !== null : change !== null && (method === 'cash' || cash > 0));
  const blockOf = (m: PayMethod) => (m === 'mixed' ? blocks.promptpay ?? blocks.cash : m === 'credit' ? null : blocks[m]);
  const reasons = [...new Set([blocks.cash, blocks.promptpay].filter((r) => r !== null))];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    if (method === 'mixed' && !split) onPay('cash', cash); // เงินสดพอทั้งบิล จึงเป็นเงินสดล้วนมีเงินทอน
    else onPay(method, usesCash ? cash : null);
  };
  useEffect(() => {
    // หน้า QR และติดหนี้ไม่มีช่องพิมพ์ หรือแตะที่ว่างแล้วช่องเงินเสียโฟกัส ยังกด Enter ยืนยันได้ กดค้างมาจากหน้าก่อนไม่นับ
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || e.defaultPrevented || (e.target as HTMLElement).closest('button, a, input')) return;
      e.preventDefault();
      form.current?.requestSubmit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // เมาส์และนิ้วไม่ย้ายโฟกัสออกจากช่องเงิน พิมพ์ต่อหรือกด Enter ได้เลย ไม่ไปกดปุ่มเดิมซ้ำ
  const keepFocus = (e: MouseEvent) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); };

  return (
    <div className="space-y-2.5 md:space-y-3 short:space-y-2" onMouseDown={keepFocus}>
      <div role="group" aria-label="ยอดที่ต้องจ่าย" className={`rounded-3xl bg-panel p-2.5 text-center leading-tight md:p-3 short:py-1.5 ${member ? 'md:grid md:grid-cols-2 md:items-center md:gap-4' : ''}`}>
        <div className={member ? '' : 'short:flex short:items-center short:justify-center short:gap-4'}>
          <p className="text-stone-600">ยอดที่ต้องจ่าย</p>
          <p className="text-4xl font-bold text-emerald-700 tabular-nums md:text-5xl short:text-4xl">{bahtExact(total)}</p>
        </div>
        {member}
      </div>
      <div role="group" aria-label="วิธีจ่าย" className="grid grid-cols-3 gap-2">
        {METHODS.map(([m, icons]) => (
          <button key={m} type="button" aria-label={PAY_NAMES[m]} aria-pressed={method === m} disabled={busy || blockOf(m) !== null} onClick={() => setMethod(m)}
            className="btn min-h-16 flex-col gap-0 rounded-full short:min-h-12 short:flex-row short:gap-2 max-md:min-h-20 max-md:rounded-3xl max-md:py-2 border border-stone-300 bg-white px-1 text-sm leading-tight font-medium active:bg-stone-100 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white md:text-base">
            <span className="flex gap-1.5">{icons.map((i) => <Icon key={i} name={i} className="size-5 md:size-6" />)}</span>
            {/* จอแคบขึ้นบรรทัดใหม่ได้เฉพาะระหว่างคำ */}
            <span>{PAY_NAMES[m].split(' + ').map((word, i) => <span key={word}>{i > 0 && <> <Plus /> </>}<span className="inline-block">{word}</span></span>)}</span>
          </button>
        ))}
      </div>
      {reasons.map((r) => <p key={r} className="text-sm font-semibold text-amber-900">{r}</p>)}
      {credit && (
        <div className="flex items-center gap-1 text-stone-600">
          <span className="shrink-0">วิธีอื่น:</span>
          <button type="button" aria-pressed={method === 'credit'} disabled={busy || !credit.member} onClick={() => setMethod('credit')}
            className="btn min-w-0 rounded-full px-2 font-normal sm:px-4 active:bg-stone-100 aria-pressed:bg-ink aria-pressed:text-white">
            <Icon name="user" className="size-5" /><span className="truncate">{credit.member ? `ติดหนี้ ${memberName(credit.member)}` : 'ติดหนี้ (เลือกสมาชิกก่อน)'}</span>
          </button>
        </div>
      )}
      {/* จอกว้างสองฝั่ง ซ้ายใส่เงินหรือสแกน ขวาแป้นตัวเลขกับปุ่มยืนยัน */}
      <form ref={form} onSubmit={submit} className="grid gap-x-4 gap-y-2 md:grid-cols-2 md:gap-y-3 short:gap-y-2">
        {usesCash && <CashPad total={total} cash={cash} text={text} onText={setText} mixed={method === 'mixed'} busy={busy} />}
        {method === 'promptpay' && <QrBox id={promptpayId} total={total} src={qr} />}
        {method === 'mixed' && <QrBox id={promptpayId} total={qrTotal} src={qr} small />}
        {method === 'credit' && credit?.member && <Credit total={total} member={credit.member} />}
        {/* มือถือจอเตี้ย ยอดกับปุ่มยืนยันติดขอบล่างให้เห็นตลอด */}
        <div className="flex gap-2 bg-white max-md:sticky max-md:-bottom-4 max-md:-mx-4 max-md:-mb-4 max-md:px-4 max-md:pt-2 max-md:pb-4 md:col-start-2 md:flex-col md:gap-3 short:gap-2">
          {split ? <Status tone="bg-sky" label="ส่วนที่จ่ายพร้อมเพย์" amount={total - cash} />
            : method === 'cash' && change === null ? <Status tone="bg-red-600/10 text-red-700" label="ยังขาดอีก" amount={total - cash} />
            : usesCash && change !== null && (method === 'cash' || cash > 0) ? <Status tone="bg-emerald-700/10 text-emerald-700" label="เงินทอน" amount={change} /> : null}
          <button className="btn min-h-14 min-w-0 flex-1 rounded-full bg-emerald-700 px-2 text-white active:bg-emerald-900 md:min-h-16 md:w-full md:flex-none md:text-xl" disabled={!ready}>
            <span>{method === 'mixed' && cash === 0 ? 'ใส่ยอดเงินสดที่รับมาก่อน' : <>{method === 'credit' ? 'บันทึกติดหนี้' : 'ยืนยันรับเงิน'}<span className="max-md:hidden"> (Enter)</span></>}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

function Status({ tone, label, amount }: { tone: string; label: string; amount: Satang }) {
  return (
    <div role="status" className={`min-w-0 flex-1 rounded-2xl px-3 py-1.5 text-right leading-tight md:flex-none md:py-2 short:py-1.5 ${tone}`}>
      <p className="text-sm text-stone-600">{label}</p>
      <p className="text-xl font-bold tabular-nums md:text-4xl short:text-3xl">{bahtExact(amount)}</p>
    </div>
  );
}

/** เครื่องหมายบวกของฟอนต์ Prompt เล็กกว่าตัวเลขมาก จึงขยายให้อ่านออก */
export const Plus = () => <span className="text-[1.45em] leading-none">+</span>;
const NOTES = [10, 20, 50, 100, 500, 1000];
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'];
/** ข้อความที่พิมพ์ค้างได้ เช่น 12. รวมถึงว่าง */
const TYPING = /^(\d{0,7})(\.\d{0,2})?$/;
const asText = (v: Satang) => (v % 100 === 0 ? String(v / 100) : (v / 100).toFixed(2));

type PadProps = { total: Satang; cash: Satang; text: string; onText: (t: string) => void; /** จ่ายผสม รับเงินสดแค่บางส่วน */ mixed: boolean; busy: boolean };
function CashPad({ total, cash, text, onText, mixed, busy }: PadProps) {
  const input = useRef<HTMLInputElement>(null);
  const type = (raw: string) => {
    const next = raw.replaceAll(',', '').replace(/^0+(?=\d)/, '');
    if (TYPING.test(next)) onText(next === '.' ? '0.' : next);
  };
  useEffect(() => {
    input.current?.focus();
    // แตะที่ว่างแล้วช่องเงินเสียโฟกัส แต่ยังพิมพ์จากคีย์บอร์ดต่อได้
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target === input.current) return;
      if (/^[\d.]$|^Backspace$/.test(e.key)) input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const key = 'btn min-h-12 rounded-full border border-stone-300 bg-white font-medium active:bg-stone-200';
  return (
    <>
      <div className={`space-y-2 md:space-y-3 ${mixed ? '' : 'md:row-span-2'}`}>
        <label className="relative block rounded-3xl border border-stone-300 px-3 py-1.5 text-right leading-tight focus-within:border-ink md:py-3">
          <span className="block text-sm text-stone-600">{mixed ? 'รับเงินสดมา (ส่วนที่เหลือจ่ายพร้อมเพย์)' : 'รับเงินสดมา'}</span>
          <span aria-hidden className="block text-3xl font-bold tabular-nums md:text-4xl">{bahtExact(cash)}</span>
          {/* ช่องจริงใสทับอยู่ ตัวเลขที่เห็นจึงมีทศนิยมครบเสมอ และแป้นพิมพ์ของ iPad ไม่ขึ้นมาบัง */}
          <input ref={input} data-autofocus aria-label="รับเงินสดมา (บาท)" inputMode="none" autoComplete="off" value={text} onChange={(e) => type(e.target.value)}
            onClick={(e) => e.currentTarget.setSelectionRange(text.length, text.length)} className="absolute inset-0 size-full cursor-default opacity-0" />
        </label>
        <div className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-[repeat(4,1fr)_1.1fr_1.4fr] md:grid-cols-3">
          {NOTES.map((n) => <button key={n} type="button" className={`${key} px-0 max-md:text-sm md:text-lg`} disabled={busy} onClick={() => type(asText(cash + n * 100))}><span className="whitespace-nowrap"><Plus />{n.toLocaleString('en-US')}</span></button>)}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {!mixed && <button type="button" className={key} disabled={busy} onClick={() => onText(asText(total))}>พอดี</button>}
          <button type="button" className={`btn rounded-full font-medium text-red-700 active:bg-stone-100 ${mixed ? 'col-start-2' : ''}`} disabled={busy} onClick={() => onText('')}>ล้าง</button>
        </div>
        {!mixed && <p className="text-sm text-stone-600 max-md:hidden">กดธนบัตรที่ลูกค้าให้ กดซ้ำเพื่อบวกเพิ่ม หรือพิมพ์ตัวเลขเอง</p>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((k) => <button key={k} type="button" aria-label={k === '.' ? 'จุด' : undefined} className={`${key} text-xl md:min-h-14 md:text-2xl md:[@media(min-height:840px)]:min-h-16`} disabled={busy} onClick={() => type(text + k)}>{k === '.' ? <span className="text-[1.7em] leading-none font-bold">.</span> : k}</button>)}
        <button type="button" aria-label="ลบตัวท้าย" className={`${key} md:min-h-14`} disabled={busy} onClick={() => onText(text.slice(0, -1))}><Icon name="erase" /></button>
      </div>
    </>
  );
}

/** รูป QR ของยอดนี้ เป็น null ระหว่างที่ยังไม่ตรงกับยอดล่าสุด */
function usePromptPayQr(id: string, total: Satang | null, wait: number): string | null {
  const [made, setMade] = useState<{ key: string; src: string } | null>(null);
  const key = `${id}:${total}`;
  useEffect(() => {
    if (total === null) return;
    let stale = false;
    const timer = setTimeout(() => void toDataURL(promptPayPayload(id, total), { width: 640, margin: 2 }).then((src) => { if (!stale) setMade({ key: `${id}:${total}`, src }); }, console.error), wait);
    return () => { stale = true; clearTimeout(timer); };
  }, [id, total, wait]);
  return total !== null && made?.key === key ? made.src : null;
}

/** กรอบ QR จ่ายผสมเป็นแบบเล็ก จองที่ไว้ก่อนใส่เงินสด แป้นตัวเลขจึงไม่ขยับระหว่างกด */
function QrBox({ id, total, src, small }: { id: string; total: Satang | null; src: string | null; small?: boolean }) {
  return (
    <div className={`text-center ${small ? 'md:flex md:items-center md:gap-3 md:text-left' : ''} ${total === null ? 'max-md:hidden' : ''}`}>
      <div className={`grid place-items-center rounded-3xl border border-stone-300 bg-white p-2 ${small ? 'h-60 md:aspect-square md:h-[clamp(8.75rem,100dvh-41rem,13rem)] md:shrink-0' : 'h-[clamp(14rem,38dvh,20rem)]'}`}>
        {total !== null && src ? <img src={src} alt={`QR พร้อมเพย์ ${formatBaht(total)} บาท`} className="h-full min-h-0 rounded-xl object-contain" />
          : <span className="px-2 text-sm text-stone-600">{total === null ? 'QR ของส่วนที่เหลือจะขึ้นตรงนี้' : 'กำลังสร้าง QR…'}</span>}
      </div>
      <p className={`mt-2 text-sm text-stone-600 ${small ? 'md:mt-0' : ''}`}>เช็กเงินเข้าในแอปธนาคารก่อนกดยืนยัน<br />บัญชีพร้อมเพย์ {id}</p>
    </div>
  );
}

function Credit({ total, member }: { total: Satang; member: BillMember }) {
  const [debt, setDebt] = useState<Satang | null>(null);
  useEffect(() => {
    let stale = false;
    lookUp(member.phone).then((m) => { if (!stale) setDebt(m?.debt ?? 0); }, () => {}); // ไม่มีเน็ตก็ติดหนี้ได้ แค่ไม่รู้ยอดเดิม
    return () => { stale = true; };
  }, [member.phone]);
  return (
    <div className="space-y-1 rounded-3xl bg-butter p-4 text-lg">
      <p>บันทึกเป็นหนี้ของ <b>{memberName(member)}</b> {bahtExact(total)}</p>
      {debt !== null && <p>{debt < 0 ? `จ่ายเกินไว้ ${bahtExact(-debt)}` : `หนี้เดิม ${bahtExact(debt)}`} รวมบิลนี้ค้าง <b>{bahtExact(Math.max(0, debt + total))}</b></p>}
      <p className="text-base">ยังไม่ได้รับเงิน รับชำระทีหลังได้ที่แท็บสมาชิก</p>
    </div>
  );
}
