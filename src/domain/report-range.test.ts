import { expect, it } from 'vitest';
import { fillHours, presetRange, previousRange } from './report-range';

const now = new Date('2026-12-24T06:00:00.000Z');
const today = '2026-12-24';
it('names the usual ranges', () => {
  expect((['today', 'yesterday', 'week', 'month'] as const).map((p) => presetRange(p, today))).toEqual([
    { from: today, to: today }, { from: '2026-12-23', to: '2026-12-23' }, { from: '2026-12-18', to: today }, { from: '2026-12-01', to: today }]);
});
it('compares an unfinished day up to the same time', () => {
  expect(previousRange({ from: today, to: today }, 'today', today, now)).toEqual({ fromDay: '2026-12-23', toDay: '2026-12-23', until: '2026-12-23T06:00:00.000Z', label: 'เมื่อวานเวลาเดียวกัน' });
  expect(previousRange(presetRange('week', today), 'week', today, now)).toEqual({ fromDay: '2026-12-11', toDay: '2026-12-17', until: '2026-12-17T06:00:00.000Z', label: '7 วันก่อนหน้า' });
  expect(previousRange(presetRange('yesterday', today), 'yesterday', today, now)).toEqual({ fromDay: '2026-12-22', toDay: '2026-12-22', label: 'วันก่อนหน้า' });
});
it('compares a month with the same days of the month before', () => {
  expect(previousRange(presetRange('month', today), 'month', today, now)).toMatchObject({ fromDay: '2026-11-01', toDay: '2026-11-24', until: '2026-11-24T06:00:00.000Z' });
  expect(previousRange({ from: '2027-03-01', to: '2027-03-31' }, 'month', '2027-03-31', now)).toMatchObject({ fromDay: '2027-02-01', toDay: '2027-02-28' });
});
it('shows quiet hours between sales, in the order of the shop day', () => {
  expect(fillHours([{ hour: 0, amount: 5 }, { hour: 22, amount: 3 }], '04:00')).toEqual([{ hour: 22, amount: 3 }, { hour: 23, amount: 0 }, { hour: 0, amount: 5 }]);
  expect(fillHours([], '04:00')).toEqual([]);
});
