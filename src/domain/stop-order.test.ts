import { expect, it } from 'vitest';
import type { DeliveryStatus, Spot, Stop } from './delivery';
import { alongTheWay, goFirst, goLast, newPositions, shortWay } from './stop-order';

const SHOP = { lat: 13.75, lng: 100.5 };
/** ห่างจากร้านไปทางตะวันออกและเหนือ หน่วยละราว 1 กม. */
const at = (x: number, y = 0): Spot => ({ lat: 13.75 + y / 100, lng: 100.5 + x / 100 });
const stop = (id: string, position: number, pin: Spot | null, status: DeliveryStatus = 'pending') => ({ id, delivery: { position, pin, status } }) as Stop;
const ids = (stops: Stop[]) => stops.map((s) => s.id).join('');

it('goes from the shop outwards', () =>
  expect(ids(alongTheWay(SHOP, [stop('c', 1, at(3)), stop('a', 2, at(1)), stop('b', 3, at(2))]))).toBe('abc'));
it('beats always going to the nearest home', () => {
  // ใกล้สุดก่อนจะไปซ้ายขวาสลับกัน
  const homes = [1, -1.1, 3, -8].map((x) => ({ x, at: at(x) }));
  expect(shortWay(SHOP, homes).map((h) => h.x)).toEqual([1, 3, -1.1, -8]);
});
it('leaves homes without a pin last, in the order they came', () =>
  expect(ids(alongTheWay(SHOP, [stop('x', 1, null), stop('b', 2, at(2)), stop('y', 3, null), stop('a', 4, at(1))]))).toBe('abxy'));
it('only orders what is still to be delivered', () =>
  expect(ids(alongTheWay(at(3), [stop('a', 1, at(1), 'delivered'), stop('b', 2, at(1)), stop('c', 3, at(3))]))).toBe('cb'));
it('works without a shop position', () => {
  expect(ids(alongTheWay(null, [stop('a', 1, at(1)), stop('c', 2, at(3)), stop('b', 3, at(2))]))).toBe('abc');
  expect(alongTheWay(null, [])).toEqual([]);
});
it('handles a full round quickly', () => {
  const homes = Array.from({ length: 30 }, (_, i) => ({ at: at(Math.sin(i * 7) * 5, Math.cos(i * 13) * 5) }));
  const began = performance.now();
  expect(new Set(shortWay(SHOP, homes)).size).toBe(30);
  expect(performance.now() - began).toBeLessThan(500);
});
it('keeps one stop for the end', () => {
  const stops = [stop('a', 1, null), stop('b', 2, null, 'delivered'), stop('c', 3, null), stop('d', 4, null)];
  expect(ids(goLast(stops, 'a'))).toBe('cda');
});
it('reuses the places of the waiting stops and leaves finished ones alone', () => {
  const stops = [stop('a', 10, null), stop('b', 20, null, 'delivered'), stop('c', 30, null), stop('d', 30, null)];
  expect(newPositions(stops, goFirst(stops, 'd'))).toEqual([{ id: 'd', position: 10 }, { id: 'a', position: 30 }, { id: 'c', position: 31 }]);
  expect(newPositions(stops.slice(0, 3), [stops[0]!, stops[2]!])).toEqual([]);
});
