import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { cleanCode, CODE_MAX, CODE_TRIES, CODE_WAIT_MIN, codeProblem } from '../src/domain/shop-code';
import { type Env, Refused } from './env';
import { hex, random, sha256 } from './secrets';
import { settingsQuery, type SettingsRow } from './settings';

type C = Context<{ Bindings: Env }>;
const SESSION = 'chatam_owner';
const DAY_MS = 86400_000;
/** เบราว์เซอร์จำคุกกี้ได้นานสุด 400 วัน เครื่องที่ใช้อยู่ต่ออายุเองทุกสัปดาห์ */
const KEEP_DAYS = 400;
const RENEW_DAYS = 7;
/** รหัส 6 ตัวมีล้านแบบ จำกัดต่อวันแล้วเดาทั้งหมดต้องใช้เวลาหลายสิบปี ที่เดียวเต็มก่อนรวมทุกที่ คนเดียวจึงล็อกทั้งร้านไม่ได้ */
const TRIES_DAY = 20;
const TRIES_ALL = 100;
/** แผนฟรีของ Workers ให้เวลาคำนวณต่อครั้งน้อย ตัวที่กันการเดาจริงคือการจำกัดจำนวนครั้ง */
const ROUNDS = 25_000;

async function hashCode(code: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: ROUNDS }, key, 256)));
}
const until = (ms: number) => new Date(Date.now() + ms).toISOString();
const keepCookie = (c: C, token: string) =>
  setCookie(c, SESSION, token, { path: '/', maxAge: KEEP_DAYS * 86400, httpOnly: true, sameSite: 'Strict', secure: new URL(c.req.url).protocol === 'https:' });

/** เปิดให้เครื่องนี้เข้าร้านได้ */
async function openSession(c: C, before: D1PreparedStatement[] = []) {
  const token = random();
  await c.env.DB.batch([...before, c.env.DB.prepare('INSERT INTO owner_sessions (token, expires_at) VALUES (?, ?)').bind(hex(await sha256(token)), until(KEEP_DAYS * DAY_MS))]);
  keepCookie(c, token);
}

/** เครื่องนี้ใส่รหัสร้านไว้แล้วและยังไม่หมดอายุ */
export async function hasSession(c: C): Promise<boolean> {
  const token = getCookie(c, SESSION);
  if (!token) return false;
  const hash = hex(await sha256(token));
  const row = await c.env.DB.prepare('SELECT expires_at FROM owner_sessions WHERE token = ? AND expires_at > ?').bind(hash, until(0)).first<{ expires_at: string }>();
  if (!row) return false;
  if (row.expires_at < until((KEEP_DAYS - RENEW_DAYS) * DAY_MS)) {
    await c.env.DB.prepare('UPDATE owner_sessions SET expires_at = ? WHERE token = ?').bind(until(KEEP_DAYS * DAY_MS), hash).run();
    keepCookie(c, token);
  }
  return true;
}

/** บ้านหนึ่งได้ IPv6 มาทั้งช่วง จึงนับสี่กลุ่มแรกเป็นที่เดียวกัน */
function networkOf(ip: string) {
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('::');
  const [a, b] = [head.split(':').filter(Boolean), (tail ?? '').split(':').filter(Boolean)];
  return [...a, ...Array<string>(tail === undefined ? 0 : Math.max(0, 8 - a.length - b.length)).fill('0'), ...b].slice(0, 4).join(':');
}
/** นับก่อนตรวจรหัส ยิงมาพร้อมกันหลายครั้งจึงนับครบ */
async function mayTry(db: D1Database, who: string, max: number, forMs: number) {
  const tries = await db.prepare(`INSERT INTO code_tries (who, tries, until) VALUES (?1, 1, ?2)
      ON CONFLICT (who) DO UPDATE SET tries = CASE WHEN until <= ?3 THEN 1 ELSE tries + 1 END, until = CASE WHEN until <= ?3 THEN ?2 ELSE until END RETURNING tries`)
    .bind(who, until(forMs), until(0)).first<number>('tries');
  return tries! <= max;
}

export async function enterShop(c: C, args: unknown) {
  const code = cleanCode(z.object({ code: z.string().max(CODE_MAX * 4) }).parse(args).code);
  const db = c.env.DB;
  const who = networkOf(c.req.header('cf-connecting-ip') ?? '');
  // ที่เดียวที่ลองรัวต้องไม่ทำให้ยอดรวมเต็มจนเจ้าของเข้าไม่ได้
  if (!(await mayTry(db, who, CODE_TRIES, CODE_WAIT_MIN * 60_000))) throw new Refused('LOCKED');
  if (!(await mayTry(db, `day:${who}`, TRIES_DAY, DAY_MS)) || !(await mayTry(db, 'all', TRIES_ALL, DAY_MS))) throw new Refused('LOCKED_DAY');
  const saved = await db.prepare('SELECT hash, salt FROM shop_code WHERE id = 1').first<{ hash: string; salt: string }>();
  if (!saved || (await hashCode(code, saved.salt)) !== saved.hash) throw new Refused('WRONG_CODE');
  await openSession(c, [db.prepare('DELETE FROM code_tries WHERE who IN (?, ?)').bind(who, `day:${who}`)]);
  return { ok: true };
}
export async function leaveShop(c: C) {
  const token = getCookie(c, SESSION);
  if (token) await c.env.DB.prepare('DELETE FROM owner_sessions WHERE token = ?').bind(hex(await sha256(token))).run();
  deleteCookie(c, SESSION, { path: '/' });
  return { /** ยังมีหน้าล็อกอินของ Cloudflare อยู่ข้างหน้า ต้องออกจากที่นั่นด้วย */ access: c.req.header('cf-access-jwt-assertion') !== undefined };
}

// ---- เจ้าของร้าน ----

export async function codeState(db: D1Database) {
  const row = await db.prepare('SELECT EXISTS (SELECT 1 FROM shop_code) has, (SELECT COUNT(*) FROM owner_sessions WHERE expires_at > ?) devices').bind(until(0)).first<{ has: number; devices: number }>();
  return { set: row!.has === 1, devices: row!.devices };
}
/** เปลี่ยนรหัสแล้วทุกเครื่องต้องใส่ใหม่ ยกเว้นเครื่องที่เปลี่ยน */
export async function saveCode(c: C, args: unknown) {
  const code = cleanCode(z.object({ code: z.string().max(CODE_MAX * 4) }).parse(args).code);
  const db = c.env.DB;
  const s = (await settingsQuery(db).first<SettingsRow>())!;
  if (codeProblem(code, [s.delivery_phone, s.promptpay_id])) throw new Refused('WEAK_CODE');
  const salt = random();
  await openSession(c, [
    db.prepare('INSERT INTO shop_code (id, hash, salt) VALUES (1, ?1, ?2) ON CONFLICT (id) DO UPDATE SET hash = ?1, salt = ?2').bind(await hashCode(code, salt), salt),
    db.prepare('DELETE FROM owner_sessions'),
  ]);
  return { ok: true };
}
export async function leaveOthers(c: C) {
  await openSession(c, [c.env.DB.prepare('DELETE FROM owner_sessions')]);
  return { ok: true };
}
export const forgetSessions = (db: D1Database) => ['owner_sessions WHERE expires_at', 'code_tries WHERE until'].map((t) => db.prepare(`DELETE FROM ${t} < ?`).bind(until(0)));
