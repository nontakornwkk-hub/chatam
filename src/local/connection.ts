import { useSyncExternalStore } from 'react';
import type { Connection } from '../backend';

let current: Connection = typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online';
const listeners = new Set<() => void>();

export function setConnection(next: Connection) {
  if (next === current) return;
  current = next;
  listeners.forEach((l) => l());
}
export const getConnection = () => current;
export const useConnection = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, getConnection);
