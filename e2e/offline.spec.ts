import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import type { SalesReport } from '../src/domain/api';
import { businessDay } from '../src/domain/business-day';
import type { Order } from '../src/domain/order';
import { expect, openApp, test } from './fixtures';

const rpc = async <T>(page: Page, url: string, fn: string, data: object = {}) =>
  (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: { 'content-type': 'application/json' }, data })).json()) as T;
const ready = (page: Page) => page.evaluate(async () => { await navigator.serviceWorker.ready; });

test('sells ten bills without internet after a reload, and sends each one once', async ({ page, url, context }) => {
  await openApp(page, url);
  await ready(page);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'อุปกรณ์' }).click();
  await expect(page.getByText('พร้อมขายเงินสดตอนไม่มีเน็ตแล้ว')).toBeVisible();
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: /^ชาไทย/ })).toBeVisible();
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: /^ชาไทย/ }).click();
    await page.getByRole('button', { name: /^เพิ่ม/ }).click();
    await page.getByRole('button', { name: /^เงินสด/ }).click();
    await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
    await page.getByRole('button', { name: 'บิลใหม่' }).click();
  }
  await expect(page.getByText('รอส่ง 10 บิล')).toBeVisible();
  await page.getByRole('tab', { name: 'คิว' }).click();
  await page.getByRole('button', { name: 'เสร็จ A001' }).click();
  await expect(page.getByRole('article', { name: 'คิว A001' })).toHaveCount(0);
  await expect(page.getByText('รอส่ง 10 บิล')).toBeVisible();
  await page.reload();
  await expect(page.getByText('รอส่ง 10 บิล')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/รอส่ง/)).toHaveCount(0);
  const day = businessDay(new Date(), '04:00');
  const orders = await rpc<Order[]>(page, url, 'list_orders', { day });
  expect(orders).toHaveLength(10);
  expect(new Set(orders.map((o) => o.queueNo)).size).toBe(10);
  expect(orders.filter((o) => o.status === 'done').map((o) => o.queueNo)).toEqual(['A001']);
  expect(await rpc<SalesReport>(page, url, 'sales_report', { fromDay: day, toDay: day })).toMatchObject({ net: 45000, bills: 10, cash: 45000 });
});

test('keeps selling when the login expires, then sends after signing in', async ({ page, url, context }) => {
  await openApp(page, url);
  await context.route('**/api/**', (r) => r.fulfill({ status: 401, json: { code: 'NOT_OWNER' } }));
  await expect(page.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' })).toBeVisible();
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await expect(page.getByText('รอส่ง 1 บิล')).toBeVisible();
  await context.unroute('**/api/**');
  await page.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' }).click();
  await expect(page.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();
  await expect(page.getByText(/รอส่ง/)).toHaveCount(0);
  await expect.poll(() => rpc<Order[]>(page, url, 'get_queue')).toHaveLength(1);
  await expect(page.getByText(/รอส่ง/)).toHaveCount(0);
});

test('shows a refused bill and can send it again', async ({ page, url, context }) => {
  await openApp(page, url);
  await context.route('**/api/rpc/apply_op', (r) => r.fulfill({ status: 409, json: { code: 'TOTAL_MISMATCH' } }));
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await page.getByRole('button', { name: 'ส่งไม่ผ่าน 1 รายการ' }).click();
  await expect(page.getByRole('dialog')).toContainText('ยอดรวมไม่ตรงกับรายการ');
  await context.unroute('**/api/rpc/apply_op');
  await page.getByRole('button', { name: 'ส่งอีกครั้ง' }).click();
  await expect(page.getByText(/ส่งไม่ผ่าน/)).toHaveCount(0);
  await expect.poll(() => rpc<Order[]>(page, url, 'get_queue')).toHaveLength(1);
});

test('can be installed', async ({ page, url }) => {
  await openApp(page, url);
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)).json());
  expect(manifest).toMatchObject({ name: 'ChaTam', display: 'standalone', start_url: '/' });
  for (const icon of manifest.icons) expect((await page.request.get(url + icon.src)).headers()['content-type']).toContain('image/');
});

test('a new version waits for the owner', async ({ page, url }) => {
  // เบราว์เซอร์โหลด sw.js เองนอกหน้าเว็บ จึงต้องมีเซิร์ฟเวอร์ที่เปลี่ยนเวอร์ชันได้จริง
  let released = false;
  const proxy = createServer((req, res) => {
    // ตัดหัวข้อถามว่าไฟล์เปลี่ยนไหมออก ไม่อย่างนั้นได้ 304 ที่ไม่มีเนื้อหามาแก้เวอร์ชัน
    const headers = { ...req.headers };
    delete headers['if-none-match'];
    delete headers['if-modified-since'];
    // agent: false เปิดการเชื่อมต่อใหม่ทุกครั้ง ไม่หยิบอันเก่าที่เซิร์ฟเวอร์ปิดไปแล้ว
    const upstream = request(url + req.url, { method: req.method, headers: { ...headers, host: new URL(url).host, ...(req.headers.origin && { origin: new URL(url).origin }), 'accept-encoding': 'identity' }, agent: false }, (r) => {
      if (!released || req.url !== '/sw.js') return void r.pipe(res.writeHead(r.statusCode!, r.headers));
      let body = '';
      r.setEncoding('utf8').on('data', (c: string) => (body += c)).on('end', () =>
        res.writeHead(200, { 'content-type': 'text/javascript' }).end(body.replace(/chatam-[0-9a-f]{12}/, 'chatam-next')));
    });
    upstream.on('error', () => res.destroy());
    req.pipe(upstream);
  });
  await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
  try {
    await openApp(page, `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`);
    await ready(page);
    await page.reload();
    const update = () => page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await update();
    await expect(page.getByRole('button', { name: 'มีเวอร์ชันใหม่' })).toHaveCount(0);
    released = true;
    await update();
    await page.getByRole('button', { name: 'มีเวอร์ชันใหม่' }).click();
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'อัปเดต', exact: true }).click()]);
    await expect(page.getByRole('button', { name: /^ชาไทย/ })).toBeVisible();
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['chatam-next']);
  } finally {
    proxy.closeAllConnections();
    proxy.close();
  }
});

test('status badges never cover the tabs on a phone', async ({ page, url, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, url);
  await context.setOffline(true);
  await expect(page.getByText('ไม่มีเน็ต')).toBeVisible();
  for (const name of ['ขาย', 'คิว', 'เมนู', 'ยอดขาย', 'ตั้งค่า'])
    await expect(page.getByRole('tab', { name, exact: true })).toBeInViewport({ ratio: 1 });
});

test('tab names keep apart on every phone size', async ({ page, url }) => {
  await openApp(page, url);
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const names = await page.getByRole('tab').evaluateAll((tabs) => tabs.map((tab) => {
      const range = document.createRange();
      range.selectNode([...tab.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!);
      const { left, right } = range.getBoundingClientRect();
      return { left, right };
    }));
    expect(names).toHaveLength(8);
    names.slice(1).forEach((name, i) => expect(name.left - names[i]!.right, `ช่องว่างหน้าแท็บที่ ${i + 2} จอ ${width}`).toBeGreaterThanOrEqual(8));
    expect(names[0]!.left).toBeGreaterThanOrEqual(0);
    expect(names.at(-1)!.right).toBeLessThanOrEqual(width);
  }
});
