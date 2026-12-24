import { expect, it } from 'vitest';
import { floorSize, placeTables, settle } from './floor';
import type { ShopTable } from './table';

const table = (id: string, spot: Partial<ShopTable> = {}): ShopTable => ({ id, name: id, kind: 'camp', seats: 6, sort: 0, ...spot });

it('lines tables up by itself until one has been moved', () => {
  const { spots } = placeTables([table('a'), table('b'), table('c')], 2);
  expect([...spots.values()].map((s) => [s.x, s.z])).toEqual([[-2.275, 4.575], [2.275, 4.575], [0, 8.525]]);
});
it('keeps moved tables where they are and puts a new one in a free place', () => {
  const { spots } = placeTables([table('a', { x: -4, z: 5 }), table('new')], 2);
  expect(spots.get('a')).toEqual({ x: -4, z: 5 });
  expect(spots.get('new')).toEqual({ x: 0, z: 4.575 });
});
it('makes the floor grow with the tables', () => {
  expect(floorSize([{ x: -8, z: 12 }]).width).toBeGreaterThan(20);
  expect(floorSize([]).width).toBeGreaterThan(9);
});
it('pushes a table off another one, and keeps it away from the counter', () => {
  const spot = settle({ x: 0.5, z: 6 }, [{ x: 0, z: 6 }])!;
  expect(spot.x).toBeGreaterThan(3.5);
  expect(settle({ x: 0, z: -3 }, [])).toEqual({ x: 0, z: 3.4 });
});
