import { env } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
import type { Bootstrap, OpResult, SalesReport } from '../../src/domain/api';
import { businessDay } from '../../src/domain/business-day';
import type { Member } from '../../src/domain/member';
import type { Order } from '../../src/domain/order';
import { cancelOp, count, createOp, order, post, rpc } from './helpers';

const apply = (op: unknown) => rpc<OpResult>('apply_op', { op });
const find = async (phone = '0812345678') => (await rpc<{ member: Member | null }>('find_member', { phone })).member;
const sale = (used = 0, earned = 5, name = 'เมย์') => order({ member: { phone: '0812345678', name, used, earned } });
const today = businessDay(new Date(), '04:00');

beforeEach(async () => {
  await env.DB.batch(['order_item_options', 'order_items', 'payments', 'orders', 'applied_ops', 'members'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

it('joins on the first bill, then adds up points on later ones', async () => {
  expect(await find()).toBeNull();
  const first = sale();
  expect(await apply(createOp(first))).toMatchObject({ applied: true });
  await apply(createOp(sale(0, 7, 'ชื่ออื่น')));
  expect(await find()).toMatchObject({ name: 'เมย์', points: 12, bills: 2, spent: 11000 });
  expect((await rpc<Order>('get_order', { id: first.id })).member).toEqual(first.member);
});
it('counts a repeated op once', async () => {
  const op = createOp(sale());
  await Promise.all([apply(op), apply(op)]);
  expect(await find()).toMatchObject({ points: 5, bills: 1 });
});
it('gives back used points and takes back earned ones when a bill is cancelled', async () => {
  await apply(createOp(sale(0, 120)));
  const redeemed = sale(100, 1);
  await apply(createOp(redeemed));
  expect((await find())!.points).toBe(21);
  await apply(cancelOp(redeemed.id));
  await apply(cancelOp(redeemed.id));
  expect(await find()).toMatchObject({ points: 120, bills: 1 });
});
it('never loses a paid bill because points ran out', async () => {
  await apply(createOp(sale(100, 0)));
  expect((await find())!.points).toBe(-100);
  expect(await count('SELECT COUNT(*) n FROM orders')).toBe(1);
});
it('takes bills queued by the previous version', async () => {
  const old: Partial<Order> = order();
  delete old.member;
  expect(await apply({ ...createOp(order()), order: old })).toMatchObject({ applied: true });
});
it('fills in a name that was missing', async () => {
  await apply(createOp(sale(0, 1, '')));
  await apply(createOp(sale(0, 1, 'เมย์')));
  expect((await find())!.name).toBe('เมย์');
});
it('saves, finds and refuses a phone that is taken', async () => {
  await rpc('save_member', { id: 'm1', phone: '0812345678', name: 'May' });
  await rpc('save_member', { id: 'm2', phone: '0899999999', name: '' });
  const list = async (search: string) => (await rpc<{ members: Member[]; total: number }>('list_members', { search })).members.map((m) => m.id);
  expect((await list('')).sort()).toEqual(['m1', 'm2']);
  expect([await list('may'), await list('9999'), await list('%')]).toEqual([['m1'], ['m2'], []]);
  const taken = await post('save_member', { id: 'm2', phone: '0812345678', name: 'x' });
  expect(await taken.json()).toEqual({ code: 'PHONE_TAKEN' });
  expect((await post('save_member', { id: 'm3', phone: '12', name: 'x' })).status).toBe(400);
});
it('forgets a member but keeps the sales', async () => {
  const o = sale();
  await apply(createOp(o));
  const { id } = (await find())!;
  expect(await rpc<Order[]>('member_orders', { id })).toHaveLength(1);
  await rpc('delete_member', { id });
  expect([await find(), (await rpc<Order>('get_order', { id: o.id })).member]).toEqual([null, null]);
  expect((await rpc<SalesReport>('sales_report', { fromDay: today, toDay: today })).net).toBe(5500);
});
it('reports what members bought', async () => {
  await apply(createOp(sale()));
  await apply(createOp(order()));
  const cancelled = sale();
  await apply(createOp(cancelled));
  await apply(cancelOp(cancelled.id));
  const { members } = await rpc<SalesReport>('sales_report', { fromDay: today, toDay: today });
  expect(members).toMatchObject({ joined: 1, net: 5500, top: [{ name: 'เมย์', bills: 1, amount: 5500 }] });
});
it('keeps the point rules with the shop settings', async () => {
  const rules = async () => (await rpc<Bootstrap>('get_bootstrap')).settings.points;
  expect(await rules()).toEqual({ on: true, earnPer: 1000, redeemPoints: 100, redeemValue: 5000 });
  await rpc('save_point_rules', { on: false, earnPer: 2000, redeemPoints: 50, redeemValue: 2500 });
  expect(await rules()).toEqual({ on: false, earnPer: 2000, redeemPoints: 50, redeemValue: 2500 });
  expect((await post('save_point_rules', { on: true, earnPer: 0, redeemPoints: 1, redeemValue: 100 })).status).toBe(400);
  await rpc('save_point_rules', { on: true, earnPer: 1000, redeemPoints: 100, redeemValue: 5000 });
});
