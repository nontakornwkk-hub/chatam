import { type Context, Hono } from 'hono';
import { ZodError } from 'zod';
import { isOwner } from './auth';
import { getBootstrap, getImage, saveCatalog, saveImage } from './catalog';
import { cancelDebtPayment, listDebtPayments, payDebt } from './debts';
import { clearOldContacts, customerPin, removeRound, saveDeliveryRules, setPin, setRound, trackDelivery } from './delivery';
import { type Call, type Env, Refused } from './env';
import { applyAndTell, checkLine, forgetLineLinks, lineHook, removeLine, saveLine } from './line';
import { removeLineMenu, saveLineMenu } from './line-menu';
import { answerClaim, finishLogin, forgetLineCustomers, joinWithPhone, leave, lineClaims, me, saveProfile, sessionOf, startLogin, unlinkLine } from './line-login';
import { deleteMember, findMember, listMembers, memberOrders, pinMember, saveMember } from './members';
import { getOrder, getQueue, getQueueVersion, lastQueueNo, listOrders, settleBills } from './orders';
import { listPlaces, removePlace, savePlace } from './places';
import { salesReport } from './reports';
import { forgetRider, riderStatus, setRiderSpot } from './rider';
import { forgetRoutes, roundWay } from './route';
import { registerDevice, saveBanners, saveMap, savePickup, savePointRules, savePromos, saveSettings, setMainDevice, setQrOpen } from './settings';
import { forgetRoads, pastBills, quoteOrder, shopSlots } from './shop';
import { codeState, enterShop, forgetSessions, leaveOthers, leaveShop, saveCode } from './shop-code';
import { forgetSlips, getSlip } from './slips';
import { acceptTableOrder, askTable, clearTableOrders, closeTableAsk, customerOrders, declineTableOrder, listTableAsks, listTableOrders, renewTableLink, sendTableOrder, shopImage, shopMenu, tableLinks, tableView, withdrawTableOrder } from './table-orders';

type Fn = (db: D1Database, args: unknown, env: Call) => Promise<unknown>;
const functions = new Map<string, Fn>([
  ['get_bootstrap', getBootstrap],
  ['apply_op', applyAndTell],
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
  ['pin_member', pinMember],
  ['delete_member', deleteMember],
  ['pay_debt', payDebt],
  ['debt_payments', listDebtPayments],
  ['cancel_debt_payment', cancelDebtPayment],
  ['save_delivery_rules', saveDeliveryRules],
  ['set_round', setRound],
  ['remove_round', removeRound],
  ['set_pin', setPin],
  ['save_map', saveMap],
  ['round_way', roundWay],
  ['save_place', savePlace],
  ['remove_place', removePlace],
  ['rider_status', riderStatus],
  ['rider_at', setRiderSpot],
  ['set_qr_open', setQrOpen],
  ['save_line', saveLine],
  ['check_line', checkLine],
  ['remove_line', removeLine],
  ['save_line_menu', saveLineMenu],
  ['remove_line_menu', removeLineMenu],
  ['line_claims', lineClaims],
  ['answer_claim', answerClaim],
  ['unlink_line', unlinkLine],
  ['table_links', tableLinks],
  ['renew_table_link', renewTableLink],
  ['list_table_orders', listTableOrders],
  ['accept_table_order', acceptTableOrder],
  ['decline_table_order', declineTableOrder],
  ['list_table_asks', listTableAsks],
  ['close_table_ask', closeTableAsk],
  ['settle_bills', settleBills],
  ['save_pickup', savePickup],
  ['save_promos', savePromos],
  ['save_banners', saveBanners],
  ['shop_code', codeState],
]);

/** ใครก็เรียกได้โดยไม่ล็อกอิน มีเฉพาะสิ่งที่ลูกค้าที่สแกน QR หรือเปิดลิงก์ติดตามต้องใช้ */
const publicFunctions = new Map<string, Fn>([
  ['menu', shopMenu],
  ['order', sendTableOrder],
  ['orders', customerOrders],
  ['slots', shopSlots],
  ['quote', quoteOrder],
  ['table', tableView],
  ['ask', askTable],
  ['history', pastBills],
  ['profile', saveProfile],
  ['withdraw', withdrawTableOrder],
  ['delivery', trackDelivery],
  ['pin', customerPin],
  ['places', listPlaces],
  ['me', me],
  ['join', joinWithPhone],
  ['leave', leave],
]);

