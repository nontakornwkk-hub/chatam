import { beforeEach, expect, it, vi } from 'vitest';
import { chime, DEFAULT_SOUND, isQuiet, play, readSound, saveSound } from './chime';

const starts = vi.fn();
const peaks: number[] = [];
class FakeAudio {
  currentTime = 0;
  destination = {};
  resume = async () => {};
  createOscillator = () => ({ frequency: { value: 0 }, connect: <T>(next: T) => next, start: starts, stop: () => {} });
  createGain = () => ({ gain: { setValueAtTime: (v: number) => peaks.push(v), exponentialRampToValueAtTime: () => {} }, connect: <T>(next: T) => next });
}
const at = (time: string) => new Date(`2026-12-25T${time}:00+07:00`);
beforeEach(() => { localStorage.clear(); starts.mockClear(); peaks.length = 0; vi.stubGlobal('AudioContext', FakeAudio); });

it('is silent when the owner turned the sound off, but a test still plays', () => {
  saveSound({ ...DEFAULT_SOUND, on: false });
  chime('cash');
  expect(starts).not.toHaveBeenCalled();
  play('bell', 60);
  expect(starts).toHaveBeenCalledTimes(2);
});
it('plays the sound chosen for each alarm', () => {
  saveSound({ ...DEFAULT_SOUND, cash: 'ding', claim: 'off', late: 'beep' });
  chime('claim');
  expect(starts).not.toHaveBeenCalled();
  chime('cash');
  expect(starts).toHaveBeenCalledTimes(1);
  chime('late');
  expect(starts).toHaveBeenCalledTimes(4);
});
it('plays louder when set louder', () => {
  for (const volume of [0, 30, 60, 100]) play('ding', volume);
  expect(peaks).toHaveLength(3);
  expect(peaks).toEqual([...peaks].sort((a, b) => a - b));
});
it('is silent inside the quiet hours, across midnight too', () => {
  const night = { quiet: true, from: '22:00', to: '07:00' };
  expect([isQuiet(night, at('21:59')), isQuiet(night, at('22:00')), isQuiet(night, at('03:00')), isQuiet(night, at('07:00'))]).toEqual([false, true, true, false]);
  expect(isQuiet({ quiet: true, from: '13:00', to: '14:00' }, at('13:30'))).toBe(true);
  expect(isQuiet({ ...night, quiet: false }, at('23:00'))).toBe(false);
  saveSound({ ...DEFAULT_SOUND, ...night });
  chime('cash', at('23:00'));
  expect(starts).not.toHaveBeenCalled();
});
it('keeps the choice made before there was a slider, and survives a broken value', () => {
  localStorage.setItem('chatam-sound', '{"on":false,"volume":"loud"}');
  expect(readSound()).toEqual({ ...DEFAULT_SOUND, on: false, volume: 100 });
  localStorage.setItem('chatam-sound', '{"volume":"x","cash":"moo","from":"9"}');
  expect(readSound()).toEqual(DEFAULT_SOUND);
});
