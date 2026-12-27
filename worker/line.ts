import { z } from 'zod';
import { codeIn, isLineSecret, isLineToken, isLoginId, LINE_TEXT_MAX, type LineCheck, type LineOffer } from '../src/domain/line';
import { trackPath } from '../src/domain/delivery';
import { formatBaht } from '../src/domain/money';
import { type Call, Refused } from './env';
import { hasMenu, removeLineMenu } from './line-menu';
import { applyOp, selectOrders } from './orders';
import { settingsQuery, type SettingsRow } from './settings';

const API = 'https://api.line.me';
/** LINE รับรูปที่โฮสต์แยกต่างหาก */
const DATA_API = 'https://api-data.line.me';
const TIMEOUT_MS = 6000;
/** เครื่องที่ออฟไลน์นานแล้วเพิ่งส่งขึ้นมา ข่าวเก่าไม่ต้องแจ้งลูกค้า */
const STALE_MS = 30 * 60_000;
const bump = (db: D1Database) => db.prepare('UPDATE settings SET catalog_version = catalog_version + 1 WHERE id = 1');
const read = async (db: D1Database) => (await settingsQuery(db).first<SettingsRow>())!;

/** รหัสผิดได้ LINE_TOKEN อย่างอื่นถือว่า LINE ตอบไม่ได้ */
export async function line<T = unknown>(env: Call, token: string, method: string, path: string, body?: object | Uint8Array<ArrayBuffer>, headers: Record<string, string> = {}): Promise<T> {
  const jpeg = body instanceof Uint8Array;
  const res = await fetch((env.LINE_URL ?? (jpeg ? DATA_API : API)) + path, {
    method, signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': jpeg ? 'image/jpeg' : 'application/json' }), ...headers }, ...(body && { body: jpeg ? body : JSON.stringify(body) }),
  });
  if (res.status === 401 || res.status === 403) throw new Refused('LINE_TOKEN');
  if (!res.ok) throw new Error(`LINE ${path} ${res.status}`);
  return (await res.json()) as T;
}

const text = z.string().trim().min(1).max(LINE_TEXT_MAX);
const saveSchema = z.object({
  secret: z.string().refine(isLineSecret).optional(), token: z.string().refine(isLineToken).optional(),
  loginId: z.string().refine(isLoginId).optional(), loginSecret: z.string().refine(isLineSecret).optional(),
  outOn: z.boolean(), doneOn: z.boolean(), outText: text, doneText: text,
});

type Bot = { basicId: string; displayName: string; pictureUrl?: string };
/** ตรวจรหัสกับ LINE ก่อนเก็บ รหัสที่ใช้ไม่ได้จึงไม่ทับของเดิม */
export async function saveLine(db: D1Database, args: unknown, env: Call) {
  const a = saveSchema.parse(args);
  const bot = a.token ? await line<Bot>(env, a.token, 'GET', '/v2/bot/info') : null;
  await db.batch([
    db.prepare(`UPDATE settings SET line_secret = COALESCE(?, line_secret), line_token = COALESCE(?, line_token), line_name = COALESCE(?, line_name), line_id = COALESCE(?, line_id),
        line_picture = COALESCE(?, line_picture), line_login_id = COALESCE(?, line_login_id), line_login_secret = COALESCE(?, line_login_secret),
        line_login_ok = CASE WHEN ? THEN 0 ELSE line_login_ok END, line_out = ?, line_done = ?, line_out_text = ?, line_done_text = ? WHERE id = 1`)
      .bind(a.secret ?? null, a.token ?? null, bot?.displayName ?? null, bot?.basicId ?? null,
        bot ? bot.pictureUrl ?? '' : null, a.loginId ?? null, a.loginSecret ?? null, +Boolean(a.loginId || a.loginSecret), +a.outOn, +a.doneOn, a.outText, a.doneText),
    bump(db),
  ]);
  // รหัสเก็บแล้ว ถ้าตั้ง webhook ไม่ผ่าน หน้าตั้งค่าจะบอกและกดตรวจซ้ำได้
  if (a.secret || a.token) await connect(db, env).catch((e: unknown) => console.error('line connect', e instanceof Error ? e.message : ''));
  return { ok: true };
}

