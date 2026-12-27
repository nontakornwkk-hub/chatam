import type { Context } from 'hono';
import { decode, verifyWithJwks } from 'hono/jwt';
import type { Env } from './env';
import { hasSession } from './shop-code';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const KEEP_MS = 3600_000;
/** กันคนส่งใบรับรองปลอมมาให้ถามกุญแจใหม่รัว ๆ */
const RETRY_MS = 60_000;
type Jwks = NonNullable<Parameters<typeof verifyWithJwks>[1]['keys']>;
let cache: { issuer: string; at: number; keys: Jwks } | null = null;

/** กุญแจสาธารณะของ Cloudflare เปลี่ยนเป็นระยะ ถามใหม่เมื่อเก่าหรือเจอรหัสที่ไม่รู้จัก */
async function keysFor(issuer: string, kid: string): Promise<Jwks> {
  const age = cache?.issuer === issuer ? Date.now() - cache.at : Infinity;
  if (cache && (age < RETRY_MS || (age < KEEP_MS && cache.keys.some((k) => k.kid === kid)))) return cache.keys;
  const res = await fetch(`${issuer}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs ${res.status}`);
  const { keys } = await res.json<{ keys: Jwks }>();
  cache = { issuer, at: Date.now(), keys };
  return keys;
}

/**
 * อีเมลจากใบรับรองที่ Cloudflare Access แนบมาหลังล็อกอิน
 * ใช้ ctx.access ไม่ได้ เพราะ Worker ที่มีไฟล์หน้าเว็บจะไม่ได้รับค่านั้น
 */
async function accessEmail(token: string | undefined, env: Env): Promise<string | null> {
  if (!token || !env.ACCESS_TEAM || !env.ACCESS_AUD) return null;
  const issuer = `https://${env.ACCESS_TEAM}.cloudflareaccess.com`;
  let kid: string | undefined;
  try { kid = (decode(token).header as { kid?: string }).kid; } catch { return null; }
  if (!kid) return null;
  const keys = await keysFor(issuer, kid);
  try {
    const { email, exp } = await verifyWithJwks(token, { keys, allowedAlgorithms: ['RS256'], verification: { iss: issuer, aud: env.ACCESS_AUD, iat: false } });
    return exp && typeof email === 'string' ? email : null;
  } catch {
    return null;
  }
}

/** เจ้าของที่ผ่านหน้าล็อกอินของ Cloudflare หรือเครื่องที่ใส่รหัสร้านแล้ว */
export const isOwner = async (c: Context<{ Bindings: Env }>) => (await viaAccess(c)) || hasSession(c);

async function viaAccess(c: Context<{ Bindings: Env }>): Promise<boolean> {
  const owner = c.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!owner) return false;
  const local = LOCAL_HOSTS.has(new URL(c.req.url).hostname) ? c.env.DEV_OWNER_EMAIL : undefined;
  const email = (await accessEmail(c.req.header('cf-access-jwt-assertion'), c.env)) ?? local;
  return email?.trim().toLowerCase() === owner;
}
