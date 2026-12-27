import { z } from 'zod';
import { businessDay } from '../src/domain/business-day';
import { type Member, MEMBER_SORTS, type MemberSort, parsePhone } from '../src/domain/member';
import { DEBT } from './debts';
import { Refused } from './env';
import { selectOrders } from './orders';

const id = z.string().min(1).max(64);
const phone = z.string().refine((v) => parsePhone(v) === v);
const name = z.string().trim().max(60);
type Row = { id: string; phone: string; name: string; joined_at: string; points: number; bills: number; spent: number; last_at: string | null; pinned: number; line_name: string | null; line_picture: string; debt: number };

const RECENT = 'COALESCE(MAX(o.created_at), m.joined_at) DESC, m.id';
/** SQLite เรียงสระหน้าไว้หลังพยัญชนะ จึงสลับสองตัวแรกก่อนเทียบ เช่น เมย์ อยู่ที่ ม */
const THAI_NAME = `CASE WHEN m.name GLOB '[เ-ไ]*' THEN substr(m.name, 2, 1) || substr(m.name, 1, 1) || substr(m.name, 3) ELSE lower(m.name) END`;
const ORDER: Record<MemberSort, string> = { recent: RECENT, points: `points DESC, ${RECENT}`, name: `m.name = '', ${THAI_NAME}, ${RECENT}` };

/** แต้มของบิล o ในแบบที่ร้านใช้อยู่ แต้มที่ใช้หักทันที แต้มใหม่เข้าเมื่อจ่ายแล้ว */
export const POINTS = `COALESCE(SUM(CASE WHEN o.points_kind = (SELECT points_mode FROM settings) THEN CASE o.unpaid WHEN 1 THEN 0 ELSE o.points_earned END - o.points_used END), 0)`;

/** บิลที่ยกเลิกไม่นับ แต้มที่ได้และที่ใช้จึงกลับคืนเอง */
async function select(db: D1Database, where: string, sort: MemberSort, ...binds: unknown[]): Promise<Member[]> {
  const { results } = await db
    .prepare(`SELECT m.*, ${POINTS} points, ${DEBT} debt, COUNT(o.id) bills, COALESCE(SUM(o.total), 0) spent, MAX(o.created_at) last_at, l.name line_name, l.picture line_picture
      FROM members m LEFT JOIN line_customers l ON l.member_id = m.id LEFT JOIN orders o ON o.member_id = m.id AND o.status <> 'cancelled'
      WHERE ${where} GROUP BY m.id ORDER BY ${ORDER[sort]} LIMIT 200`)
    .bind(...binds).all<Row>();
  return results.map((r) => ({ id: r.id, phone: r.phone, name: r.name, points: r.points, debt: r.debt, bills: r.bills, spent: r.spent, joinedAt: r.joined_at, lastAt: r.last_at, pinned: r.pinned === 1, line: r.line_name === null ? null : { name: r.line_name, picture: r.line_picture } }));
}

export async function findMember(db: D1Database, args: unknown): Promise<{ member: Member | null }> {
  const [member] = await select(db, 'm.phone = ?', 'recent', z.object({ phone }).parse(args).phone);
  return { member: member ?? null };
}
export async function listMembers(db: D1Database, args: unknown) {
  const { search, pinned, sort, owing } = z.object({ search: z.string().trim().max(60).default(''), pinned: z.boolean().default(false), sort: z.enum(MEMBER_SORTS).default('recent'), owing: z.boolean().default(false) }).parse(args);
  const digits = search.replace(/\D/g, '');
  const [members, total, debts] = [
    await select(db, `(?1 = '' OR instr(lower(m.name), lower(?1)) > 0 OR (?2 <> '' AND instr(m.phone, ?2) > 0)) AND (?3 = 0 OR m.pinned = 1) AND (?4 = 0 OR ${DEBT} > 0)`, sort, search, digits, pinned ? 1 : 0, owing ? 1 : 0),
    await db.prepare('SELECT COUNT(*) n FROM members').first<number>('n'),
    await db.prepare(`SELECT COUNT(*) people, COALESCE(SUM(debt), 0) amount FROM (SELECT ${DEBT} debt FROM members m) WHERE debt > 0`).first<{ people: number; amount: number }>(),
  ];
  return { members, total: total ?? 0, debts: debts! };
}
export const memberOrders = (db: D1Database, args: unknown) =>
  selectOrders(db, 'WHERE o.member_id = ? ORDER BY o.created_at DESC, o.id LIMIT 50', z.object({ id }).parse(args).id);

export async function saveMember(db: D1Database, args: unknown) {
  const m = z.object({ id, phone, name }).parse(args);
  const cutoff = (await db.prepare('SELECT day_cutoff FROM settings WHERE id = 1').first<string>('day_cutoff'))!;
  const now = new Date();
  try {
    await db.prepare(`INSERT INTO members (id, phone, name, joined_at, joined_day) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET phone = excluded.phone, name = excluded.name`)
      .bind(m.id, m.phone, m.name, now.toISOString(), businessDay(now, cutoff)).run();
  } catch (e) {
    if (/UNIQUE constraint failed: members\.phone/.test(String(e))) throw new Refused('PHONE_TAKEN');
    throw e;
  }
  return { ok: true };
}
export async function pinMember(db: D1Database, args: unknown) {
  const m = z.object({ id, pinned: z.boolean() }).parse(args);
  await db.prepare('UPDATE members SET pinned = ? WHERE id = ?').bind(m.pinned ? 1 : 0, m.id).run();
  return { ok: true };
}
/** ลบข้อมูลส่วนตัวทั้งหมด บิลและยอดขายยังอยู่แต่ไม่รู้ว่าเป็นของใคร */
export async function deleteMember(db: D1Database, args: unknown) {
  const m = z.object({ id }).parse(args);
  if (((await db.prepare(`SELECT ${DEBT} debt FROM members m WHERE m.id = ?`).bind(m.id).first<number>('debt')) ?? 0) > 0) throw new Refused('HAS_DEBT');
  const theirs = 'IN (SELECT user_id FROM line_customers WHERE member_id = ?)';
  await db.batch([
    db.prepare(`DELETE FROM line_sessions WHERE user_id ${theirs}`).bind(m.id),
    db.prepare(`DELETE FROM line_links WHERE user_id ${theirs}`).bind(m.id),
    db.prepare(`UPDATE table_orders SET line_user = NULL WHERE line_user ${theirs}`).bind(m.id),
    db.prepare('DELETE FROM line_customers WHERE member_id = ?').bind(m.id),
    db.prepare(`UPDATE orders SET member_id = NULL, pickup_name = '', pickup_phone = '' WHERE member_id = ?`).bind(m.id),
    db.prepare('UPDATE debt_payments SET member_id = NULL WHERE member_id = ?').bind(m.id),
    db.prepare('DELETE FROM members WHERE id = ?').bind(m.id),
  ]);
  return { ok: true };
}