const app = new Hono<{ Bindings: Env }>();

const foreign = (c: Context<{ Bindings: Env }>) => {
  const origin = c.req.header('origin');
  return c.req.method !== 'GET' && !!origin && origin !== new URL(c.req.url).origin;
};
const callOf = (c: Context<{ Bindings: Env }>): Call => ({
  ...c.env, origin: new URL(c.req.url).origin, session: sessionOf(c),
  later: (work) => c.executionCtx.waitUntil(work.catch((e: unknown) => console.error('later', e instanceof Error ? e.message : ''))),
});
async function call(c: Context<{ Bindings: Env }>, fn: Fn | undefined) {
  if (!fn) return c.json({ code: 'UNKNOWN_FUNCTION' }, 404);
  if (!c.req.header('content-type')?.startsWith('application/json')) return c.json({ code: 'BAD_CONTENT_TYPE' }, 415);
  const args: unknown = await c.req.json().catch(() => {
    throw new Refused('BAD_JSON', 400);
  });
  return c.json((await fn(c.env.DB, args, callOf(c))) as object);
}

// เส้นทางใต้ /api/shop ต้องอยู่ก่อนด่านเจ้าของร้าน เส้นทางอื่นใต้ /api ทั้งหมดต้องเป็นเจ้าของ
app.post('/api/shop/line', async (c) => {
  const ok = await lineHook(c.env.DB, await c.req.arrayBuffer(), c.req.header('x-line-signature') ?? '', callOf(c));
  return ok ? c.json({ ok }) : c.json({ code: 'BAD_SIGNATURE' }, 401);
});
app.post('/api/shop/:fn', async (c) => {
  if (foreign(c)) return c.json({ code: 'BAD_ORIGIN' }, 403);
  c.header('cache-control', 'no-store');
  return call(c, publicFunctions.get(c.req.param('fn')));
});
app.get('/api/shop/login/line', startLogin);
app.get('/api/shop/login/back', finishLogin);
app.get('/api/shop/images/:id', async (c) => (await shopImage(c.env.DB, c.req.param('id'))) ?? c.json({ code: 'NOT_FOUND' }, 404));

app.use('/api/*', async (c, next) => {
  if (!(await isOwner(c))) return c.json({ code: 'NOT_OWNER' }, 401);
  if (foreign(c)) return c.json({ code: 'BAD_ORIGIN' }, 403);
  await next();
  if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
});

// สองคำสั่งนี้เปลี่ยนคุกกี้ของเครื่องที่เรียกด้วย
app.post('/api/rpc/save_shop_code', (c) => call(c, (_db, args) => saveCode(c, args)));
app.post('/api/rpc/leave_others', (c) => call(c, () => leaveOthers(c)));
app.post('/api/rpc/:fn', (c) => call(c, functions.get(c.req.param('fn'))));

app.put('/api/images/:id', async (c) => {
  await saveImage(c.env.DB, c.req.param('id'), await c.req.arrayBuffer());
  return c.json({ ok: true });
});
app.get('/api/images/:id', async (c) => (await getImage(c.env.DB, c.req.param('id'))) ?? c.json({ code: 'NOT_FOUND' }, 404));

app.get('/api/slips/:id', async (c) => (await getSlip(c.env.DB, c.req.param('id'))) ?? c.json({ code: 'NOT_FOUND' }, 404));

// ถ้าเปิด Cloudflare Access ไว้ จะล็อกอินก่อนถึงบรรทัดนี้ ถ้าปิดไว้ เครื่องที่ยังไม่เข้าร้านต้องใส่รหัสร้าน
app.get('/auth/start', async (c) => c.redirect((await isOwner(c)) ? '/' : '/?login=1'));
app.use('/auth/*', async (c, next) => {
  if (foreign(c)) return c.json({ code: 'BAD_ORIGIN' }, 403);
  await next();
  c.header('cache-control', 'no-store');
});
app.post('/auth/code', (c) => call(c, (_db, args) => enterShop(c, args)));
app.post('/auth/leave', (c) => call(c, () => leaveShop(c)));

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
    await env.DB.batch([forgetRider(env.DB), forgetRoutes(env.DB), forgetLineLinks(env.DB), forgetSlips(env.DB), forgetRoads(env.DB), ...forgetLineCustomers(env.DB), ...forgetSessions(env.DB)]);
    await clearTableOrders(env.DB);
  },
} satisfies ExportedHandler<Env>;
