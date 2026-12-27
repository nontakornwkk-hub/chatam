import { z } from 'zod';
import { businessDay } from '../src/domain/business-day';
import type { DebtPayment } from '../src/domain/member';
import { Refused } from './env';

const id = z.string().min(1).max(64);
const money = z.number().int().min(0).max(100_000_000);

/** ยอดค้างของสมาชิก m คิดจากบิลและเงินที่จ่ายเสมอ ติดลบคือจ่ายเกินเพราะบิลถูกยกเลิกทีหลัง */
export const DEBT = `((SELECT COALESCE(SUM(CASE p.kind WHEN 'sale' THEN p.amount ELSE -p.amount END), 0)
    FROM orders c JOIN payments p ON p.order_id = c.id AND p.method = 'credit' WHERE c.member_id = m.id)
  - (SELECT COALESCE(SUM(amount), 0) FROM debt_payments WHERE member_id = m.id))`;

const today = async (db: D1Database, now: Date) => businessDay(now, (await db.prepare('SELECT day_cutoff FROM settings WHERE id = 1').first<string>('day_cutoff'))!);

/** กดซ้ำด้วยรหัสเดิมไม่นับซ้ำ และรับเกินยอดค้างไม่ได้ */
export async function payDebt(db: D1Database, args: unknown) {
  const a = z.object({ id, memberId: id, cash: money, promptpay: money }).parse(args);
  const parts = (['cash', 'promptpay'] as const).flatMap((method) => (a[method] > 0 ? [{ method, amount: a[method] }] : []));
  if (parts.length === 0) throw new Refused('BAD_PAYMENT');
  const now = new Date();
  const saved = await db.prepare(`INSERT INTO debt_payments (id, method, member_id, amount, at, business_day)
      SELECT ?1, j.value ->> 'method', m.id, j.value ->> 'amount', ?3, ?4 FROM members m, json_each(?5) j WHERE m.id = ?2 AND ${DEBT} >= ?6 ON CONFLICT DO NOTHING`)
    .bind(a.id, a.memberId, now.toISOString(), await today(db, now), JSON.stringify(parts), a.cash + a.promptpay).run();
  if (saved.meta.changes === 0 && !(await db.prepare('SELECT 1 n FROM debt_payments WHERE id = ?').bind(a.id).first())) throw new Refused('DEBT_CHANGED');
  return { ok: true };
}

export async function listDebtPayments(db: D1Database, args: unknown): Promise<DebtPayment[]> {
  const { results } = await db.prepare(`SELECT id, at, SUM(amount * (method = 'cash')) cash, SUM(amount * (method = 'promptpay')) promptpay, business_day = ?2 today
      FROM debt_payments WHERE member_id = ?1 GROUP BY id ORDER BY at DESC, id LIMIT 50`)
    .bind(z.object({ memberId: id }).parse(args).memberId, await today(db, new Date())).all<Omit<DebtPayment, 'today'> & { today: number }>();
  return results.map((r) => ({ ...r, today: r.today === 1 }));
}

/** แก้รายการที่กดผิดได้ในวันเดียวกันเท่านั้น ยอดของวันก่อนจึงไม่เปลี่ยน */
export async function cancelDebtPayment(db: D1Database, args: unknown) {
  await db.prepare('DELETE FROM debt_payments WHERE id = ? AND business_day = ?').bind(z.object({ id }).parse(args).id, await today(db, new Date())).run();
  return { ok: true };
}
