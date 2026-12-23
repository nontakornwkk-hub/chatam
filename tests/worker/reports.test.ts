import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import type { OpResult, SalesReport } from '../../src/domain/api';
import { businessDay } from '../../src/domain/business-day';
import { cancelOp, createOp, order, post, rpc } from './helpers';

const apply = (op: unknown) => rpc<OpResult>('apply_op', { op });
const report = (day: string) => rpc<SalesReport>('sales_report', { fromDay: day, toDay: day });
const now = Date.now();
const today = businessDay(new Date(now), '04:00');
const yesterdayAt = new Date(now - 86400000).toISOString();
const yesterday = businessDay(new Date(yesterdayAt), '04:00');

beforeEach(async () => {
  await env.DB.batch(['order_item_options', 'order_items', 'payments', 'orders', 'applied_ops'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

it('takes a later refund out of the day it was refunded', async () => {
  const o = order();
  await apply(createOp(o, yesterdayAt));
  const before = await report(yesterday);
  expect(before).toMatchObject({ net: 5500, bills: 1, cash: 5500, refunds: 0 });
  await apply(cancelOp(o.id));
  expect(await report(yesterday)).toEqual(before);
  expect(await report(today)).toMatchObject({ net: -5500, bills: 0, cash: -5500, refunds: 5500 });
});
it('adds up methods, discounts, products and hours for the chosen days only', async () => {
  await apply(createOp(order(), yesterdayAt));
  await apply(createOp(order({ discount: 500, total: 5000 })));
  await apply(createOp(order({ payMethod: 'promptpay', received: null })));
  const r = await report(today);
  expect(r).toMatchObject({ net: 10500, bills: 2, cash: 5000, promptpay: 5500, discounts: 500, refunds: 0 });
  expect(r.cash + r.promptpay).toBe(r.net);
  expect(r.products).toEqual([{ name: 'ชาไทย', qty: 2, amount: 11000 }]);
  expect(r.hours.reduce((s, h) => s + h.amount, 0)).toBe(r.net);
  expect((await rpc<SalesReport>('sales_report', { fromDay: yesterday, toDay: today })).net).toBe(16000);
});
it('is all zeros on a day without sales', async () =>
  expect(await report('2020-01-01')).toEqual({ net: 0, bills: 0, cash: 0, promptpay: 0, discounts: 0, refunds: 0, products: [], hours: [] }));
it('refuses invalid dates', async () => expect((await post('sales_report', { fromDay: 'x', toDay: today })).status).toBe(400));
