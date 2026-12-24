import { useSyncExternalStore } from 'react';
import type { Backend } from '../backend';
import type { TableOrder } from '../domain/table-order';

let current: TableOrder[] = [];
const listeners = new Set<() => void>();

export function setTableOrders(next: TableOrder[]) {
  current = next;
  listeners.forEach((l) => l());
}
/** ออเดอร์จากลูกค้าที่รอยืนยันเงิน ไม่เก็บในเครื่อง เพราะกดรับได้เฉพาะตอนมีเน็ต */
export async function refreshTableOrders(backend: Backend): Promise<void> {
  setTableOrders(await backend.call<TableOrder[]>('list_table_orders'));
}
export const useTableOrders = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, () => current);