export async function removeLine(db: D1Database, args: unknown, env: Call) {
  // ไม่มีรหัสแล้วลบเมนูไม่ได้อีก จึงลบก่อน รหัสที่เสียแล้วก็ยังตัดได้
  await removeLineMenu(db, args, env).catch(() => {});
  await db.batch([
    db.prepare(`UPDATE settings SET line_secret = '', line_token = '', line_name = '', line_id = '', line_ready = 0, line_picture = '', line_login_id = '', line_login_secret = '', line_login_ok = 0 WHERE id = 1`),
    db.prepare('DELETE FROM line_links'),
    bump(db),
  ]);
  return { ok: true };
}

/** ให้ LINE ส่งข้อความลูกค้ามาที่เว็บนี้ แล้วลองส่งจริงหนึ่งครั้ง */
async function connect(db: D1Database, env: Call): Promise<LineCheck['problem']> {
  const s = await read(db);
  if (!s.line_token || !s.line_secret) return null;
  const problem = await reach(env, s.line_token);
  const ready = problem === null;
  if (ready !== (s.line_ready === 1)) await db.batch([db.prepare('UPDATE settings SET line_ready = ? WHERE id = 1').bind(+ready), bump(db)]);
  return problem;
}
async function reach(env: Call, token: string): Promise<LineCheck['problem']> {
  const endpoint = `${env.origin}/api/shop/line`;
  const path = '/v2/bot/channel/webhook/';
  try {
    await line(env, token, 'PUT', `${path}endpoint`, { endpoint });
    const { active } = await line<{ active: boolean }>(env, token, 'GET', `${path}endpoint`);
    if (!active) return 'webhook';
    return (await line<{ success: boolean }>(env, token, 'POST', `${path}test`, { endpoint })).success ? null : 'secret';
  } catch (e) {
    if (e instanceof Refused) return 'token';
    // LINE รับเฉพาะที่อยู่ https ตัวทดลองในเครื่องจึงตั้ง webhook ไม่ได้
    if (!env.origin.startsWith('https:')) return 'local';
    throw e;
  }
}

/** ปุ่มตรวจการเชื่อมต่อ พร้อมจำนวนข้อความที่ใช้ไปในเดือนนี้ */
export async function checkLine(db: D1Database, _args: unknown, env: Call): Promise<LineCheck> {
  const s = await read(db);
  const token = s.line_token;
  if (!token) throw new Refused('LINE_TOKEN');
  const problem = await connect(db, env);
  if (problem === 'token') return { problem, used: 0, limit: null, menu: false };
  const [bot, quota, usage, menu] = await Promise.all([
    line<Bot>(env, token, 'GET', '/v2/bot/info'),
    line<{ type: string; value?: number }>(env, token, 'GET', '/v2/bot/message/quota'), line<{ totalUsage: number }>(env, token, 'GET', '/v2/bot/message/quota/consumption'), hasMenu(env, token),
  ]);
  // เจ้าของเปลี่ยนรูปหรือชื่อใน LINE แล้วหน้าตั้งค่าต้องตรงกัน
  if (bot.displayName !== s.line_name || (bot.pictureUrl ?? '') !== s.line_picture)
    await db.batch([db.prepare('UPDATE settings SET line_name = ?, line_picture = ? WHERE id = 1').bind(bot.displayName, bot.pictureUrl ?? ''), bump(db)]);
  return { problem, used: usage.totalUsage, limit: quota.type === 'limited' ? quota.value ?? null : null, menu };
}

// ---- ลูกค้า ----

