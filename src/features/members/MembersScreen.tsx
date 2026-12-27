import { useEffect, useState } from 'react';
import { AuthError, getBackend, RejectedError } from '../../backend';
import { formatPhone, type Member, memberName, parsePhone, type PointRules } from '../../domain/member';
import { bahtExact, formatBaht } from '../../domain/money';
import type { Order } from '../../domain/order';
import { useCatalog } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { LineMark } from '../../ui/LineMark';
import { Tile } from '../../ui/Tile';
import { EditDialog, Field } from '../menu/form-parts';
import { DebtCard } from './DebtCard';
import { LineClaims } from './LineClaims';
import { CONSENT } from './MemberDialog';
import { Avatar, PointsBar } from './parts';

const MAX_SHOWN = 200;
const shortDate = (at: string) => new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' });

async function attempt(work: () => Promise<unknown>): Promise<string | null> {
  try {
    await work();
    return null;
  } catch (e) {
    if (e instanceof AuthError) return 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่แล้วลองอีกครั้ง';
    if (e instanceof RejectedError) return e.code === 'PHONE_TAKEN' ? 'เบอร์นี้เป็นของสมาชิกคนอื่นแล้ว' : e.code === 'HAS_DEBT' ? 'สมาชิกคนนี้ยังมียอดค้าง รับชำระหนี้ให้ครบก่อนจึงลบได้' : 'ข้อมูลไม่ถูกต้อง ตรวจแล้วลองอีกครั้ง';
    return 'บันทึกไม่สำเร็จ ต้องต่ออินเทอร์เน็ตก่อน';
  }
}

