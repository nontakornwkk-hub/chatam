import { type Context, Hono } from 'hono';
import { ZodError } from 'zod';
import { ownerEmail } from './auth';
import { getBootstrap, getImage, saveCatalog, saveImage } from './catalog';
import { clearOldContacts, customerPin, removeRound, saveDeliveryRules, setPin, setRound, trackDelivery } from './delivery';
import { type Env, Refused } from './env';
import { deleteMember, findMember, listMembers, memberOrders, saveMember } from './members';
import { applyOp, getOrder, getQueue, getQueueVersion, lastQueueNo, listOrders } from './orders';
import { salesReport } from './reports';
import { forgetRider, renewRiderKey, riderPoint, riderStatus } from './rider';
import { forgetRoutes, roundWay } from './route';
import { registerDevice, saveMap, savePointRules, saveSettings, setMainDevice, setQrOpen } from './settings';
import { acceptTableOrder, claimPaid, clearTableOrders, customerOrders, declineTableOrder, listTableOrders, renewTableLink, sendTableOrder, shopImage, shopMenu, tableLinks, withdrawTableOrder } from './table-orders';

const functions = new Map<string, (db: D1Database, args: unknown, env: Env) => Promise<unknown>>([
  ['get_bootstrap', getBootstrap],
  ['apply_op', applyOp],
  ['get_queue_version', getQueueVersion],
  ['get_queue', getQueue],
  ['get_order', getOrder],
  ['list_orders', listOrders],
  ['last_queue_no', lastQueueNo],
  ['save_catalog', saveCatalog],
  ['save_settings', saveSettings],
  ['register_device', registerDevice],
  ['set_main_device', setMainDevice],
  ['sales_report', salesReport],
  ['save_point_rules', savePointRules],
  ['find_member', findMember],
  ['list_members', listMembers],
  ['member_orders', memberOrders],
  ['save_member', saveMember],
  ['delete_member', deleteMember],
  ['save_delivery_rules', saveDeliveryRules],
  ['set_round', setRound],
  ['remove_round', removeRound],
  ['set_pin', setPin],
  ['save_map', saveMap],
  ['round_way', roundWay],
  ['rider_status', riderStatus],
  ['renew_rider_key', renewRiderKey],
  ['set_qr_open', setQrOpen],
  ['table_links', tableLinks],
  ['renew_table_link', renewTableLink],
  ['list_table_orders', listTableOrders],
  ['accept_table_order', acceptTableOrder],
  ['decline_table_order', declineTableOrder],
]);

/** ใครก็เรียกได้โดยไม่ล็อกอิน มีเฉพาะสิ่งที่ลูกค้าที่สแกน QR หรือเปิดลิงก์ติดตามต้องใช้ */
const publicFunctions = new Map<string, (db: D1Database, args: unknown, env: Env) => Promise<unknown>>([
  ['menu', shopMenu],
  ['order', sendTableOrder],
  ['orders', customerOrders],
  ['claim', claimPaid],
  ['withdraw', withdrawTableOrder],
  ['delivery', trackDelivery],
  ['pin', customerPin],
]);

const app = new Hono<{ Bindings: Env }>();

const foreign = (c: Context<{ Bindings: Env }>) => {
  const origin = c.req.header('origin');
  return c.req.method !== 'GET' && !!origin && origin !== new URL(c.req.url).origin;
};
async function call(c: Context<{ Bindings: Env }>, fn: ((db: D1Database, args: unknown, env: Env) => Promise<unknown>) | undefined) {
  if (!fn) return c.json({ code: 'UNKNOWN_FUNCTION' }, 404);
  if (!c.req.header('content-type')?.startsWith('application/json')) return c.json({ code: 'BAD_CONTENT_TYPE' }, 415);
  const args: unknown = await c.req.json().catch(() => {
    throw new Refused('BAD_JSON', 400);
  });
  return c.json((await fn(c.env.DB, args, c.env)) as object);
}

// เส้นทางใต้ /api/shop ต้องอยู่ก่อนด่านเจ้าของร้าน เส้นทางอื่นใต้ /api ทั้งหมดต้องเป็นเจ้าของ
app.post('/api/shop/:fn', async (c) => {
  if (foreign(c)) return c.json({ code: 'BAD_ORIGIN' }, 403);
  c.header('cache-control', 'no-store');
  return call(c, publicFunctions.get(c.req.param('fn')));
});
// มือถือคนส่งส่งตำแหน่งมาที่นี่ รหัสสุ่มใน URL ใช้แทนการล็อกอิน
app.post('/api/shop/gps/:key', async (c) => {
  if (Number(c.req.header('content-length') ?? 0) <= 2000) await riderPoint(c.env.DB, c.req.param('key'), await c.req.text());
  return c.json({ ok: true });
});
app.get('/api/shop/images/:id', async (c) => (await shopImage(c.env.DB, c.req.param('id'))) ?? c.json({ code: 'NOT_FOUND' }, 404));

app.use('/api/*', async (c, next) => {
  if (!(await ownerEmail(c))) return c.json({ code: 'NOT_OWNER' }, 401);
  if (foreign(c)) return c.json({ code: 'BAD_ORIGIN' }, 403);
  await next();
  if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
});

app.post('/api/rpc/:fn', (c) => call(c, functions.get(c.req.param('fn'))));

app.put('/api/images/:id', async (c) => {
  await saveImage(c.env.DB, c.req.param('id'), await c.req.arrayBuffer());
  return c.json({ ok: true });
});
app.get('/api/images/:id', async (c) => (await getImage(c.env.DB, c.req.param('id'))) ?? c.json({ code: 'NOT_FOUND' }, 404));

// Cloudflare Access ให้ล็อกอินก่อนถึงบรรทัดนี้
app.get('/auth/start', (c) => c.redirect('/'));

app.onError((e, c) => {
  if (e instanceof Refused) return c.json({ code: e.code }, e.status);
  if (e instanceof ZodError) return c.json({ code: 'INVALID' }, 400);
  console.error(e);
  return c.json({ code: 'UNAVAILABLE' }, 503);
});

export default {
  fetch: app.fetch,
  async scheduled(_event, env) {
    await clearOldContacts(env.DB);
    await env.DB.batch([forgetRider(env.DB), forgetRoutes(env.DB)]);
    await clearTableOrders(env.DB);
  },
} satisfies ExportedHandler<Env>;
