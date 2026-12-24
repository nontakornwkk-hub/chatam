import { useEffect, useState } from 'react';
import { AuthError, getBackend, RejectedError } from '../../backend';
import { formatPhone, type Member, memberName, parsePhone, type PointRules } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import type { Order } from '../../domain/order';
import { useCatalog } from '../../local/catalog';
import { useConnection } from '../../local/connection';
import { Icon } from '../../ui/Icon';
import { EditDialog, Field } from '../menu/form-parts';
import { CONSENT } from './MemberDialog';
import { Avatar, MemberCard, PointsBar } from './parts';

const MAX_SHOWN = 200;
const shortDate = (at: string) => new Date(at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'Asia/Bangkok' });

async function attempt(work: () => Promise<unknown>): Promise<string | null> {
  try {
    await work();
    return null;
  } catch (e) {
    if (e instanceof AuthError) return 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่แล้วลองอีกครั้ง';
    if (e instanceof RejectedError) return e.code === 'PHONE_TAKEN' ? 'เบอร์นี้เป็นของสมาชิกคนอื่นแล้ว' : 'ข้อมูลไม่ถูกต้อง ตรวจแล้วลองอีกครั้ง';
    return 'บันทึกไม่สำเร็จ ต้องต่ออินเทอร์เน็ตก่อน';
  }
}

