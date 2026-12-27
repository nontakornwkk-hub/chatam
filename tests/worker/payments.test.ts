import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import type { OpResult, SalesReport } from '../../src/domain/api';
import { businessDay } from '../../src/domain/business-day';
import type { DebtPayment, Member } from '../../src/domain/member';
import type { Order } from '../../src/domain/order';
import { cancelOp, count, createOp, order, post, rpc } from './helpers';

const apply = (op: unknown) => rpc<OpResult>('apply_op', { op });
const today = businessDay(new Date(), '04:00');
const report = (day = today) => rpc<SalesReport>('sales_report', { fromDay: day, toDay: day });
const mixed = (over: Partial<Order> = {}) => order({ payMethod: 'mixed', received: 2000, ...over });
const credit = (over: Partial<Order> = {}) => order({ payMethod: 'credit', received: null, member: { phone: '0812345678', name: 'เมย์', used: 0, earned: 5 }, ...over });
const may = async () => (await rpc<{ member: Member }>('find_member', { phone: '0812345678' })).member;
const pay = async (cash: number, promptpay = 0, id = crypto.randomUUID()) => post('pay_debt', { id, memberId: (await may()).id, cash, promptpay });

beforeEach(async () => {
  await env.DB.batch(['debt_payments', 'order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'members'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

it('splits one bill between cash and PromptPay without counting it twice', async () => {
  const o = mixed({ discount: 500, total: 5000 });
  const op = createOp(o);
  await Promise.all([apply(op), apply(op)]);
  expect(await rpc<Order>('get_order', { id: o.id })).toMatchObject({ payMethod: 'mixed', received: 2000, total: 5000 });
  const r = await report();
  expect(r).toMatchObject({ net: 5000, bills: 1, cash: 2000, promptpay: 3000, credit: 0, discounts: 500 });
  expect(r.products).toEqual([{ name: 'ชาไทย', qty: 1, amount: 5500 }]);
  expect(r.options[0]).toMatchObject({ qty: 1, amount: 1000 });
  await Promise.all([apply(cancelOp(o.id)), apply(cancelOp(o.id))]);
  expect(await report()).toMatchObject({ net: 0, cash: 0, promptpay: 0, refunds: 5000, refundBills: 1, discounts: 0 });
});
it('refuses payments that do not add up', async () => {
  const refused = [mixed({ received: 0 }), mixed({ received: 5500 }), mixed({ received: null }), mixed({ unpaid: true }), credit({ member: null }), credit({ unpaid: true })];
  for (const o of refused) expect((await post('apply_op', { op: createOp(o) })).status).toBe(409);
  expect(await count('SELECT COUNT(*) n FROM orders')).toBe(0);
});
it('settles several bills with part cash, filling the oldest first', async () => {
  const at = (s: number) => new Date(Date.now() - s * 1000).toISOString();
  const bills = [3, 2, 1].map((n) => ({ o: order({ queueNo: `A00${n}`, unpaid: true, received: null }), at: at(n * 60) }));
  for (const b of bills) await apply(createOp(b.o, b.at));
  const args = { ids: bills.map((b) => b.o.id), payMethod: 'mixed', total: 16500 };
  expect((await post('settle_bills', { ...args, cash: 16500 })).status).toBe(409);
  const both = await Promise.all([1, 2].map(() => post('settle_bills', { ...args, cash: 7000 })));
  expect(both.some((r) => r.status === 200)).toBe(true);
  const saved = await Promise.all(bills.map((b) => rpc<Order>('get_order', { id: b.o.id })));
  expect(saved.map((o) => [o.payMethod, o.received, !!o.unpaid])).toEqual([['cash', 5500, false], ['mixed', 1500, false], ['promptpay', null, false]]);
  expect(await report()).toMatchObject({ net: 16500, bills: 3, cash: 7000, promptpay: 9500 });
});
it('counts a sale on credit the day it is sold, and repayments apart from sales', async () => {
  await apply(createOp(credit()));
  expect(await may()).toMatchObject({ debt: 5500, points: 5, spent: 5500 });
  expect(await report()).toMatchObject({ net: 5500, bills: 1, cash: 0, promptpay: 0, credit: 5500, debtPaid: { cash: 0, promptpay: 0 } });

  const id = crypto.randomUUID();
  await Promise.all([pay(1000, 500, id), pay(1000, 500, id)]);
  expect((await may()).debt).toBe(4000);
  expect((await pay(4001)).status).toBe(409);
  expect((await pay(0)).status).toBe(409);
  expect(await report()).toMatchObject({ net: 5500, credit: 5500, debtPaid: { cash: 1000, promptpay: 500 } });
  expect(await rpc<DebtPayment[]>('debt_payments', { memberId: (await may()).id })).toMatchObject([{ id, cash: 1000, promptpay: 500, today: true }]);
});
it('takes back a repayment only on the day it was made', async () => {
  await apply(createOp(credit()));
  const [old, fresh] = ['old', 'fresh'];
  await pay(1000, 0, old);
  await pay(2000, 0, fresh);
  await env.DB.prepare(`UPDATE debt_payments SET business_day = '2020-01-01' WHERE id = ?`).bind(old).run();
  await rpc('cancel_debt_payment', { id: old });
  await rpc('cancel_debt_payment', { id: fresh });
  expect((await may()).debt).toBe(4500);
});
it('takes a cancelled bill off the debt, even below zero', async () => {
  const [a, b] = [credit(), credit({ queueNo: 'A002' })];
  await apply(createOp(a));
  await pay(5500);
  await apply(cancelOp(a.id));
  expect((await may()).debt).toBe(-5500);
  expect(await report()).toMatchObject({ net: 0, credit: 0, debtPaid: { cash: 5500 } });
  await apply(createOp(b));
  expect((await may()).debt).toBe(0);
});
it('lists who owes, and keeps them until they have paid', async () => {
  await rpc('save_member', { id: 'x', phone: '0899999999', name: 'บอย' });
  await apply(createOp(credit()));
  const list = await rpc<{ members: Member[]; debts: object }>('list_members', { owing: true });
  expect(list.members.map((m) => m.name)).toEqual(['เมย์']);
  expect(list.debts).toEqual({ people: 1, amount: 5500 });
  const { id } = await may();
  expect(await (await post('delete_member', { id })).json()).toEqual({ code: 'HAS_DEBT' });
  await pay(5500);
  await rpc('delete_member', { id });
  expect((await report()).debtPaid.cash).toBe(5500);
});
