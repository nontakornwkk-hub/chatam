import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useFreshApp } from './use-fresh-app';

const worker = () => Object.assign(new EventTarget(), { state: 'installing', postMessage: vi.fn() });
function browser(registration: object, controller: object | null = {}) {
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: Object.assign(new EventTarget(), { controller, getRegistration: () => Promise.resolve(registration) }) });
}
afterEach(() => { Reflect.deleteProperty(navigator, 'serviceWorker'); });

it('switches to a waiting version at once while nobody is signed in', async () => {
  const waiting = worker();
  browser(Object.assign(new EventTarget(), { waiting, update: vi.fn(() => Promise.resolve()) }));
  renderHook(() => useFreshApp(true));
  await waitFor(() => expect(waiting.postMessage).toHaveBeenCalledWith('UPDATE'));
});
it('looks for a newer version and switches when it is ready', async () => {
  const installing = worker();
  const r = Object.assign(new EventTarget(), { waiting: null as object | null, installing, update: vi.fn(() => Promise.resolve()) });
  browser(r);
  renderHook(() => useFreshApp(true));
  await waitFor(() => expect(r.update).toHaveBeenCalled());
  r.dispatchEvent(new Event('updatefound'));
  r.waiting = installing;
  installing.state = 'installed';
  installing.dispatchEvent(new Event('statechange'));
  expect(installing.postMessage).toHaveBeenCalledWith('UPDATE');
});
it('leaves the update to the owner inside the shop', async () => {
  const waiting = worker();
  const update = vi.fn(() => Promise.resolve());
  browser(Object.assign(new EventTarget(), { waiting, update }));
  renderHook(() => useFreshApp(false));
  await Promise.resolve();
  expect(waiting.postMessage).not.toHaveBeenCalled();
  expect(update).not.toHaveBeenCalled();
});