type Found = { members: Member[]; total: number; debts: { people: number; amount: number } };
export function MembersScreen() {
  const [search, setSearch] = useState('');
  const [owing, setOwing] = useState(false);
  const [data, setData] = useState<Found | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState<Member | 'new' | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const connection = useConnection();
  const rules = useCatalog()?.settings.points;

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      getBackend().call<Found>('list_members', { search: search.trim(), owing }).then(
        (found) => { if (!stale) { setData(found); setProblem(null); } },
        (e) => { if (!stale) setProblem(e instanceof AuthError ? 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่เพื่อดูสมาชิก' : 'ต้องต่ออินเทอร์เน็ตเพื่อดูสมาชิก'); },
      );
    }, 200);
    return () => { stale = true; clearTimeout(timer); };
  }, [search, owing, version, connection]);

  const close = () => { setEditing(null); setVersion((v) => v + 1); };
  const members = problem ? [] : data?.members ?? [];
  // จอกว้างเปิดคนแรกไว้ให้เลย จอแคบเปิดเฉพาะคนที่แตะ และปิดเองเมื่อคนนั้นถูกลบ
  const chosen = members.find((m) => m.id === pickedId);
  const picked = chosen ?? members[0];
  return (
    <div className="flex h-full gap-3">
      <div className={`flex min-w-0 flex-1 flex-col gap-3 ${picked ? 'lg:max-w-md' : ''}`}>
        <div className="flex shrink-0 items-center gap-2">
          <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-[1.25rem] bg-panel px-5 focus-within:outline-2">
            <Icon name="search" />
            <input type="search" aria-label="ค้นหาสมาชิก" placeholder="ชื่อหรือเบอร์" className="min-h-12 min-w-0 flex-1 bg-transparent outline-none" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <button className="btn-main shrink-0 max-sm:px-0" onClick={() => setEditing('new')}><Icon name="plus" /><span className="max-sm:sr-only">เพิ่มสมาชิก</span></button>
        </div>
        {data && (data.debts.people > 0 || owing) && (
          <button className="chip w-full justify-between" aria-pressed={owing} onClick={() => setOwing(!owing)}><span>ติดหนี้ {data.debts.people} คน</span><span className="tabular-nums">{bahtExact(data.debts.amount)}</span></button>
        )}
        <LineClaims version={version} onDone={() => setVersion((v) => v + 1)} />
        <div className="card min-h-0 flex-1 overflow-y-auto p-2">
          {problem ? <p role="status" className="p-8 text-center text-lg">{problem}</p>
            : !data ? <p role="status" className="p-8 text-center">กำลังโหลดสมาชิก…</p>
            : !picked ? (
              <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <span className="grid size-24 place-items-center rounded-full bg-white text-brand-press"><Icon name={data.total > 0 ? 'search' : 'members'} className="size-12" /></span>
                <p className="text-xl font-bold">{data.total > 0 ? owing && !search ? 'ไม่มีใครติดหนี้แล้ว' : 'ไม่พบสมาชิกที่ค้นหา' : 'ยังไม่มีสมาชิก'}</p>
                {data.total === 0 && <><p className="max-w-sm text-stone-600">กดปุ่มสมาชิกในบิลตอนขายเพื่อสมัครให้ลูกค้า หรือเพิ่มเองตรงนี้</p><button className="btn-main min-h-14 px-8" onClick={() => setEditing('new')}>สมัครคนแรก</button></>}
              </div>
            )
            : (
              <>
                <p className="px-3 py-2 font-semibold">สมาชิก {data.total} คน</p>
                <ul>
                  {members.map((m) => (
                    <li key={m.id}>
                      <button aria-label={`ดู ${memberName(m)} ${m.points} แต้ม`} aria-current={m === picked} onClick={() => setPickedId(m.id)}
                        className="flex min-h-18 w-full items-center gap-3 rounded-[1.25rem] px-3 py-2 text-left -outline-offset-2 active:bg-stone-200 lg:aria-current:bg-brand-tint">
                        <Avatar name={m.name} picture={m.line?.picture} className="size-12 bg-white text-xl" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-lg leading-tight font-semibold">{memberName(m)}</span>
                          <span className="block text-sm text-stone-600 tabular-nums">{formatPhone(m.phone)}</span>
                          {m.debt > 0 && <span className="mt-0.5 inline-block rounded-lg bg-butter px-2 text-sm font-semibold">ค้าง ฿{formatBaht(m.debt)}</span>}
                        </span>
                        <span className="shrink-0 text-right leading-tight"><span className="block text-xl font-bold tabular-nums">{m.points}</span><span className="text-sm text-stone-600">แต้ม</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
                {members.length >= MAX_SHOWN && <p className="p-4 text-center text-stone-600">แสดง {MAX_SHOWN} คนล่าสุด ค้นหาเพื่อดูคนอื่น</p>}
              </>
            )}
        </div>
      </div>
      {picked && <Detail key={picked.id} member={picked} rules={rules} open={chosen !== undefined} onBack={() => setPickedId(null)} onEdit={() => setEditing(picked)} onChange={() => setVersion((v) => v + 1)} />}
      {editing && <MemberForm row={editing === 'new' ? null : editing} onClose={close} />}
    </div>
  );
}

type DetailProps = { member: Member; rules: PointRules | undefined; open: boolean; onBack: () => void; onEdit: () => void; onChange: () => void };
/** จอแคบเปิดทับรายชื่อเต็มจอ จอกว้างอยู่ข้างรายชื่อตลอด */
function Detail({ member: m, rules, open, onBack, onEdit, onChange }: DetailProps) {
  const [unlinking, setUnlinking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const unlink = async () => {
    const failed = await attempt(() => getBackend().call('unlink_line', { id: m.id }));
    setProblem(failed);
    if (!failed) { setUnlinking(false); onChange(); }
  };
  return (
    <section aria-label="ข้อมูลสมาชิก" className={`min-w-0 flex-1 space-y-3 overflow-y-auto bg-canvas max-lg:fixed max-lg:inset-0 max-lg:z-10 max-lg:p-3 ${open ? '' : 'max-lg:hidden'}`}>
      <button className="btn-soft lg:hidden" onClick={onBack}>กลับ</button>
      <div className="space-y-4 rounded-[1.75rem] border border-stone-200 p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <Avatar name={m.name} picture={m.line?.picture} className="size-14 bg-brand-tint text-2xl" />
          <div className="min-w-0 flex-1"><h2 className="truncate text-xl font-semibold">{memberName(m)}</h2><p className="text-stone-600 tabular-nums">{formatPhone(m.phone)}</p></div>
          <button className="btn-soft shrink-0" onClick={onEdit}><Icon name="edit" className="size-5" />แก้ไข</button>
        </div>
        {m.line && (
          <div className="flex items-center gap-3 rounded-2xl bg-panel p-2">
            <LineMark className="size-12 rounded-[1.1rem]" />
            <p className="min-w-0 flex-1 leading-snug"><span className="block text-sm text-stone-600">เชื่อมกับ LINE</span><b className="block truncate">{m.line.name}</b></p>
            <button className="btn-soft shrink-0" onClick={() => setUnlinking(true)}>เลิกผูก</button>
          </div>
        )}
        {rules?.on && <PointsBar points={m.points} rules={rules} />}
        <div className="grid grid-cols-3 gap-2">
          <Tile tone="orange" name="แต้มสะสม" value={String(m.points)} note="แต้ม" />
          <Tile tone="mint" name="ซื้อแล้ว" value={String(m.bills)} note="บิล" />
          <Tile tone="sky" name="ยอดซื้อ" value={formatBaht(m.spent)} note="บาท" />
        </div>
        <p className="text-sm text-stone-600">สมาชิกตั้งแต่ {shortDate(m.joinedAt)}{m.lastAt && ` · ซื้อล่าสุด ${shortDate(m.lastAt)}`}</p>
      </div>
      <DebtCard member={m} onChange={onChange} />
      <History id={m.id} />
      {unlinking && m.line && (
        <Dialog title="เลิกผูก LINE?" onClose={() => setUnlinking(false)}>
          <p className="mb-4">{m.line.name} จะไม่เห็นแต้มของ {memberName(m)} และออเดอร์ใหม่จะไม่ได้แต้ม แต้มเดิมยังอยู่ครบ</p>
          {problem && <p role="alert" className="mb-4 rounded-2xl bg-red-100 p-3 font-semibold text-red-900">{problem}</p>}
          <div className="flex gap-2">
            <button className="btn-soft min-h-14 flex-1" onClick={() => setUnlinking(false)}>ไม่เลิก</button>
            <button className="btn-danger min-h-14 flex-1" onClick={() => void unlink()}>เลิกผูก</button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

function MemberForm({ row, onClose }: { row: Member | null; onClose: () => void }) {
  const [id] = useState(() => row?.id ?? crypto.randomUUID());
  const [phone, setPhone] = useState(row ? formatPhone(row.phone) : '');
  const [name, setName] = useState(row?.name ?? '');
  const digits = parsePhone(phone);
  return (
    <EditDialog title={row ? 'แก้ไขสมาชิก' : 'เพิ่มสมาชิก'} valid={digits !== null} values={[phone, name]} onClose={onClose}
      onSave={() => attempt(() => getBackend().call('save_member', { id, phone: digits, name: name.trim() }))}
      archive={row ? { label: 'ลบสมาชิก', warning: `เบอร์ ชื่อ และแต้มของ "${memberName(row)}" จะถูกลบถาวร เอากลับมาไม่ได้ ยอดขายเดิมไม่เปลี่ยน`, run: () => attempt(() => getBackend().call('delete_member', { id })) } : undefined}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="เบอร์โทร" value={phone} onChange={setPhone} problem={digits === null && 'ใส่เบอร์ 10 หลัก เช่น 081-234-5678'} />
        <Field label="ชื่อเล่น" value={name} onChange={(v) => setName(v.slice(0, 60))} />
      </div>
      {!row && <p className="rounded-2xl bg-brand-soft p-3 text-sm">{CONSENT}</p>}
    </EditDialog>
  );
}

function History({ id }: { id: string }) {
  const [orders, setOrders] = useState<Order[] | 'failed' | null>(null);
  useEffect(() => {
    let stale = false;
    getBackend().call<Order[]>('member_orders', { id }).then((o) => { if (!stale) setOrders(o); }, () => { if (!stale) setOrders('failed'); });
    return () => { stale = true; };
  }, [id]);
  return (
    <section aria-label="ประวัติซื้อ" className="card p-4 sm:p-5">
      <h3 className="mb-1 text-lg font-semibold">ประวัติซื้อ</h3>
      {orders === null ? <p className="text-stone-600">กำลังโหลด…</p> : orders === 'failed' ? <p className="text-stone-600">โหลดประวัติไม่สำเร็จ</p>
        : orders.length === 0 ? <p className="text-stone-600">ยังไม่เคยซื้อ</p> : (
          <ul className="divide-y divide-stone-200">
            {orders.map((o) => (
              <li key={o.id} className="flex gap-3 py-2">
                <span className="min-w-0 flex-1"><span className="block">{o.lines.map((l) => `${l.name} x${l.qty}`).join(', ')}</span>
                  <span className="block text-sm text-stone-600">{shortDate(o.createdAt)}{o.payMethod === 'credit' && ' · ติดหนี้'}{o.status === 'cancelled' ? ' · ยกเลิกแล้ว ไม่นับแต้ม' : ` · ได้ ${o.member?.earned ?? 0} แต้ม${o.member?.used ? ` ใช้ ${o.member.used}` : ''}`}</span></span>
                <span className={`font-semibold tabular-nums ${o.status === 'cancelled' ? 'line-through' : ''}`}>{formatBaht(o.total)}</span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
