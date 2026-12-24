import { expect, it } from 'vitest';
import { newTable, type ShopTable, withKind } from './table';

const table = (over: Partial<ShopTable> = {}): ShopTable => ({ id: 'a', name: '1', kind: 'picnic', seats: 6, sort: 0, ...over });

it('gives a new table the first free number and the last look', () => {
  expect(newTable([], 'x')).toEqual({ id: 'x', name: '1', kind: 'camp', seats: 4, sort: 0 });
  expect(newTable([table(), table({ id: 'b', name: '3', sort: 5, kind: 'bar', seats: 2 })], 'x')).toEqual({ id: 'x', name: '2', kind: 'bar', seats: 2, sort: 6 });
});
it('keeps seats within what the new kind holds', () => {
  expect(withKind(table(), 'square').seats).toBe(4);
  expect(withKind(table({ seats: 2 }), 'square').seats).toBe(2);
});
