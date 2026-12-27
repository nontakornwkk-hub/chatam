import { z } from 'zod';
import type { SalesReport } from '../src/domain/api';
import { day } from './orders';

const args = z.object({
  fromDay: day, toDay: day,
  /** ช่วงที่ใช้เทียบ until ตัดยอดหลังเวลานั้น เพื่อเทียบกับวันที่ยังไม่จบ */
  previous: z.object({ fromDay: day, toDay: day, until: z.iso.datetime().optional() }).optional(),
});

/** ยอดคืนเงินหักจากวันที่คืน ไม่ย้อนไปแก้วันที่ขาย */
export async function salesReport(db: D1Database, input: unknown): Promise<SalesReport> {
  const { fromDay, toDay, previous } = args.parse(input);
  const sign = `CASE p.kind WHEN 'sale' THEN 1 ELSE -1 END`;
  // บิลจ่ายผสมมีสองแถว รวมเป็นแถวเดียวก่อน บิลและของจึงไม่ถูกนับซ้ำ
  const bills = `(SELECT order_id, kind, SUM(amount) amount, MIN(at) at FROM payments WHERE business_day BETWEEN ? AND ? GROUP BY order_id, kind) p`;
  const query = (sql: string) => db.prepare(sql).bind(fromDay, toDay);
  const [totals, methods, repaid, products, options, hours, services, joined, memberNet, regulars, before] = await db.batch([
    query(`SELECT COALESCE(SUM(${sign} * p.amount), 0) net,
        COALESCE(SUM(p.kind = 'sale'), 0) bills,
        COALESCE(SUM(${sign} * o.discount), 0) discounts,
        COALESCE(SUM(p.amount * (p.kind = 'refund')), 0) refunds,
        COALESCE(SUM(p.kind = 'refund'), 0) refundBills
      FROM ${bills} JOIN orders o ON o.id = p.order_id`),
    query(`SELECT COALESCE(SUM(${sign} * p.amount * (p.method = 'cash')), 0) cash,
        COALESCE(SUM(${sign} * p.amount * (p.method = 'promptpay')), 0) promptpay,
        COALESCE(SUM(${sign} * p.amount * (p.method = 'credit')), 0) credit
      FROM payments p WHERE p.business_day BETWEEN ? AND ?`),
    query(`SELECT COALESCE(SUM(amount * (method = 'cash')), 0) cash, COALESCE(SUM(amount * (method = 'promptpay')), 0) promptpay
      FROM debt_payments WHERE business_day BETWEEN ? AND ?`),
    query(`SELECT i.name, SUM(${sign} * i.qty) qty, SUM(${sign} * i.amount) amount
      FROM ${bills} JOIN order_items i ON i.order_id = p.order_id
      GROUP BY i.name HAVING SUM(${sign} * i.qty) <> 0 ORDER BY qty DESC, i.name`),
    query(`SELECT x.group_name "group", x.name, SUM(${sign} * i.qty) qty, SUM(${sign} * i.qty * x.price_delta) amount
      FROM ${bills} JOIN order_items i ON i.order_id = p.order_id JOIN order_item_options x ON x.order_id = i.order_id AND x.item_position = i.position
      GROUP BY x.group_name, x.name HAVING SUM(${sign} * i.qty) > 0 ORDER BY amount DESC, qty DESC, x.name`),
    query(`SELECT CAST(strftime('%H', p.at, '+7 hours') AS INTEGER) hour, SUM(p.amount) amount
      FROM ${bills} WHERE p.kind = 'sale' GROUP BY hour ORDER BY hour`),
    query(`SELECT o.service, SUM(${sign} * p.amount) amount FROM ${bills} JOIN orders o ON o.id = p.order_id GROUP BY o.service ORDER BY o.service DESC`),
    query('SELECT COUNT(*) n FROM members WHERE joined_day BETWEEN ? AND ?'),
    query(`SELECT COALESCE(SUM(${sign} * p.amount), 0) n FROM ${bills} JOIN orders o ON o.id = p.order_id WHERE o.member_id IS NOT NULL`),
    query(`SELECT m.id, m.name, m.phone, SUM(${sign}) bills, SUM(${sign} * p.amount) amount
      FROM ${bills} JOIN orders o ON o.id = p.order_id JOIN members m ON m.id = o.member_id
      GROUP BY m.id HAVING SUM(${sign}) > 0 ORDER BY bills DESC, amount DESC, m.id LIMIT 5`),
    ...(previous ? [
      db.prepare(`SELECT COALESCE(SUM(${sign} * p.amount), 0) n FROM payments p WHERE p.business_day BETWEEN ?1 AND ?2 AND (?3 IS NULL OR p.at <= ?3)`)
        .bind(previous.fromDay, previous.toDay, previous.until ? new Date(previous.until).toISOString() : null),
    ] : []),
  ]);
  const one = (r: D1Result | undefined) => (r!.results[0] as { n: number }).n;
  return {
    ...(totals!.results[0] as Pick<SalesReport, 'net' | 'bills' | 'discounts' | 'refunds' | 'refundBills'>),
    ...(methods!.results[0] as Pick<SalesReport, 'cash' | 'promptpay' | 'credit'>),
    debtPaid: repaid!.results[0] as SalesReport['debtPaid'],
    products: products!.results as SalesReport['products'],
    options: options!.results as SalesReport['options'],
    hours: hours!.results as SalesReport['hours'],
    services: services!.results as SalesReport['services'],
    members: { joined: one(joined), net: one(memberNet), top: regulars!.results as SalesReport['members']['top'] },
    previousNet: previous ? one(before) : null,
  };
}
