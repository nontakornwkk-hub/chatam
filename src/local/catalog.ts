import { useLiveQuery } from 'dexie-react-hooks';
import type { Backend } from '../backend';
import type { Bootstrap, Catalog } from '../domain/api';
import { db, deviceId } from './db';
import { recheckCounters } from './queue-number';

function defaultDeviceName(): string {
  if (window.innerWidth < 768) return 'มือถือ';
  return navigator.maxTouchPoints > 0 ? 'แท็บเล็ต' : 'คอมพิวเตอร์';
}

/** ดึงเมนูและการตั้งค่ามาเก็บในเครื่อง ลงทะเบียนเครื่องนี้ถ้ายังไม่มี */
export async function refreshCatalog(backend: Backend): Promise<void> {
  const id = await deviceId();
  let boot = await backend.call<Bootstrap>('get_bootstrap');
  if (!boot.devices.some((d) => d.id === id)) {
    await backend.call('register_device', { id, name: defaultDeviceName() });
    boot = await backend.call<Bootstrap>('get_bootstrap');
  }
  await recheckCounters();
  await db.transaction('rw', db.meta, async () => {
    await db.setMeta('catalog', boot);
    await db.setMeta('signedIn', true);
  });
}

export const useCatalog = (): Catalog | undefined => useLiveQuery(() => db.getMeta('catalog'));
export const useDeviceId = (): string | undefined => useLiveQuery(() => db.getMeta('deviceId'));
export function useIsMainDevice(): boolean {
  const catalog = useCatalog();
  const id = useDeviceId();
  return catalog?.devices.find((d) => d.id === id)?.isMain ?? false;
}
