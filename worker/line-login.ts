import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import type { LineClaim, LineCustomer, LoginResult } from '../src/domain/line';
import type { CartLine } from '../src/domain/cart';
import { drinkIds } from '../src/domain/drinks';
import { earnedFrom, modeOf } from '../src/domain/member';
import { type Address, MAX_ADDRESSES } from '../src/domain/shop';
import { getBootstrap } from './catalog';
import { type Call, type Env, Refused } from './env';
import { POINTS, saveMember } from './members';
import { phone } from './orders';
import { settingsQuery, type SettingsRow, spotSchema } from './settings';

const TIMEOUT_MS = 8000;
const SESSION_DAYS = 90;
const [SESSION, ATTEMPT] = ['chatam_customer', 'chatam_login'];
/** รหัสในลิงก์ QR ของโต๊ะ ใช้พาลูกค้ากลับโต๊ะเดิมเท่านั้น */
const isCode = (v: string | undefined): v is string => /^[0-9a-z]{1,64}$/.test(v ?? '');

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const read = async (db: D1Database) => (await settingsQuery(db).first<SettingsRow>())!;
export const loginOn = (s: Pick<SettingsRow, 'line_login_id' | 'line_login_secret'>) => s.line_login_id !== '' && s.line_login_secret !== '';

type C = Context<{ Bindings: Env }>;
const cookie = (c: C, path: string, maxAge: number) => ({ path, maxAge, httpOnly: true, sameSite: 'Lax' as const, secure: new URL(c.req.url).protocol === 'https:' });
const backTo = (c: C, code: string, line: LoginResult) => c.redirect(`/t/${code}?line=${line}`);
const redirectUri = (c: C) => `${new URL(c.req.url).origin}/api/shop/login/back`;
export const sessionOf = (c: C) => getCookie(c, SESSION);

/** พาไปหน้าอนุญาตของ LINE */
export async function startLogin(c: C) {
  const code = c.req.query('table');
  if (!isCode(code)) return c.json({ code: 'BAD_LINK' }, 400);
  const s = await read(c.env.DB);
  if (!loginOn(s)) return backTo(c, code, 'failed');
  const [state, nonce, verifier] = [random(), random(), random()];
  setCookie(c, ATTEMPT, `${state}.${nonce}.${verifier}`, cookie(c, '/api/shop/login', 600));
  const challenge = btoa(String.fromCharCode(...(await sha256(verifier)))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const query = new URLSearchParams({
    response_type: 'code', client_id: s.line_login_id, redirect_uri: redirectUri(c), state: state + code, scope: 'profile openid', nonce,
    code_challenge: challenge, code_challenge_method: 'S256', ...(s.line_ready === 1 && { bot_prompt: 'aggressive' }),
  });
  return c.redirect(`${c.env.LINE_URL ?? 'https://access.line.me'}/oauth2/v2.1/authorize?${query.toString().replaceAll('+', '%20')}`);
}

async function ask<T>(env: Env, path: string, form: Record<string, string>): Promise<T> {
  const res = await fetch(`${env.LINE_URL ?? 'https://api.line.me'}${path}`, { method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS), body: new URLSearchParams(form) });
  if (!res.ok) throw new Error(`LINE ${path} ${res.status}`);
  return (await res.json()) as T;
}
const profileSchema = z.object({ sub: z.string().min(1).max(64), nonce: z.string(), name: z.string().default(''), picture: z.string().startsWith('https://').max(500).catch('') });

