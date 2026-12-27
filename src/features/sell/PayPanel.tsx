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
  /** received คือเงินสดที่รับมา */
  onPay: (method: PayMethod, received: Satang | null) => void;
};
const METHODS: [Exclude<PayMethod, 'credit'>, IconName[]][] = [['cash', ['cash']], ['promptpay', ['qr']], ['mixed', ['cash', 'qr']]];
const GREEN = 'btn min-h-14 w-full rounded-full bg-emerald-700 text-lg text-white active:bg-emerald-900 md:min-h-16 md:text-xl';

/** ส่วนรับเงินในหน้าต่างชำระเงิน ใช้ร่วมกันทั้งหน้าขาย เก็บเงินโต๊ะ และรับชำระหนี้ */
export function PayPanel({ total, promptpayId, start = 'cash', busy, blocks, credit, onPay }: Props) {
  const [method, setMethod] = useState<PayMethod>(start);
  const [text, setText] = useState('');
  /** จ่ายผสม: ใส่เงินสดแล้ว กำลังให้ลูกค้าสแกนส่วนที่เหลือ */
  const [scanning, setScanning] = useState(false);
  const cash = typedCash(text);
  const blockOf = (m: PayMethod) => (m === 'mixed' ? blocks.promptpay ?? blocks.cash : m === 'credit' ? null : blocks[m]);
  const reasons = [...new Set([blocks.cash, blocks.promptpay].filter((r) => r !== null))];
  const choose = (m: PayMethod) => { setMethod(m); setScanning(false); };
  // เมาส์และนิ้วไม่ย้ายโฟกัสออกจากช่องเงิน พิมพ์ต่อหรือกด Enter ได้เลย ไม่ไปกดปุ่มเดิมซ้ำ
  const keepFocus = (e: MouseEvent) => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); };

  return (
    <div className="space-y-2.5 md:space-y-3" onMouseDown={keepFocus}>
      <div role="group" aria-label="ยอดที่ต้องจ่าย" className="rounded-3xl bg-panel p-2.5 text-center leading-tight md:p-3">
        <p className="text-stone-600">ยอดที่ต้องจ่าย</p>
        <p className="text-4xl font-bold text-emerald-700 tabular-nums md:text-5xl">{bahtExact(total)}</p>
      </div>
      <div role="group" aria-label="วิธีจ่าย" className="grid grid-cols-3 gap-2">
        {METHODS.map(([m, icons]) => (
          <button key={m} type="button" aria-label={PAY_NAMES[m]} aria-pressed={method === m} disabled={busy || blockOf(m) !== null} onClick={() => choose(m)}
            className="btn min-h-16 flex-col gap-0.5 rounded-[2rem] max-md:min-h-20 max-md:rounded-3xl max-md:py-2 border border-stone-300 bg-white px-1 text-sm leading-tight active:bg-stone-100 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white md:text-base">
            <span className="flex gap-1.5">{icons.map((i) => <Icon key={i} name={i} className="size-5 md:size-6" />)}</span>
            {/* จอแคบขึ้นบรรทัดใหม่ได้เฉพาะระหว่างคำ */}
            <span>{PAY_NAMES[m].split(' + ').map((word, i) => <span key={word}>{i > 0 && <> <Plus /> </>}<span className="inline-block">{word}</span></span>)}</span>
          </button>
        ))}
      </div>
      {reasons.map((r) => <p key={r} className="text-sm font-semibold text-amber-900">{r}</p>)}
      {credit && !scanning && (
        <div className="flex items-center gap-1 text-stone-600">
          <span className="shrink-0">วิธีอื่น:</span>
          <button type="button" aria-pressed={method === 'credit'} disabled={busy || !credit.member} onClick={() => choose('credit')}
            className="btn min-w-0 rounded-full px-2 font-normal sm:px-4 active:bg-stone-100 aria-pressed:bg-ink aria-pressed:text-white">
            <Icon name="user" className="size-5" /><span className="truncate">{credit.member ? `ติดหนี้ ${memberName(credit.member)}` : 'ติดหนี้ (เลือกสมาชิกก่อน)'}</span>
          </button>
        </div>
      )}
      {method === 'credit' && credit?.member ? <Credit total={total} member={credit.member} busy={busy} onPay={() => onPay('credit', null)} />
        : method === 'promptpay' ? <PromptPay id={promptpayId} total={total} busy={busy} onPay={() => onPay('promptpay', null)} />
        : method === 'mixed' && scanning ? (
          <PromptPay id={promptpayId} total={total - cash} busy={busy} onPay={() => onPay('mixed', cash)}>
            <div className="mx-auto flex max-w-md items-center justify-between gap-2 rounded-3xl bg-panel py-2 pr-2 pl-5 text-left">
              <p className="leading-snug">รับเงินสด <b>{bahtExact(cash)}</b><br />ให้ลูกค้าโอนอีก <b>{bahtExact(total - cash)}</b></p>
              <button type="button" className="btn-soft shrink-0" disabled={busy} onClick={() => setScanning(false)}>แก้เงินสด</button>
            </div>
          </PromptPay>
        ) : <CashPad total={total} text={text} onText={setText} split={method === 'mixed'} busy={busy} onNext={() => (method === 'mixed' ? setScanning(true) : onPay('cash', cash))} />}
    </div>
  );
}

