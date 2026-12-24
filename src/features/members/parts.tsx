import { type BillMember, formatPhone, memberName, type PointRules } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import { Icon } from '../../ui/Icon';

/** ใช้พยัญชนะตัวแรก เพราะชื่อไทยหลายชื่อขึ้นต้นด้วยสระ เช่น เมย์ */
export function Avatar({ name, className = 'size-12 text-xl' }: { name: string; className?: string }) {
  const letter = name.match(/[ก-ฮA-Za-z0-9]/)?.[0];
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-brand-tint font-bold uppercase ${className}`}>{letter ?? <Icon name="members" className="size-1/2" />}</span>;
}

/** แถบบอกว่าใกล้แลกได้แค่ไหน */
export function PointsBar({ points, rules, dark }: { points: number; rules: PointRules; dark?: boolean }) {
  const share = Math.min(1, Math.max(0, points / rules.redeemPoints));
  const ready = share === 1;
  return (
    <span className="block">
      <span aria-hidden className={`block h-2 overflow-hidden rounded-full ${dark ? 'bg-rail-control' : 'bg-brand-tint'}`}><span className="block h-full rounded-full bg-brand" style={{ width: `${share * 100}%` }} /></span>
      <span className={`mt-1.5 block text-sm ${ready ? 'font-semibold' : dark ? 'text-stone-300' : 'text-stone-600'}`}>{ready ? `แลกลด ${formatBaht(rules.redeemValue)} บาทได้แล้ว` : `อีก ${rules.redeemPoints - points} แต้ม แลกลด ${formatBaht(rules.redeemValue)} บาท`}</span>
    </span>
  );
}

type CardProps = { member: BillMember & { balance: number }; rules: PointRules | undefined; stats?: [string, string][] };
export function MemberCard({ member, rules, stats }: CardProps) {
  return (
    <div className="space-y-4 rounded-[1.75rem] bg-rail p-5 text-white">
      <div className="flex items-center gap-3">
        <Avatar name={member.name} className="size-14 bg-brand text-2xl text-ink" />
        <div className="min-w-0 flex-1"><p className="truncate text-xl font-bold">{memberName(member)}</p><p className="text-stone-300 tabular-nums">{formatPhone(member.phone)}</p></div>
        <p className="shrink-0 text-right leading-none"><span className="block text-4xl font-bold text-brand tabular-nums">{member.balance}</span><span className="text-sm text-stone-300">แต้ม</span></p>
      </div>
      {rules?.on && <PointsBar points={member.balance} rules={rules} dark />}
      {stats && <dl className="flex gap-6 border-t border-dashed border-white/25 pt-3">{stats.map(([label, value]) => <div key={label}><dt className="text-sm text-stone-300">{label}</dt><dd className="text-lg font-bold tabular-nums">{value}</dd></div>)}</dl>}
    </div>
  );
}