/** LINE ส่งลูกค้ากลับมาที่นี่ */
export async function finishLogin(c: C) {
  const [state, nonce, verifier] = (getCookie(c, ATTEMPT) ?? '').split('.');
  deleteCookie(c, ATTEMPT, { path: '/api/shop/login' });
  const given = c.req.query('state') ?? '';
  const table = given.slice(64);
  if (!isCode(table)) return c.json({ code: 'BAD_LINK' }, 400);
  // กลับมาคนละเบราว์เซอร์ หรือมีคนหลอกให้กดลิงก์ล็อกอินของตัวเอง
  if (!state || !nonce || !verifier || given.slice(0, 64) !== state) return backTo(c, table, 'again');
  const code = c.req.query('code');
  if (!code) return backTo(c, table, 'cancelled');
  const db = c.env.DB;
  try {
    const s = await read(db);
    const { id_token } = await ask<{ id_token: string }>(c.env, '/oauth2/v2.1/token', {
      grant_type: 'authorization_code', code, redirect_uri: redirectUri(c), client_id: s.line_login_id, client_secret: s.line_login_secret, code_verifier: verifier,
    });
    const who = profileSchema.parse(await ask(c.env, '/oauth2/v2.1/verify', { id_token, client_id: s.line_login_id, nonce }));
    if (who.nonce !== nonce) throw new Error('LINE nonce');
    const token = random();
    await db.batch([
      db.prepare('INSERT INTO line_customers (user_id, name, picture) VALUES (?1, ?2, ?3) ON CONFLICT (user_id) DO UPDATE SET name = ?2, picture = ?3').bind(who.sub, who.name.trim().slice(0, 60), who.picture),
      db.prepare('INSERT INTO line_sessions (token, user_id, expires_at) VALUES (?, ?, ?)').bind(hex(await sha256(token)), who.sub, new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString()),
      db.prepare('UPDATE settings SET line_login_ok = 1, catalog_version = catalog_version + 1 WHERE id = 1 AND line_login_ok = 0'),
    ]);
    setCookie(c, SESSION, token, cookie(c, '/api/shop', SESSION_DAYS * 86400));
    return backTo(c, table, 'ok');
  } catch (e) {
    console.error('line login', e instanceof Error ? e.message : '');
    return backTo(c, table, 'failed');
  }
}

type Row = { user_id: string; name: string; picture: string; member_id: string | null; claim_phone: string | null; nick: string; alerts: number; addresses: string };
export async function customerOf(db: D1Database, session: string | undefined): Promise<Row | null> {
  if (!session) return null;
  return db.prepare('SELECT c.* FROM line_sessions s JOIN line_customers c ON c.user_id = s.user_id WHERE s.token = ? AND s.expires_at > ?')
    .bind(hex(await sha256(session)), new Date().toISOString()).first<Row>();
}

/** แต้มใช้สูตรเดียวกับแท็บสมาชิก บิลที่ยกเลิกไม่นับ */
export async function me(db: D1Database, _args: unknown, env: Call): Promise<{ me: LineCustomer | null }> {
  const [c, s] = await Promise.all([customerOf(db, env.session), read(db)]);
  if (!c || !loginOn(s)) return { me: null };
  const m = await db.prepare(`SELECT m.id, m.phone, (SELECT ${POINTS} FROM orders o WHERE o.member_id = m.id AND o.status <> 'cancelled') points
      FROM members m WHERE m.id = ?1 OR (?1 IS NULL AND m.phone = ?2)`).bind(c.member_id, c.claim_phone).first<{ id: string; phone: string; points: number }>();
  const state = !m ? 'new' : c.member_id ? 'member' : 'waiting';
  return { me: {
    name: c.nick || c.name, picture: c.picture, state, phone: m?.phone ?? null, points: state === 'member' && s.points_on === 1 ? m!.points : null,
    addresses: JSON.parse(c.addresses) as Address[], alerts: s.line_ready === 1 && (s.line_out === 1 || s.line_done === 1) ? c.alerts === 1 : null,
  } };
}

const addressSchema = z.object({ id: z.string().min(1).max(64), label: z.string().trim().min(1).max(20), text: z.string().trim().min(1).max(300), pin: spotSchema.nullable(), note: z.string().trim().max(120) });
/** ที่อยู่แรกคือค่าเริ่มต้น */
export async function saveProfile(db: D1Database, args: unknown, env: Call) {
  const a = z.object({ name: z.string().trim().min(1).max(60), alerts: z.boolean().nullable(), addresses: z.array(addressSchema).max(MAX_ADDRESSES) }).parse(args);
  const c = await customerOf(db, env.session);
  if (!c) throw new Refused('LOGIN');
  await db.prepare('UPDATE line_customers SET nick = ?, alerts = COALESCE(?, alerts), addresses = ? WHERE user_id = ?')
    .bind(a.name === c.name ? '' : a.name, a.alerts === null ? null : +a.alerts, JSON.stringify(a.addresses), c.user_id).run();
  return { ok: true };
}

