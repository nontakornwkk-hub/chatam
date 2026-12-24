import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useOfflineReady } from './use-offline-ready';

const worker = (ready: Promise<unknown>) => Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready } });
afterEach(() => { vi.useRealTimers(); Reflect.deleteProperty(navigator, 'serviceWorker'); });

it('is ready once the app is stored on this device', async () => {
  worker(Promise.resolve({}));
  const { result } = renderHook(useOfflineReady);
  expect(result.current).toBe('checking');
  await act(async () => {});
  expect(result.current).toBe('ready');
});
it('says so when the app cannot be stored', () => {
  vi.useFakeTimers();
  worker(new Promise(() => {}));
  const { result } = renderHook(useOfflineReady);
  act(() => { vi.advanceTimersByTime(20_000); });
  expect(result.current).toBe('missing');
});
it('says so in a browser without support', () => {
  expect(renderHook(useOfflineReady).result.current).toBe('missing');
});
