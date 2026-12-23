import { z } from 'zod';
import type { SalesReport } from '../src/domain/api';
import { day } from './orders';

/** ยอดคืนเงินหักจากวันที่คืน ไม่ย้อนไปแก้วันที่ขาย */
export async function salesReport(db: D1Database, args: unknown): Promise<SalesReport> {
  const { fromDay, toDay } = z.object({ fromDay: day, toDay: day }).parse(args);
  const sign = `CASE p.kind WHEN 'sale' THEN 1 ELSE -1 END`;
  const range = 'p.business_day BETWEEN ? AND ?';
  const [totals, products, hours] = await db.batch([
    db.prepare(`SELECT COALESCE(SUM(${sign} * p.amount), 0) net,
        COALESCE(SUM(p.kind = 'sale'), 0) bills,
        COALESCE(SUM(${sign} * p.amount * (p.method = 'cash')), 0) cash,
        COALESCE(SUM(${sign} * p.amount * (p.method = 'promptpay')), 0) promptpay,
        COALESCE(SUM(${sign} * o.discount), 0) discounts,
        COALESCE(SUM(p.amount * (p.kind = 'refund')), 0) refunds
      FROM payments p JOIN orders o ON o.id = p.order_id WHERE ${range}`).bind(fromDay, toDay),
    db.prepare(`SELECT i.name, SUM(${sign} * i.qty) qty, SUM(${sign} * i.amount) amount
      FROM payments p JOIN order_items i ON i.order_id = p.order_id WHERE ${range}
      GROUP BY i.name HAVING SUM(${sign} * i.qty) <> 0 ORDER BY qty DESC, i.name`).bind(fromDay, toDay),
    db.prepare(`SELECT CAST(strftime('%H', p.at, '+7 hours') AS INTEGER) hour, SUM(${sign} * p.amount) amount
      FROM payments p WHERE ${range} GROUP BY hour ORDER BY hour`).bind(fromDay, toDay),
  ]);
  return {
    ...(totals!.results[0] as Omit<SalesReport, 'products' | 'hours'>),
    products: products!.results as SalesReport['products'],
    hours: hours!.results as SalesReport['hours'],
  };
}
