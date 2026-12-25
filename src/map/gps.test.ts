import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pixelsOf, watchBest } from './gps';

let send: (accuracy: number, lat?: number) => void;
let quick: (accuracy: number, lat: number) => void;
let fail: (code: number) => void;
const clearWatch = vi.fn();
const gps = {
  clearWatch,
  getCurrentPosition: (ok: PositionCallback) => { quick = (accuracy, latitude) => ok({ coords: { latitude, longitude: 100.4, accuracy } } as GeolocationPosition); },
  watchPosition: (ok: PositionCallback, bad?: PositionErrorCallback | null) => {
    send = (accuracy, latitude = 6.6) => ok({ coords: { latitude, longitude: 100.4, accuracy } } as GeolocationPosition);
    fail = (code) => bad!({ code } as GeolocationPositionError);
    return 7;
  },
};
const start = () => { const onFix = vi.fn(); const onEnd = vi.fn(); return { onFix, onEnd, stop: watchBest(gps, onFix, onEnd) }; };
beforeEach(() => { vi.useFakeTimers(); clearWatch.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

it('keeps only fixes that get better, then settles', () => {
  const { onFix, onEnd } = start();
  send(80, 1); send(120, 2); send(30, 3);
  expect(onFix.mock.calls.map(([f]) => f.lat)).toEqual([1, 3]);
  expect(onEnd).not.toHaveBeenCalled();
  vi.advanceTimersByTime(5000);
  expect(onEnd).toHaveBeenCalledExactlyOnceWith('done');
  send(5, 4);
  expect(onFix).toHaveBeenCalledTimes(2);
  expect(clearWatch).toHaveBeenCalledWith(7);
});
it('shows the quick position first, then only better ones', () => {
  const { onFix, onEnd } = start(); quick(40, 1); send(60, 2); send(9, 3);
  expect(onFix.mock.calls.map(([f]) => f.lat)).toEqual([1, 3]);
  expect(onEnd).toHaveBeenCalledExactlyOnceWith('done');
});
it('stops at once when the fix is good', () => { const { onEnd } = start(); send(8); expect(onEnd).toHaveBeenCalledWith('done'); });
it('tells a refusal from a lost signal', () => {
  const a = start(); fail(1); expect(a.onEnd).toHaveBeenCalledWith('denied');
  const b = start(); vi.advanceTimersByTime(15_000); expect(b.onEnd).toHaveBeenCalledExactlyOnceWith('lost');
});
it('keeps the fix it has when the signal drops', () => {
  const { onEnd } = start(); send(40); fail(2); expect(onEnd).not.toHaveBeenCalled();
  vi.advanceTimersByTime(5000); expect(onEnd).toHaveBeenCalledWith('done');
});
it('says nothing after being stopped', () => {
  const { onFix, onEnd, stop } = start(); stop(); send(5); vi.advanceTimersByTime(20_000);
  expect(onFix).not.toHaveBeenCalled(); expect(onEnd).not.toHaveBeenCalled();
});
it('sizes the circle to the map', () => expect(pixelsOf(100, 0, 17)).toBeCloseTo(167.5, 0));
