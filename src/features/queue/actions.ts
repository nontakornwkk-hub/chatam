import type { Order } from '../../domain/order';
import { enqueue } from '../../local/outbox';

const base = () => ({ opId: crypto.randomUUID(), at: new Date().toISOString() });
export const setStatus = (order: Order, status: 'waiting' | 'done') => enqueue({ ...base(), kind: 'set_status', orderId: order.id, status });
export const cancelOrder = (order: Order, reason: string) => enqueue({ ...base(), kind: 'cancel_order', orderId: order.id, reason });