/** ปุ่มขึ้นเฉพาะตอนที่กดแล้วได้รับแจ้งเตือนจริง */
export const lineOffer = (s: SettingsRow, kind: 'out' | 'done', linked: boolean): LineOffer | null =>
  s.line_ready === 1 && (kind === 'out' ? s.line_out : s.line_done) === 1 ? { id: s.line_id, linked } : null;
export const isLinked = async (db: D1Database, orderId: string) => (await db.prepare('SELECT 1 x FROM line_links WHERE order_id = ?').bind(orderId).first()) !== null;

/** ลูกค้าที่ล็อกอินและเป็นเพื่อนกับร้านได้แจ้งเตือนเอง LINE บอกโปรไฟล์เฉพาะคนที่เป็นเพื่อน */
export async function followOrder(db: D1Database, env: Call, orderId: string, userId: string, kind: 'out' | 'done') {
  const s = await read(db);
  if (!lineOffer(s, kind, false)) return;
  await line(env, s.line_token, 'GET', `/v2/bot/profile/${encodeURIComponent(userId)}`);
  await db.prepare('INSERT INTO line_links (order_id, user_id, at) VALUES (?, ?, ?) ON CONFLICT (order_id) DO NOTHING').bind(orderId, userId, new Date().toISOString()).run();
}

async function signed(secret: string, body: ArrayBuffer, signature: string): Promise<boolean> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  let given: Uint8Array;
  try { given = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0)); } catch { return false; }
  return crypto.subtle.verify('HMAC', key, given, body);
}

const hookSchema = z.object({ events: z.array(z.object({
  type: z.string(), replyToken: z.string().optional(), source: z.object({ userId: z.string().optional() }).optional(),
  message: z.object({ type: z.string(), text: z.string().optional() }).optional(),
})) });

/** LINE เรียกเอง ไม่มีล็อกอิน จึงเชื่อเฉพาะข้อความที่ลายเซ็นตรงกับรหัสของร้าน */
export async function lineHook(db: D1Database, body: ArrayBuffer, signature: string, env: Call): Promise<boolean> {
  const s = await read(db);
  if (!s.line_secret || !(await signed(s.line_secret, body, signature))) return false;
  const parsed = hookSchema.safeParse(JSON.parse(new TextDecoder().decode(body)));
  for (const e of parsed.success ? parsed.data.events : []) {
    const userId = e.source?.userId;
    if (!userId) continue;
    if (e.type === 'unfollow') await db.prepare('DELETE FROM line_links WHERE user_id = ?').bind(userId).run();
    const code = e.type === 'message' && e.message?.text ? codeIn(e.message.text) : null;
    if (!code || !e.replyToken) continue; // คุยเรื่องอื่น เจ้าของตอบเองในแอป LINE
    const answer = await link(db, code, userId, s, env.origin);
    env.later(line(env, s.line_token, 'POST', '/v2/bot/message/reply', { replyToken: e.replyToken, messages: [{ type: 'text', text: answer }] }));
  }
  return true;
}