export function MembersScreen() {
  const [search, setSearch] = useState('');
  const [data, setData] = useState<{ members: Member[]; total: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState<Member | 'new' | null>(null);
  const [version, setVersion] = useState(0);
  const connection = useConnection();
  const rules = useCatalog()?.settings.points;

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      getBackend().call<{ members: Member[]; total: number }>('list_members', { search: search.trim() }).then(
        (found) => { if (!stale) { setData(found); setProblem(null); } },
        (e) => { if (!stale) setProblem(e instanceof AuthError ? 'ล็อกอินหมดอายุ เข้าสู่ระบบใหม่เพื่อดูสมาชิก' : 'ต้องต่ออินเทอร์เน็ตเพื่อดูสมาชิก'); },
      );
    }, 200);
    return () => { stale = true; clearTimeout(timer); };
  }, [search, version, connection]);

  const close = () => { setEditing(null); setVersion((v) => v + 1); };
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex shrink-0 items-center gap-2">
        <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-full bg-white px-5 focus-within:outline-2 sm:max-w-96">
          <Icon name="search" />
          <input type="search" aria-label="ค้นหาสมาชิก" placeholder="ชื่อหรือเบอร์" className="min-h-12 min-w-0 flex-1 bg-transparent outline-none" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {data && <span className="shrink-0 text-stone-600 max-sm:sr-only">ทั้งหมด {data.total} คน</span>}
        <button className="btn-main ml-auto shrink-0 max-sm:px-0" onClick={() => setEditing('new')}><Icon name="plus" /><span className="max-sm:sr-only">เพิ่มสมาชิก</span></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {problem ? <p role="status" className="card p-8 text-center text-lg">{problem}</p>
          : !data ? <p role="status" className="p-8 text-center">กำลังโหลดสมาชิก…</p>
          : data.members.length === 0 ? (
            <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
              <span className="grid size-24 place-items-center rounded-full bg-brand-soft text-brand-press"><Icon name={data.total > 0 ? 'search' : 'members'} className="size-12" /></span>
              <p className="text-xl font-bold">{data.total > 0 ? 'ไม่พบสมาชิกที่ค้นหา' : 'ยังไม่มีสมาชิก'}</p>
              {data.total === 0 && <><p className="max-w-sm text-stone-600">กดปุ่มสมาชิกในบิลตอนขายเพื่อสมัครให้ลูกค้า หรือเพิ่มเองตรงนี้</p><button className="btn-main min-h-14 px-8" onClick={() => setEditing('new')}>สมัครคนแรก</button></>}
            </div>
          )
          : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.members.map((m) => (
                <li key={m.id}>
                  <button aria-label={`ดู ${memberName(m)} ${m.points} แต้ม`} onClick={() => setEditing(m)} className="card block w-full space-y-3 p-5 text-left active:bg-brand-soft">
                    <span className="flex items-center gap-3">
                      <Avatar name={m.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-lg leading-tight font-bold">{memberName(m)}</span>
                        <span className="block text-stone-600 tabular-nums">{formatPhone(m.phone)}</span>
                      </span>
                      <span className="shrink-0 text-right leading-none"><span className="block text-3xl font-bold tabular-nums">{m.points}</span><span className="text-sm text-stone-600">แต้ม</span></span>
                    </span>
                    {rules?.on && <PointsBar points={m.points} rules={rules} />}
                    <span className="block border-t border-dashed border-stone-300 pt-3 text-sm text-stone-600">{m.lastAt ? `${m.bills} บิล · ล่าสุด ${shortDate(m.lastAt)}` : 'ยังไม่เคยซื้อ'}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        {data && !problem && data.members.length >= MAX_SHOWN && <p className="p-4 text-center text-stone-600">แสดง {MAX_SHOWN} คนล่าสุด ค้นหาเพื่อดูคนอื่น</p>}
      </div>
      {editing && <MemberForm row={editing === 'new' ? null : editing} rules={rules} onClose={close} />}
    </div>
  );
}

function MemberForm({ row, rules, onClose }: { row: Member | null; rules: PointRules | undefined; onClose: () => void }) {
  const [id] = useState(() => row?.id ?? crypto.randomUUID());
  const [phone, setPhone] = useState(row ? formatPhone(row.phone) : '');
  const [name, setName] = useState(row?.name ?? '');
  const digits = parsePhone(phone);
  return (
    <EditDialog title={row ? 'บัตรสมาชิก' : 'เพิ่มสมาชิก'} valid={digits !== null} values={[phone, name]} onClose={onClose}
      onSave={() => attempt(() => getBackend().call('save_member', { id, phone: digits, name: name.trim() }))}
      archive={row ? { label: 'ลบสมาชิก', warning: `เบอร์ ชื่อ และแต้มของ "${memberName(row)}" จะถูกลบถาวร เอากลับมาไม่ได้ ยอดขายเดิมไม่เปลี่ยน`, run: () => attempt(() => getBackend().call('delete_member', { id })) } : undefined}>
      {row && (
        <MemberCard member={{ phone: row.phone, name: row.name, balance: row.points }} rules={rules}
          stats={[['ซื้อแล้ว', `${row.bills} บิล`], ['ยอดรวม', `${formatBaht(row.spent)} บาท`], ['สมาชิกตั้งแต่', shortDate(row.joinedAt)]]} />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
      <Field label="เบอร์โทร" value={phone} onChange={setPhone} problem={digits === null && 'ใส่เบอร์ 10 หลัก เช่น 081-234-5678'} />
      <Field label="ชื่อเล่น" value={name} onChange={(v) => setName(v.slice(0, 60))} />
      </div>
      {row ? <History id={row.id} /> : <p className="rounded-2xl bg-brand-soft p-3 text-sm">{CONSENT}</p>}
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
    <section aria-label="ประวัติซื้อ">
      <h3 className="mb-1 text-lg font-bold">ประวัติซื้อ</h3>
      {orders === null ? <p className="text-stone-600">กำลังโหลด…</p> : orders === 'failed' ? <p className="text-stone-600">โหลดประวัติไม่สำเร็จ</p>
        : orders.length === 0 ? <p className="text-stone-600">ยังไม่เคยซื้อ</p> : (
          <ul className="divide-y divide-dashed divide-stone-300">
            {orders.map((o) => (
              <li key={o.id} className="flex gap-3 py-2">
                <span className="min-w-0 flex-1"><span className="block">{o.lines.map((l) => `${l.name} x${l.qty}`).join(', ')}</span>
                  <span className="block text-sm text-stone-600">{shortDate(o.createdAt)}{o.status === 'cancelled' ? ' · ยกเลิกแล้ว ไม่นับแต้ม' : ` · ได้ ${o.member?.earned ?? 0} แต้ม${o.member?.used ? ` ใช้ ${o.member.used}` : ''}`}</span></span>
                <span className={`font-semibold tabular-nums ${o.status === 'cancelled' ? 'line-through' : ''}`}>{formatBaht(o.total)}</span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
