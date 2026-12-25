import { useSyncExternalStore } from 'react';
import type { Backend } from '../backend';
import type { TableAsk } from '../domain/shop';
import type { TableOrder } from '../domain/table-order';

type Incoming = { orders: TableOrder[]; asks: TableAsk[] };
let current: Incoming = { orders: [], asks: [] };
const listeners = new Set<() => void>();

/** ออเดอร์และคำขอจากลูกค้าที่รอเจ้าของ ไม่เก็บในเครื่อง เพราะกดรับได้เฉพาะตอนมีเน็ต */
export async function refreshTableOrders(backend: Backend): Promise<void> {
  const [orders, asks] = await Promise.all([backend.call<TableOrder[]>('list_table_orders'), backend.call<TableAsk[]>('list_table_asks')]);
  current = { orders, asks };
  listeners.forEach((l) => l());
}
export const useIncoming = () =>
  useSyncExternalStore((l) => { listeners.add(l); return () => void listeners.delete(l); }, () => current);
