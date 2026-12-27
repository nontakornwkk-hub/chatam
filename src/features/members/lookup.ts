import { getBackend } from '../../backend';
import type { BillMember, Member, MemberSort } from '../../domain/member';
import { paidParts } from '../../domain/order';
import { db } from '../../local/db';

/** แต้มและหนี้จากบิลในเครื่องที่ยังไม่ส่งต้องนับด้วย ไม่อย่างนั้นแต้มเดิมจะถูกใช้ซ้ำ */
async function unsentTotals(): Promise<Map<string, { points: number; debt: number }>> {
  const sums = new Map<string, { points: number; debt: number }>();
  for (const { op } of await db.outbox.toArray()) {
    if (op.kind !== 'create_order' || !op.order.member) continue;
    const { phone, earned, used } = op.order.member;
    const seen = sums.get(phone);
    sums.set(phone, { points: (seen?.points ?? 0) + earned - used, debt: (seen?.debt ?? 0) + paidParts(op.order).credit });
  }
  return sums;
}

/** คืน null ถ้ายังไม่เป็นสมาชิก */
export async function lookUp(phone: string): Promise<BillMember | null> {
  const unsent = await unsentTotals();
  const { member } = await getBackend().call<{ member: Member | null }>('find_member', { phone });
  const extra = unsent.get(phone);
  return member && { phone, name: member.name, balance: member.points + (extra?.points ?? 0), debt: member.debt + (extra?.debt ?? 0) };
}

export async function searchMembers(args: { search: string; pinned: boolean; sort: MemberSort }): Promise<Member[]> {
  const unsent = await unsentTotals();
  const { members } = await getBackend().call<{ members: Member[] }>('list_members', args);
  return members.map((m) => ({ ...m, points: m.points + (unsent.get(m.phone)?.points ?? 0) }));
}
