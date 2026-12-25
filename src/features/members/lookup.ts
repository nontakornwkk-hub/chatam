import { getBackend } from '../../backend';
import type { BillMember, Member, MemberSort } from '../../domain/member';
import { db } from '../../local/db';

/** แต้มจากบิลในเครื่องที่ยังไม่ส่งต้องนับด้วย ไม่อย่างนั้นแต้มเดิมจะถูกใช้ซ้ำ */
async function unsentPoints(): Promise<Map<string, number>> {
  const sums = new Map<string, number>();
  for (const { op } of await db.outbox.toArray()) {
    if (op.kind !== 'create_order' || !op.order.member) continue;
    const { phone, earned, used } = op.order.member;
    sums.set(phone, (sums.get(phone) ?? 0) + earned - used);
  }
  return sums;
}

/** คืน null ถ้ายังไม่เป็นสมาชิก */
export async function lookUp(phone: string): Promise<BillMember | null> {
  const unsent = await unsentPoints();
  const { member } = await getBackend().call<{ member: Member | null }>('find_member', { phone });
  return member && { phone, name: member.name, balance: member.points + (unsent.get(phone) ?? 0) };
}

export async function searchMembers(args: { search: string; pinned: boolean; sort: MemberSort }): Promise<Member[]> {
  const unsent = await unsentPoints();
  const { members } = await getBackend().call<{ members: Member[] }>('list_members', args);
  return members.map((m) => ({ ...m, points: m.points + (unsent.get(m.phone) ?? 0) }));
}