/** เครื่องหมายบวกของฟอนต์ Prompt เล็กกว่าตัวเลขมาก จึงขยายให้อ่านออก */
const Plus = () => <span className="text-[1.45em] leading-none">+</span>;
const NOTES = [10, 20, 50, 100, 500, 1000];
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0'];
/** ข้อความที่พิมพ์ค้างได้ เช่น 12. รวมถึงว่าง */
const TYPING = /^(\d{0,7})(\.\d{0,2})?$/;
const asText = (v: Satang) => (v % 100 === 0 ? String(v / 100) : (v / 100).toFixed(2));

type PadProps = { total: Satang; text: string; onText: (t: string) => void; /** จ่ายผสม รับเงินสดแค่บางส่วน */ split: boolean; busy: boolean; onNext: () => void };
function CashPad({ total, text, onText, split, busy, onNext }: PadProps) {
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cash = typedCash(text);
  const change = changeDue(total, cash);
  const ready = !busy && (split ? cash > 0 && cash < total : change !== null);
  const type = (raw: string) => {
    const next = raw.replaceAll(',', '').replace(/^0+(?=\d)/, '');
    if (TYPING.test(next)) onText(next === '.' ? '0.' : next);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) onNext();
  };
  useEffect(() => {
    input.current?.focus();
    // แตะที่ว่างแล้วช่องเงินเสียโฟกัส แต่ยังพิมพ์จากคีย์บอร์ดต่อได้
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || at === input.current) return;
      if (/^[\d.]$|^Backspace$/.test(e.key)) input.current?.focus();
      else if (e.key === 'Enter' && !at.closest('button, a, input')) { e.preventDefault(); form.current?.requestSubmit(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [tone, label, amount] = split
    ? change !== null ? ['bg-butter', 'เงินสดพอแล้ว ไม่ต้องโอน เลือกเงินสดด้านบน', null] as const
      : ['bg-sky', cash > 0 ? 'ให้ลูกค้าโอนอีก' : 'ใส่เงินสดที่รับก่อน', total - cash] as const
    : change === null ? ['bg-red-100 text-red-700', 'ยังขาดอีก', total - cash] as const : ['bg-mint text-emerald-900', 'เงินทอน', change] as const;
  const key = 'btn min-h-12 rounded-full border border-stone-300 bg-white font-medium active:bg-stone-200';
  return (
    <form ref={form} onSubmit={submit} className="grid gap-x-4 gap-y-2 md:grid-cols-2 md:gap-y-3">
      <div className="space-y-2 md:row-span-2 md:space-y-3">
        <label className="relative block rounded-3xl border border-stone-300 px-3 py-1.5 text-right leading-tight focus-within:border-ink md:py-3">
          <span className="block text-sm text-stone-600">รับเงินสดมา</span>
          <span aria-hidden className="block text-3xl font-bold tabular-nums md:text-4xl">{bahtExact(cash)}</span>
          {/* ช่องจริงใสทับอยู่ ตัวเลขที่เห็นจึงมีทศนิยมครบเสมอ และแป้นพิมพ์ของ iPad ไม่ขึ้นมาบัง */}
          <input ref={input} data-autofocus aria-label="รับเงินสดมา (บาท)" inputMode="none" autoComplete="off" value={text} onChange={(e) => type(e.target.value)}
            onClick={(e) => e.currentTarget.setSelectionRange(text.length, text.length)} className="absolute inset-0 size-full cursor-default opacity-0" />
        </label>
        <div className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-[repeat(4,1fr)_1.1fr_1.4fr] md:grid-cols-3">
          {NOTES.map((n) => <button key={n} type="button" className={`${key} px-0 max-md:text-sm md:text-lg`} disabled={busy} onClick={() => type(asText(cash + n * 100))}><span className="whitespace-nowrap"><Plus />{n.toLocaleString('en-US')}</span></button>)}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {!split && <button type="button" className={key} disabled={busy} onClick={() => onText(asText(total))}>พอดี</button>}
          <button type="button" className={`btn rounded-full font-medium active:bg-stone-100 ${split ? 'col-span-2' : ''}`} disabled={busy} onClick={() => onText('')}>ล้าง</button>
        </div>
        <p className="text-sm text-stone-600 max-md:hidden">{split ? 'ใส่เงินสดที่ลูกค้าให้ ส่วนที่เหลือจะเป็น QR ให้โอน' : 'กดธนบัตรที่ลูกค้าให้ กดซ้ำเพื่อบวกเพิ่ม หรือพิมพ์ตัวเลขเอง'}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((k) => <button key={k} type="button" aria-label={k === '.' ? 'จุด' : undefined} className={`${key} text-xl md:min-h-14 md:text-2xl md:[@media(min-height:840px)]:min-h-16`} disabled={busy} onClick={() => type(text + k)}>{k === '.' ? <span className="text-[1.7em] leading-none font-bold">.</span> : k}</button>)}
        <button type="button" aria-label="ลบตัวท้าย" className={`${key} md:min-h-14`} disabled={busy} onClick={() => onText(text.slice(0, -1))}><Icon name="erase" /></button>
      </div>
      {/* มือถือจอเตี้ย ยอดกับปุ่มยืนยันติดขอบล่างให้เห็นตลอด */}
      <div className="flex gap-2 bg-white max-md:sticky max-md:-bottom-4 max-md:-mx-4 max-md:-mb-4 max-md:px-4 max-md:pt-2 max-md:pb-4 md:flex-col md:gap-3">
        <div role="status" className={`min-w-0 flex-1 rounded-2xl px-3 py-1.5 text-right leading-tight md:py-2 ${tone}`}>
          <p className="text-sm">{label}</p>
          {amount !== null && <p className="text-xl font-bold tabular-nums md:text-4xl">{bahtExact(amount)}</p>}
        </div>
        <button className={`${GREEN} px-2 max-md:w-1/2 max-md:text-base`} disabled={!ready}><span>{split ? <>แสดง QR<span className="max-[359px]:hidden"> ให้โอน</span></> : 'ยืนยันรับเงิน'}<span className="max-md:hidden"> (Enter)</span></span></button>
      </div>
    </form>
  );
}

function PromptPay({ id, total, busy, onPay, children }: { id: string; total: Satang; busy: boolean; onPay: () => void; children?: ReactNode }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => void toDataURL(promptPayPayload(id, total), { width: 640, margin: 2 }).then(setSrc), [id, total]);
  return (
    <div className="space-y-3 text-center">
      {children}
      {src && <img src={src} alt={`QR พร้อมเพย์ ${formatBaht(total)} บาท`} className="mx-auto w-full max-w-[min(18rem,34dvh)] rounded-xl" />}
      <p>เช็กเงินเข้าในแอปธนาคารก่อนกดยืนยัน<br />บัญชีพร้อมเพย์ {id}</p>
      <div className="max-md:sticky max-md:-bottom-4 max-md:-mx-4 max-md:-mb-4 max-md:bg-white max-md:px-4 max-md:pt-2 max-md:pb-4"><button type="button" className={GREEN} disabled={busy} onClick={onPay}>ได้รับเงินแล้ว</button></div>
    </div>
  );
}

