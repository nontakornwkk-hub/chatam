import { type FormEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { AuthError, getBackend } from '../../backend';
import { type BillMember, formatPhone, type Member, memberName, type MemberSort, needOf, parsePhone, type PointRules } from '../../domain/member';
import { Dialog } from '../../ui/Dialog';
import { Icon, type IconName } from '../../ui/Icon';
import { pastelOf } from '../../ui/pastel';
import { searchMembers } from './lookup';
import { Avatar } from './parts';

export const CONSENT = 'บอกลูกค้าก่อนสมัคร: ร้านเก็บเบอร์และชื่อเล่นไว้สะสมแต้มและดูประวัติซื้อเท่านั้น ขอลบได้ทุกเมื่อ';
const SORTS: [MemberSort, string][] = [['recent', 'ซื้อล่าสุด'], ['points', 'แต้มมากสุด'], ['name', 'ชื่อ ก-ฮ']];
const MAX_SHOWN = 200;
const DAY_MS = 86400_000;
const NEW_DAYS = 7;

const dayOf = (at: string | number) => Date.parse(new Date(at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }));
function ago(at: string, now: number): string {
  const days = Math.round((dayOf(now) - dayOf(at)) / DAY_MS);
  if (days <= 0) return 'วันนี้';
  if (days === 1) return 'เมื่อวาน';
  return days < 30 ? `${days} วันก่อน` : new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' });
}
/** เบอร์มือถือที่ยังขาดหลักสุดท้ายหน้าตาเหมือนเบอร์บ้าน จึงรอให้ครบก่อนชวนสมัคร */
function fullPhone(text: string): string | null {
  const phone = parsePhone(text);
  return phone && !/^0[689]\d{7}$/.test(phone) ? phone : null;
}

type Result = { key: string; at: number; members: Member[]; problem?: 'offline' | 'login' };
type Props = { rules: PointRules; onPick: (m: BillMember) => void; onClose: () => void };

