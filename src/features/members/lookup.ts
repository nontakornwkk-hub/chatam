import { getBackend } from '../../backend';
import type { BillMember, Member } from '../../domain/member';
import { db } from '../../local/db';

/** แต้มจากบิลในเครื่องที่ยังไม่ส่งต้องนับด้วย ไม่อย่างนั้นแต้มเดิมจะถูกใช้ซ้ำ */
async function unsentPoints(phone: string): Promise<number> {
  const rows = await db.outbox.toArray();
  return rows.reduce((sum, { op }) => (op.kind === 'create_order' && op.order.member?.phone === phone ? sum + op.order.member.earned - op.order.member.used : sum), 0);
}

/** คืน null ถ้ายังไม่เป็นสมาชิก */
export async function lookUp(phone: string): Promise<BillMember | null> {
  const unsent = await unsentPoints(phone);
  const { member } = await getBackend().call<{ member: Member | null }>('find_member', { phone });
  return member && { phone, name: member.name, balance: member.points + unsent };
}