/** จำว่าบิลนี้ใครขอแจ้งเตือน คนล่าสุดได้ไป แล้วคืนข้อความตอบ */
async function link(db: D1Database, code: string, userId: string, s: SettingsRow, origin: string): Promise<string> {
  const found = await db.prepare(`SELECT order_id id, 1 ship FROM deliveries WHERE code = ?1 AND day >= date('now', '+7 hours', '-2 days')
      UNION ALL SELECT id, kind = 'delivery' FROM table_orders WHERE id = ?1 AND status IN ('sent', 'accepted') LIMIT 1`).bind(code).first<{ id: string; ship: number }>();
  const [bill] = found ? await selectOrders(db, 'WHERE o.id = ?', found.id) : [];
  if (!found || bill?.status === 'cancelled') return 'ไม่พบออเดอร์นี้ หรือออเดอร์จบไปแล้ว';
  const left = found.ship ? (await db.prepare('SELECT 1 x FROM delivery_rounds r JOIN deliveries d ON d.day = r.day AND d.depart = r.depart WHERE d.order_id = ? AND r.departed_at IS NOT NULL').bind(found.id).first()) !== null : bill?.status === 'done';
  const now = new Date().toISOString();
  // ถึงขั้นที่จะแจ้งแล้ว ตอบตรงนี้เลยไม่ต้องใช้โควตา
  await db.prepare('INSERT INTO line_links (order_id, user_id, at, sent_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (order_id) DO UPDATE SET user_id = ?2, at = ?3, sent_at = COALESCE(sent_at, ?4)')
    .bind(found.id, userId, now, left ? now : null).run();
  const news = left ? (found.ship ? s.line_out_text : s.line_done_text) : `ได้รับแล้ว จะแจ้งที่นี่เมื่อ${found.ship ? 'ออกส่ง' : 'ทำเสร็จ'}`;
  return [
    `${s.shop_name}${bill ? ` บิล ${bill.queueNo}` : ''}`, news,
    ...(bill ? ['', ...bill.lines.map((l) => `${l.name} x${l.qty}`), `รวม ${formatBaht(bill.total)} บาท`] : []),
    ...(bill?.delivery?.code ? ['', `ดูสถานะ ${origin}${trackPath(bill.delivery.code)}`] : []),
  ].join('\n').slice(0, 4900);
}

// ---- แจ้งลูกค้า ----

type Waiting = { order_id: string; user_id: string };
/** จองก่อนส่ง กดซ้ำหรือสองเครื่องกดพร้อมกันลูกค้าจึงได้ข้อความเดียว */
async function tell(db: D1Database, env: Call, kind: 'out' | 'done', where: string, ...binds: unknown[]) {
  const s = await read(db);
  if (!lineOffer(s, kind, true)) return;
  const { results } = await db.prepare(`UPDATE line_links SET sent_at = ? WHERE sent_at IS NULL AND order_id IN (${where}) RETURNING order_id, user_id`)
    .bind(new Date().toISOString(), ...binds).all<Waiting>();
  await Promise.all(results.map(async (w) => {
    const [bill] = await selectOrders(db, 'WHERE o.id = ?', w.order_id);
    const message = [`${s.shop_name} บิล ${bill!.queueNo}`, kind === 'out' ? s.line_out_text : s.line_done_text, ...(bill!.delivery?.code ? [`ดูตำแหน่งคนส่ง ${env.origin}${trackPath(bill!.delivery.code)}`] : [])];
    await line(env, s.line_token, 'POST', '/v2/bot/message/push', { to: w.user_id, messages: [{ type: 'text', text: message.join('\n') }] }, { 'x-line-retry-key': crypto.randomUUID() })
      .catch((e: unknown) => console.error('line push', e instanceof Error ? e.message : ''));
  }));
}
export const tellLeft = (db: D1Database, env: Call, day: string, depart: string) => tell(db, env, 'out',
  `SELECT d.order_id FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.day = ? AND d.depart = ? AND d.status = 'pending' AND o.status <> 'cancelled'`, day, depart);

/** บันทึกงานของร้านก่อนเสมอ แล้วค่อยแจ้งลูกค้าหลังตอบเครื่องของร้าน */
export async function applyAndTell(db: D1Database, args: unknown, env: Call) {
  const result = await applyOp(db, args);
  const { op } = args as { op: { kind: string; status?: string; orderId?: string; at: string } };
  if (result.applied && op.kind === 'set_status' && op.status === 'done' && Date.now() - Date.parse(op.at) < STALE_MS) {
    env.later(tell(db, env, 'done', `SELECT id FROM orders WHERE id = ? AND service <> 'delivery'`, op.orderId));
  }
  return result;
}

export const forgetLineLinks = (db: D1Database) => db.prepare(`DELETE FROM line_links WHERE at < ?`).bind(new Date(Date.now() - 7 * 86400_000).toISOString());
