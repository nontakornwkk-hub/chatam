import { useState } from 'react';
import type { PointRules } from '../../domain/member';
import { formatBaht } from '../../domain/money';
import { Icon } from '../../ui/Icon';
import { LineMark } from '../../ui/LineMark';

/** รูปจาก LINE ถ้ามี ไม่มีหรือโหลดไม่ได้ใช้พยัญชนะตัวแรก เพราะชื่อไทยหลายชื่อขึ้นต้นด้วยสระ เช่น เมย์ */
export function Avatar({ name, picture, className = 'size-12 bg-brand-tint text-xl' }: { name: string; picture?: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  if (picture && picture !== broken) return <img alt="" src={picture} referrerPolicy="no-referrer" onError={() => setBroken(picture)} className={`shrink-0 rounded-full object-cover ${className}`} />;
  const letter = name.match(/[ก-ฮA-Za-z0-9]/)?.[0];
  return <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold uppercase ${className}`}>{letter ?? <Icon name="members" className="size-1/2" />}</span>;
}

/** รูปโปรไฟล์ที่มาจาก LINE มีป้ายเขียวมุมล่าง */
export const LineAvatar = ({ name, picture, className }: { name: string; picture: string; className?: string }) => (
  <span className="relative inline-block shrink-0 align-top">
    <Avatar name={name} picture={picture} className={className} />
    <LineMark className="absolute -right-0.5 -bottom-0.5 size-[38%] rounded-full ring-2 ring-white" />
  </span>
);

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