/** แตะชื่อครั้งเดียวใส่ในบิล พิมพ์เบอร์ใหม่ก็สมัครได้จากที่นี่ */
export function MemberDialog({ rules, onPick, onClose }: Props) {
  const [text, setText] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [sort, setSort] = useState<MemberSort>('recent');
  const [result, setResult] = useState<Result | null>(null);
  const [round, setRound] = useState(0);
  const [pins, setPins] = useState<Record<string, boolean>>({});
  const [pinFailed, setPinFailed] = useState(false);
  const entered = useRef(false);
  const nameField = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // จอสัมผัสไม่เปิดแป้นพิมพ์ให้เอง เพราะจะบังรายชื่อที่แตะได้เลย
  const [typing] = useState(() => !window.matchMedia?.('(pointer: coarse)').matches);

  const phone = fullPhone(text);
  const search = phone ?? text.trim();
  // เบอร์ครบแล้วต้องหาจากทุกคน ไม่อย่างนั้นคนที่ไม่ได้ปักหมุดจะถูกชวนสมัครซ้ำ
  const pinned = pinnedOnly && !phone;
  const key = JSON.stringify([search, pinned, sort, round]);
  const settled = result?.key === key ? result : null;

  useEffect(() => {
    let stale = false;
    const show = (r: Omit<Result, 'key' | 'at'>) => { if (!stale) setResult({ key, at: Date.now(), ...r }); };
    const timer = setTimeout(() => {
      searchMembers({ search, pinned, sort }).then(
        (members) => show({ members }),
        (e) => show({ members: [], problem: e instanceof AuthError ? 'login' : 'offline' }),
      );
    }, search ? 150 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [key, search, pinned, sort]);
  useEffect(() => { list.current?.scrollTo?.({ top: 0 }); }, [settled?.key]);

  const pick = (m: Member) => onPick({ phone: m.phone, name: m.name, balance: m.points });
  /** กด Enter แล้วเหลือคนเดียวก็ใช้คนนั้น ถ้าเป็นเบอร์ใหม่ก็ไปช่องชื่อ */
  const advance = (r: Result) => {
    if (r.members.length === 1 && search) pick(r.members[0]!);
    else nameField.current?.focus();
  };
  // กด Enter เร็วกว่าผลค้นหา ให้รอผลของคำที่พิมพ์จริงก่อน
  useEffect(() => {
    if (!settled || !entered.current) return;
    entered.current = false;
    advance(settled);
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (settled) advance(settled);
    else entered.current = true;
  };
  const togglePin = async (m: Member) => {
    const next = !(pins[m.id] ?? m.pinned);
    setPinFailed(false);
    setPins((p) => ({ ...p, [m.id]: next }));
    try {
      await getBackend().call('pin_member', { id: m.id, pinned: next });
    } catch {
      setPins((p) => ({ ...p, [m.id]: !next }));
      setPinFailed(true);
    }
  };

  const members = result?.members ?? [];
  const problem = settled?.problem;
  const joining = phone && settled && members.length === 0;
  return (
    <Dialog title="เลือกสมาชิก" onClose={onClose} wide>
      <div className="flex h-[min(44rem,calc(92dvh-6.75rem))] flex-col">
        <form role="search" onSubmit={submit} className="shrink-0 space-y-2.5 pb-3">
          <div className="flex gap-2 max-sm:flex-col">
            <label className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-[1.4rem] bg-panel pr-1 pl-5 focus-within:outline-2">
              <Icon name="search" className="size-6 text-stone-600" />
              <input data-autofocus={typing || undefined} aria-label="ค้นหาสมาชิก" placeholder="ชื่อหรือเบอร์โทร" enterKeyHint="search" autoComplete="off" maxLength={60} value={text}
                onChange={(e) => { entered.current = false; setText(e.target.value); }} className="min-h-14 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-stone-500" />
              {text && <button type="button" aria-label="ล้างคำค้นหา" onClick={(e) => { setText(''); e.currentTarget.closest('label')?.querySelector('input')?.focus(); }} className="grid size-12 shrink-0 place-items-center rounded-full active:bg-stone-200"><Icon name="close" className="size-5" /></button>}
            </label>
            <div role="group" aria-label="แสดง" className="flex shrink-0 rounded-[1.4rem] bg-panel p-1">
              {([[false, 'ทั้งหมด', 'members'], [true, 'ปักหมุด', 'pin']] as [boolean, string, IconName][]).map(([value, label, icon]) => (
                <button key={label} type="button" aria-pressed={pinnedOnly === value} onClick={() => setPinnedOnly(value)}
                  className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-[1.15rem] px-4 font-medium whitespace-nowrap transition-colors aria-pressed:bg-ink aria-pressed:text-white"><Icon name={icon} className="size-5" />{label}</button>
              ))}
            </div>
          </div>
          <div role="group" aria-label="เรียงตาม" className="flex gap-2">
            {SORTS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={sort === id} onClick={() => setSort(id)}
                className="min-h-12 rounded-[1.25rem] border border-stone-300 px-4 text-sm font-medium whitespace-nowrap transition-colors active:bg-stone-100 aria-pressed:border-brand aria-pressed:bg-brand-tint aria-pressed:font-semibold max-sm:flex-1 max-sm:px-1">{label}</button>
            ))}
          </div>
        </form>
        {pinFailed && <p role="alert" className="mb-2 shrink-0 rounded-2xl bg-amber-100 p-3 font-semibold">ปักหมุดไม่สำเร็จ ต้องต่ออินเทอร์เน็ตก่อน</p>}
        <div ref={list} aria-busy={!settled} className="-mx-2 min-h-0 flex-1 overflow-y-auto px-2 pb-1">
          {!result ? <Loading />
            : members.length > 0 ? (
              <>
                <ul aria-label="รายชื่อสมาชิก" className={`space-y-2 transition-opacity duration-200 starting:opacity-0 ${settled ? '' : 'opacity-60'}`}>
                  {members.map((m) => <Row key={m.id} member={m} rules={rules} now={result.at} pinned={pins[m.id] ?? m.pinned} disabled={!settled} onPick={() => pick(m)} onPin={() => void togglePin(m)} />)}
                </ul>
                {members.length >= MAX_SHOWN && <p className="p-4 text-center text-stone-600">แสดง {MAX_SHOWN} คนแรก พิมพ์ชื่อหรือเบอร์เพื่อหาคนอื่น</p>}
              </>
            )
            : joining ? <Join key={phone} phone={phone} problem={problem} nameField={nameField} onJoin={(name) => onPick({ phone, name, balance: problem ? null : 0 })} />
            : problem ? (
              <Empty icon="members" title={problem === 'login' ? 'ล็อกอินหมดอายุ' : 'ไม่มีเน็ต เปิดรายชื่อไม่ได้'} detail="พิมพ์เบอร์ให้ครบ แล้วสะสมแต้มให้ลูกค้าได้เลย">
                <button type="button" className="btn-soft" onClick={() => setRound((n) => n + 1)}><Icon name="recall" className="size-5" />ลองอีกครั้ง</button>
              </Empty>
            )
            : text.trim() ? <Empty icon="search" title="ไม่พบสมาชิกที่ค้นหา" detail="ลูกค้าใหม่ พิมพ์เบอร์ให้ครบเพื่อสมัคร" />
            : pinnedOnly ? <Empty icon="pin" title="ยังไม่ได้ปักหมุดใคร" detail="แตะหมุดท้ายชื่อลูกค้าประจำ แล้วจะหาเจอได้ที่นี่ทุกเครื่อง" />
            : <Empty icon="members" title="ยังไม่มีสมาชิก" detail="พิมพ์เบอร์ลูกค้าด้านบนเพื่อสมัครคนแรก" />}
        </div>
      </div>
    </Dialog>
  );
}

type RowProps = { member: Member; rules: PointRules; now: number; pinned: boolean; disabled: boolean; onPick: () => void; onPin: () => void };
function Row({ member: m, rules, now, pinned, disabled, onPick, onPin }: RowProps) {
  const name = memberName(m);
  const share = Math.min(1, Math.max(0, m.points / needOf(rules)));
  return (
    <li className="flex items-center rounded-[1.5rem] border border-stone-200 bg-white transition-colors hover:border-brand has-[[data-pick]:active]:border-brand has-[[data-pick]:active]:bg-brand-soft">
      <button data-pick type="button" disabled={disabled} aria-label={`ใช้ ${name} ${m.points} แต้ม${share === 1 ? ' แลกได้' : ''}`} onClick={onPick} className="flex min-h-19 min-w-0 flex-1 items-center gap-3 rounded-[1.5rem] py-2 pl-2.5 text-left max-[359px]:gap-1 max-[359px]:pl-1.5">
        {/* วงส้มรอบตัวอักษรคือความใกล้แลกแต้ม */}
        <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full max-[359px]:size-11" style={{ background: `conic-gradient(var(--color-brand) ${share * 360}deg, #e7e5e4 0)` }}>
          <span className="grid size-12.5 place-items-center rounded-full bg-white max-[359px]:size-9.5"><span className="rounded-full" style={{ backgroundColor: pastelOf(m.id) }}><Avatar name={m.name} picture={m.line?.picture} className="size-11.5 text-xl max-[359px]:size-8.5 max-[359px]:text-base" /></span></span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="max-w-full truncate text-lg leading-tight font-semibold">{name}</span>
            {dayOf(now) - dayOf(m.joinedAt) < NEW_DAYS * DAY_MS && <span className="rounded-full bg-mint px-2.5 text-sm leading-6 font-medium whitespace-nowrap text-green-900">สมัครใหม่</span>}
            {share === 1 && <span className="rounded-full bg-brand px-2.5 text-sm leading-6 font-medium whitespace-nowrap">แลกได้</span>}
          </span>
          <span className="mt-0.5 block truncate text-sm text-stone-600 tabular-nums">{formatPhone(m.phone)}{m.lastAt && <span className="max-sm:hidden"> · ซื้อล่าสุด {ago(m.lastAt, now)}</span>}</span>
        </span>
        <span className="shrink-0 text-right whitespace-nowrap max-sm:leading-tight"><span className="text-2xl font-bold tabular-nums max-sm:block max-sm:leading-7 max-[359px]:text-xl">{m.points}</span><span className="text-sm text-stone-600"> แต้ม</span></span>
      </button>
      <button type="button" aria-label={`ปักหมุด ${name}`} aria-pressed={pinned} onClick={onPin} className="group grid size-14 shrink-0 max-[359px]:size-12 place-items-center rounded-full">
        <span className="grid size-10 place-items-center rounded-full text-stone-600 transition-colors group-active:bg-stone-200 group-aria-pressed:bg-brand-tint group-aria-pressed:text-ink"><Icon name="pin" className={`size-5 ${pinned ? 'fill-current' : ''}`} /></span>
      </button>
    </li>
  );
}

type JoinProps = { phone: string; problem: Result['problem']; nameField: RefObject<HTMLInputElement | null>; onJoin: (name: string) => void };
function Join({ phone, problem, nameField, onJoin }: JoinProps) {
  const [name, setName] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); onJoin(name.trim()); }} className="space-y-4 rounded-[1.75rem] bg-brand-soft p-5">
      <div role="status" className="flex items-center gap-4">
        <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-brand"><Icon name={problem ? 'members' : 'plus'} /></span>
        <p><span className="block text-xl font-bold tabular-nums">{formatPhone(phone)}</span><span>{problem ? `${problem === 'login' ? 'ล็อกอินหมดอายุ' : 'ไม่มีเน็ต'} เช็กสมาชิกไม่ได้ แต่ยังสะสมแต้มได้ แต้มจะเข้าเมื่อส่งบิลแล้ว` : 'เบอร์นี้ยังไม่เป็นสมาชิก'}</span></p>
      </div>
      <label className="block"><span className="mb-1 block font-semibold">ชื่อเล่น <span className="font-normal text-stone-600">{problem ? 'ใส่เมื่อเป็นลูกค้าใหม่' : 'ไม่ใส่ก็ได้'}</span></span>
        <input ref={nameField} className="field min-h-14 text-lg" autoComplete="off" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="btn-main min-h-14 w-full text-lg">{problem ? 'สะสมแต้มให้เบอร์นี้' : 'สมัครและใช้ในบิลนี้'}</button>
      <p className="text-sm text-stone-600">{CONSENT}</p>
    </form>
  );
}

function Empty({ icon, title, detail, children }: { icon: IconName; title: string; detail: string; children?: ReactNode }) {
  return (
    <div role="status" className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="mb-2 grid size-20 place-items-center rounded-full bg-brand-soft text-brand-press"><Icon name={icon} className="size-10" /></span>
      <p className="text-xl font-bold">{title}</p>
      <p className="max-w-sm text-stone-600">{detail}</p>
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}

function Loading() {
  return (
    <div role="status" className="space-y-2 motion-safe:animate-pulse">
      <span className="sr-only">กำลังโหลดสมาชิก…</span>
      {[40, 28, 48, 34, 44].map((w) => (
        <div key={w} aria-hidden className="flex min-h-19 items-center gap-3 rounded-[1.5rem] border border-stone-200 pl-2.5"><span className="size-14 rounded-full bg-stone-200" /><span className="space-y-2" style={{ width: `${w}%` }}><span className="block h-4 rounded-full bg-stone-200" /><span className="block h-3 w-2/3 rounded-full bg-panel" /></span></div>
      ))}
    </div>
  );
}
