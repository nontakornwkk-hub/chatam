import type { Context } from 'hono';
import type { Env } from './env';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/** อีเมลเจ้าของที่ยืนยันแล้ว หรือ null ถ้ายืนยันไม่ได้ */
export async function ownerEmail(c: Context<{ Bindings: Env }>): Promise<string | null> {
  const owner = c.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!owner) return null;
  const access = (c.executionCtx as ExecutionContext).access;
  let email = (await access?.getIdentity())?.email;
  if (!email && LOCAL_HOSTS.has(new URL(c.req.url).hostname)) email = c.env.DEV_OWNER_EMAIL;
  return email?.trim().toLowerCase() === owner ? owner : null;
}
