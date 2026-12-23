import { expect, it } from 'vitest';
import { businessDay } from './business-day';

it('keeps sales before the cutoff on the previous day', () => {
  expect(businessDay(new Date('2026-12-23T20:59:00Z'), '04:00')).toBe('2026-12-23');
  expect(businessDay(new Date('2026-12-23T21:00:00Z'), '04:00')).toBe('2026-12-24');
});
it('uses Bangkok midnight when the cutoff is 00:00', () => {
  expect(businessDay(new Date('2026-12-31T16:59:59Z'), '00:00')).toBe('2026-12-31');
  expect(businessDay(new Date('2026-12-31T17:00:00Z'), '00:00')).toBe('2027-01-01');
});
