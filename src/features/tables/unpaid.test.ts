import { expect, it } from 'vitest';
import { type Order, owed } from '../../domain/order';
import { groupUnpaid } from './unpaid';

const bill = (id: string, over: Partial<Order>) => ({ id, queueNo: id, status: 'done', total: 1000, unpaid: true, ...over }) as Order;
it('puts the bills of a table together and leaves paid and cancelled ones out', () => {
  const table = { id: 't1', name: '1' };
  const groups = groupUnpaid([bill('B001', { table }), bill('B002', { table, status: 'waiting' }), bill('B003', { table, status: 'cancelled' }), bill('B004', { table, unpaid: false }), bill('B005', { pickup: { at: '', name: 'มินตรา', phone: '' } })]);
  expect(groups.map((g) => [g.title, owed(g.orders)])).toEqual([['โต๊ะ 1', 2000], ['B005 มินตรา', 1000]]);
});
