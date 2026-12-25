import { beforeEach, expect, it, vi } from 'vitest';
import { chime, readSound, saveSound } from './chime';

const starts = vi.fn();
const peaks: number[] = [];
class FakeAudio {
  currentTime = 0;
  destination = {};
  resume = async () => {};
  createOscillator = () => ({ frequency: { value: 0 }, connect: <T>(next: T) => next, start: starts, stop: () => {} });
  createGain = () => ({ gain: { setValueAtTime: (v: number) => peaks.push(v), exponentialRampToValueAtTime: () => {} }, connect: <T>(next: T) => next });
}
beforeEach(() => { localStorage.clear(); starts.mockClear(); peaks.length = 0; vi.stubGlobal('AudioContext', FakeAudio); });

it('is silent when the owner turned the sound off, but a test still plays', () => {
  saveSound({ on: false, volume: 'loud' });
  chime();
  expect(starts).not.toHaveBeenCalled();
  chime({ on: true, volume: 'loud' });
  expect(starts).toHaveBeenCalledTimes(2);
});
it('plays louder when set louder', () => {
  chime({ on: true, volume: 'soft' });
  chime({ on: true, volume: 'normal' });
  chime({ on: true, volume: 'loud' });
  expect(peaks[0]!).toBeLessThan(peaks[2]!);
  expect(peaks[2]!).toBeLessThan(peaks[4]!);
});
it('falls back to normal sound when the stored value is broken', () => {
  localStorage.setItem('chatam-sound', '{"volume":"x"}');
  expect(readSound()).toEqual({ on: true, volume: 'normal' });
});