function Credit({ total, member, busy, onPay }: { total: Satang; member: BillMember; busy: boolean; onPay: () => void }) {
  const [debt, setDebt] = useState<Satang | null>(null);
  useEffect(() => {
    let stale = false;
    lookUp(member.phone).then((m) => { if (!stale) setDebt(m?.debt ?? 0); }, () => {}); // ไม่มีเน็ตก็ติดหนี้ได้ แค่ไม่รู้ยอดเดิม
    return () => { stale = true; };
  }, [member.phone]);
  return (
    <div className="space-y-3">
      <div className="space-y-1 rounded-3xl bg-butter p-4 text-lg">
        <p>บันทึกเป็นหนี้ของ <b>{memberName(member)}</b> {bahtExact(total)}</p>
        {debt !== null && <p>{debt < 0 ? `จ่ายเกินไว้ ${bahtExact(-debt)}` : `หนี้เดิม ${bahtExact(debt)}`} รวมบิลนี้ค้าง <b>{bahtExact(Math.max(0, debt + total))}</b></p>}
        <p className="text-base">ยังไม่ได้รับเงิน รับชำระทีหลังได้ที่แท็บสมาชิก</p>
      </div>
      <button type="button" className={GREEN} disabled={busy} onClick={onPay}>บันทึกติดหนี้</button>
    </div>
  );
}
