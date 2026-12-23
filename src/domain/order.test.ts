import { describe, expect, it } from 'vitest';
import { canMove, formatQueueNo, type OrderStatus, waitLevel } from './order';

describe('order rules', () => {
  it('allows only the four real moves', () => {
    const all: OrderStatus[] = ['waiting', 'done', 'cancelled'];
    const allowed = all.flatMap((a) => all.filter((b) => canMove(a, b)).map((b) => `${a}>${b}`));
    expect(allowed.sort()).toEqual(['done>cancelled', 'done>waiting', 'waiting>cancelled', 'waiting>done']);
  });
  it('pads queue numbers and lets them grow past 999', () => {
    expect(formatQueueNo('A', 7)).toBe('A007');
    expect(formatQueueNo('B', 1000)).toBe('B1000');
  });
  it('changes wait level exactly at 5 and 10 minutes', () => {
    const start = '2026-12-23T03:00:00.000Z';
    const after = (s: number) => waitLevel(start, new Date(Date.parse(start) + s * 1000), 5, 10);
    expect([after(299), after(300), after(599), after(600)]).toEqual(['ok', 'warn', 'warn', 'late']);
  });
});
