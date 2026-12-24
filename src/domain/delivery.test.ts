import { describe, expect, it } from 'vitest';
import { departAt, isClosed, navigateUrl, parseMapUrl, positionAbove, roundBlock, roundsOf, type Stop } from './delivery';
import { dueLevel, dueTime, type Order } from './order';

const DAY = '2026-12-24';
const rules = { times: ['11:30', '10:00', '01:00'], capacity: 2, fee: 2000 };
const stop = (id: string, depart: string, position: number, over: Partial<Order> = {}): Stop => ({
  id, queueNo: id, businessDay: DAY, source: 'counter', service: 'delivery', status: 'waiting', lines: [], note: '', subtotal: 0, discount: 0, total: 2000,
  payMethod: 'promptpay', received: null, createdAt: '2026-12-24T02:00:00.000Z', doneAt: null, cancelReason: null, member: null, ...over,
  delivery: { day: DAY, depart, name: 'เมย์', phone: '0812345678', address: 'ซอย 1', mapUrl: '', fee: 2000, status: 'pending', reason: null, settledAt: null, position },
});
const rounds = (orders: Order[] = [], rows: Parameters<typeof roundsOf>[2] = []) => roundsOf(DAY, rules, rows, orders, '04:00');

it('puts a round before the cutoff on the following night', () => {
  expect(departAt(DAY, '10:00', '04:00').toISOString()).toBe('2026-12-24T03:00:00.000Z');
  expect(departAt(DAY, '01:00', '04:00').toISOString()).toBe('2026-12-24T18:00:00.000Z');
  expect(rounds().map((r) => r.depart)).toEqual(['10:00', '11:30', '01:00']);
});
it('groups stops in order and leaves out cancelled bills and other days', () => {
  const other = stop('x', '10:00', 0);
  other.delivery.day = '2026-12-23';
  const [first] = rounds([stop('b', '10:00', 2), stop('a', '10:00', 1), stop('c', '10:00', 3, { status: 'cancelled' }), other]);
  expect(first!.stops.map((s) => s.id)).toEqual(['a', 'b']);
});
it('adds special rounds and follows a round out and back', () => {
  const row = { day: DAY, depart: '12:15', departedAt: null, returnedAt: null };
  const state = (over: object) => rounds([], [{ ...row, ...over }]).find((r) => r.depart === '12:15');
  expect(state({})).toMatchObject({ state: 'open', regular: false });
  expect(state({ departedAt: 'x' })!.state).toBe('out');
  expect(state({ departedAt: 'x', returnedAt: 'y' })!.state).toBe('back');
});
it('keeps a round whose regular time was removed while it still has bills', () =>
  expect(rounds([stop('a', '15:00', 1)]).map((r) => r.depart)).toContain('15:00'));

describe('choosing a round', () => {
  const block = (orders: Order[], now: string, rows: Parameters<typeof roundsOf>[2] = []) => roundBlock(rounds(orders, rows)[0]!, DAY, 2, '04:00', new Date(now));
  it('is open until it leaves, fills up, or passes empty', () => {
    expect(block([], '2026-12-24T02:59:00Z')).toBeNull();
    expect(block([], '2026-12-24T03:01:00Z')).toBe('past');
    expect(block([stop('a', '10:00', 1)], '2026-12-24T03:01:00Z')).toBeNull();
    expect(block([stop('a', '10:00', 1), stop('b', '10:00', 2)], '2026-12-24T02:00:00Z')).toBe('full');
    expect(block([], '2026-12-24T02:00:00Z', [{ day: DAY, depart: '10:00', departedAt: 'x', returnedAt: null }])).toBe('gone');
  });
});
it('runs the regular rounds only on the chosen days', () => { // 24 ธันวาคม 2026 คือวันพฤหัส
  const on = (days: number[]) => roundsOf(DAY, { ...rules, days }, [{ day: DAY, depart: '12:15', departedAt: null, returnedAt: null }], [], '04:00').map((r) => r.depart);
  expect(on([4])).toEqual(['10:00', '11:30', '12:15', '01:00']);
  expect(on([5])).toEqual(['12:15']);
});
it('closes a regular round some minutes before it leaves', () => {
  const [ten] = rounds();
  const closed = (closeMin: number, now: string, round = ten!) => isClosed(round, DAY, closeMin, '04:00', new Date(now));
  expect(closed(30, '2026-12-24T02:29:00Z')).toBe(false);
  expect(closed(30, '2026-12-24T02:30:00Z')).toBe(true);
  expect(closed(0, '2026-12-24T03:30:00Z')).toBe(false);
  expect(closed(30, '2026-12-24T02:30:00Z', { ...ten!, regular: false })).toBe(false);
});
it('moves a stop up one place', () => {
  const stops = [stop('a', '10:00', 100), stop('b', '10:00', 200), stop('c', '10:00', 300)];
  expect(positionAbove(stops, 1)).toBeLessThan(100);
  expect(positionAbove(stops, 2)).toBe(150);
});
it('navigates by the shared link first, then by address', () => {
  expect(navigateUrl({ pin: { lat: 13.75, lng: 100.5 }, mapUrl: 'https://maps.app.goo.gl/x', address: 'ซอย 1' })).toContain('destination=13.75,100.5');
  expect(navigateUrl({ mapUrl: 'https://maps.app.goo.gl/x', address: 'ซอย 1' })).toBe('https://maps.app.goo.gl/x');
  expect(navigateUrl({ mapUrl: '', address: 'ซอย 1 & 2' })).toContain(encodeURIComponent('ซอย 1 & 2'));
});
it('accepts only https map links', () => {
  expect(parseMapUrl(' https://maps.app.goo.gl/x ')).toBe('https://maps.app.goo.gl/x');
  for (const bad of ['javascript:alert(1)', 'http://a.b', 'ซอย 1']) expect(parseMapUrl(bad)).toBeNull();
});
it('times a delivery bill by its round, not by when it was sold', () => {
  const o = stop('a', '10:00', 1, { createdAt: '2026-12-24T00:00:00.000Z' });
  const level = (now: string) => dueLevel(o, new Date(now), 5, 10, '04:00');
  expect(level('2026-12-24T02:00:00Z')).toBe('ok');
  expect(level('2026-12-24T02:41:00Z')).toBe('warn');
  expect(level('2026-12-24T03:00:00Z')).toBe('late');
  expect(new Date(dueTime(o, '04:00')).toISOString()).toBe('2026-12-24T02:40:00.000Z');
});
