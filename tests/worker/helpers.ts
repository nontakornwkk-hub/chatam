import { createExecutionContext, env, type D1Migration } from 'cloudflare:test';
import app from '../../worker/index';
import type { Op, Order } from '../../src/domain/order';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cloudflare {
    interface Env { DB: D1Database; OWNER_EMAIL?: string; DEV_OWNER_EMAIL?: string; TEST_MIGRATIONS: D1Migration[] }
  }
}

export const OWNER = 'owner@example.test';
export const asOwner = { DB: env.DB, OWNER_EMAIL: OWNER, DEV_OWNER_EMAIL: OWNER };

/** token คือใบรับรองที่ Cloudflare Access แนบมาหลังล็อกอิน */
export async function send(path: string, init: RequestInit = {}, bindings: object = asOwner, token?: string, origin = 'http://localhost') {
  const req = new Request(origin + path, init);
  if (token) req.headers.set('cf-access-jwt-assertion', token);
  return app.fetch(req, bindings, createExecutionContext());
}
export const post = (fn: string, args: unknown = {}, bindings: object = asOwner) =>
  send(`/api/rpc/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(args) }, bindings);
export async function rpc<T>(fn: string, args: unknown = {}): Promise<T> {
  const res = await post(fn, args);
  if (res.status !== 200) throw new Error(`${fn} ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}
export async function count(sql: string, ...binds: unknown[]): Promise<number> {
  return (await env.DB.prepare(sql).bind(...binds).first<number>('n')) ?? 0;
}

export function order(over: Partial<Order> = {}): Order {
  return {
    id: crypto.randomUUID(), queueNo: 'A001', businessDay: '', source: 'counter', service: 'takeaway', status: 'waiting',
    lines: [{ id: crypto.randomUUID(), productId: 'p1', name: 'ชาไทย', unitPrice: 4500, qty: 1, note: 'ไม่ใส่หลอด',
      options: [{ optionId: 'o1', groupName: 'ท็อปปิ้ง', name: 'ไข่มุก', priceDelta: 1000 }] }],
    note: '', subtotal: 5500, discount: 0, total: 5500, payMethod: 'cash', received: 10000,
    createdAt: new Date().toISOString(), doneAt: null, cancelReason: null, member: null, table: null, ...over,
  };
}
export const createOp = (o: Order, at = new Date().toISOString()): Op =>
  ({ opId: crypto.randomUUID(), at, kind: 'create_order', order: o, deviceId: 'd1' });
export const cancelOp = (orderId: string, reason = 'กดผิด', at = new Date().toISOString()): Op =>
  ({ opId: crypto.randomUUID(), at, kind: 'cancel_order', orderId, reason });
export const statusOp = (orderId: string, status: 'waiting' | 'done'): Op =>
  ({ opId: crypto.randomUUID(), at: new Date().toISOString(), kind: 'set_status', orderId, status });
/** หัวไฟล์ JPEG ใช้แทนรูปสลิป */
export const JPEG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3));
