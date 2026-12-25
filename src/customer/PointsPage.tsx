import type { LineCustomer } from '../domain/line';
import { earnText, needOf, type PointRules, rewardText } from '../domain/member';
import { LineAvatar } from '../features/members/parts';
import { LoginCard, PhoneForm } from './AccountPage';
import { Star } from './Home';
import { Bill } from './OldOrders';
import { Page, Pill, RoundButton } from './ui';
import { usePastBills } from './use-past-bills';

const MAX_STAMPS = 10;
type Props = { code: string; me: LineCustomer | null; rules: PointRules | null; reload: () => Promise<void>; onAccount: () => void; onBack: () => void };
export function PointsPage({ code, me, rules, reload, onAccount, onBack }: Props) {
  const member = me?.state === 'member';
  const bills = usePastBills(member);
  const pending = bills?.reduce((s, b) => s + (b.unpaid && b.status !== 'cancelled' ? b.earned : 0), 0) ?? 0;
  return (
    <Page title="แต้มสะสม" onBack={onBack} right={<RoundButton icon="user" label="บัญชีของฉัน" onClick={onAccount} />}>
      {!me ? <LoginCard code={code} rules={rules} /> : (
        <div className="space-y-5">
          <Card me={me} rules={rules} pending={pending} />
          {rules && <p className="px-3 text-center text-sm text-stone-600">{earnText(rules)} · แต้มเข้าเมื่อชำระแล้ว</p>}
          {!member && <PhoneForm me={me} rules={rules} reload={reload} />}
          {member && (
            <section aria-label="ประวัติการสั่ง" className="space-y-3">
              <h2 className="px-1 text-lg font-semibold">ประวัติการสั่ง</h2>
              {bills === null ? <p role="status" className="p-8 text-center text-stone-600">กำลังโหลด…</p> : bills.length === 0 ? <p className="rounded-[1.75rem] bg-panel p-8 text-center text-stone-600">บิลแรกของคุณจะขึ้นที่นี่</p>
                : <ul className="divide-y divide-stone-200 rounded-[1.75rem] bg-panel">{bills.map((b) => <Bill key={b.id} bill={b} />)}</ul>}
            </section>
          )}
        </div>
      )}
    </Page>
  );
}

function Card({ me, rules, pending }: { me: LineCustomer; rules: PointRules | null; pending: number }) {
  const need = rules ? needOf(rules) : 0;
  const points = me.points ?? 0;
  const sets = need > 0 ? Math.floor(points / need) : 0;
  // เกินหนึ่งชุดแล้วแสดงดวงของชุดถัดไป
  const lit = sets > 0 && points % need === 0 ? need : points % (need || 1);
  return (
    <section aria-label="บัตรสมาชิก" className="relative isolate overflow-hidden rounded-[2rem] bg-linear-160 from-brand to-[#f9b983] p-5 shadow-lg shadow-brand/30">
      <span aria-hidden className="absolute -top-16 -left-12 -z-10 size-44 rounded-full bg-white/15" /><span aria-hidden className="absolute -top-14 -right-14 -z-10 size-56 rounded-full bg-white/20" />
      <div className="flex items-center gap-3">
        <LineAvatar name={me.name} picture={me.picture} className="size-11 bg-ink text-lg text-brand" />
        <p className="min-w-0 flex-1 leading-snug"><b className="block truncate text-lg">คุณ{me.name}</b><span className="block text-sm">บัตรสมาชิก</span></p>
        <Pill className="bg-ink text-white">{me.state === 'member' ? 'สมาชิก' : me.state === 'waiting' ? 'รอยืนยัน' : 'ยังไม่ใส่เบอร์'}</Pill>
      </div>
      <p className="mt-3 flex items-end gap-2.5"><b className="text-7xl leading-none tabular-nums">{points}</b><span className="pb-1 leading-snug"><b className="block text-lg">แต้มสะสม</b>{rules && <span className="font-medium">{sets > 0 ? `แลก${rewardText(rules)}ได้แล้ว` : `อีก ${need - points} แต้ม แลก${rewardText(rules)}`}</span>}</span></p>
      {rules && (need <= MAX_STAMPS ? (
        <ol aria-hidden className="mt-4 flex justify-between gap-1">
          {Array.from({ length: need }, (_, i) => i < lit
            ? <li key={i} className="grid aspect-square w-full max-w-7 place-items-center rounded-full bg-ink text-brand"><Star className="size-3/5" /></li>
            : <li key={i} className="grid aspect-square w-full max-w-7 place-items-center rounded-full border-2 border-ink text-[0.65rem] leading-none font-bold">{i < lit + pending ? '+1' : ''}</li>)}
        </ol>
      ) : <div className="mt-4"><span aria-hidden className="block h-3 overflow-hidden rounded-full bg-white/70"><span className="block h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (points / need) * 100)}%` }} /></span>{pending > 0 && <p className="mt-1.5 text-sm font-medium">+{pending} แต้มเมื่อชำระแล้ว</p>}</div>)}
    </section>
  );
}