/** ผูกแล้วออเดอร์ที่สั่งไว้ก่อนใส่เบอร์ได้แต้มด้วย */
async function link(db: D1Database, userId: string, memberId: string) {
  const { settings: { points }, ...menu } = await getBootstrap(db);
  const drinks = drinkIds(menu);
  const { results } = points.on ? await db.prepare(`SELECT o.id, t.lines, t.total - t.fee paid FROM orders o JOIN table_orders t ON t.id = o.id WHERE o.member_id IS NULL AND t.line_user = ?`)
    .bind(userId).all<{ id: string; lines: string; paid: number }>() : { results: [] };
  await db.batch([
    db.prepare('UPDATE line_customers SET member_id = NULL WHERE member_id = ?').bind(memberId),
    db.prepare('UPDATE line_customers SET member_id = ?, claim_phone = NULL WHERE user_id = ?').bind(memberId, userId),
    ...results.map((r) => db.prepare('UPDATE orders SET member_id = ?, points_earned = ?, points_kind = ? WHERE id = ? AND member_id IS NULL')
      .bind(memberId, earnedFrom(points, JSON.parse(r.lines) as CartLine[], r.paid, drinks), modeOf(points), r.id)),
  ]);
}

/** เบอร์ใหม่ใช้ได้เลย เบอร์ของสมาชิกเดิมต้องให้เจ้าของยืนยันก่อน */
export async function joinWithPhone(db: D1Database, args: unknown, env: Call) {
  const a = z.object({ phone }).parse(args);
  const c = await customerOf(db, env.session);
  if (!c) throw new Refused('LOGIN');
  if (c.member_id) return { ok: true };
  const id = crypto.randomUUID();
  try {
    await saveMember(db, { id, phone: a.phone, name: c.nick || c.name });
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    await db.prepare('UPDATE line_customers SET claim_phone = ? WHERE user_id = ?').bind(a.phone, c.user_id).run();
    return { ok: true };
  }
  await link(db, c.user_id, id);
  return { ok: true };
}
export async function leave(db: D1Database, _args: unknown, env: Call) {
  if (env.session) await db.prepare('DELETE FROM line_sessions WHERE token = ?').bind(hex(await sha256(env.session))).run();
  return { ok: true };
}

// ---- เจ้าของร้าน ----

export async function lineClaims(db: D1Database): Promise<LineClaim[]> {
  const { results } = await db.prepare(`SELECT c.user_id userId, c.name, c.picture, m.name memberName, m.phone FROM line_customers c JOIN members m ON m.phone = c.claim_phone
      WHERE c.member_id IS NULL ORDER BY c.name LIMIT 50`).all<LineClaim>();
  return results;
}
export async function answerClaim(db: D1Database, args: unknown) {
  const a = z.object({ userId: z.string().min(1).max(64), phone, accept: z.boolean() }).parse(args);
  // ลูกค้าเปลี่ยนเบอร์หลังเจ้าของเปิดหน้านี้ คำตอบเดิมต้องไม่ใช้กับเบอร์ใหม่
  const m = await db.prepare('SELECT m.id FROM line_customers c JOIN members m ON m.phone = c.claim_phone WHERE c.user_id = ? AND c.member_id IS NULL AND c.claim_phone = ?').bind(a.userId, a.phone).first<{ id: string }>();
  if (!m) throw new Refused('CLAIM_GONE');
  if (a.accept) await link(db, a.userId, m.id);
  else await db.prepare('UPDATE line_customers SET claim_phone = NULL WHERE user_id = ?').bind(a.userId).run();
  return { ok: true };
}
export async function unlinkLine(db: D1Database, args: unknown) {
  await db.prepare('UPDATE line_customers SET member_id = NULL WHERE member_id = ?').bind(z.object({ id: z.string().min(1).max(64) }).parse(args).id).run();
  return { ok: true };
}

export const forgetLineCustomers = (db: D1Database) => [
  db.prepare('DELETE FROM line_sessions WHERE expires_at < ?').bind(new Date().toISOString()),
  db.prepare('DELETE FROM line_customers WHERE member_id IS NULL AND user_id NOT IN (SELECT user_id FROM line_sessions)'),
];
