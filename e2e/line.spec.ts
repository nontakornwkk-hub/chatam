import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { expect, openApp, test } from './fixtures';
import { startServer } from './server';

const SECRET = '0123456789abcdef0123456789abcdef';
const TOKEN = 'made-up-token-for-tests-only-0000000000000000000000';
const json = { 'content-type': 'application/json' };

/** LINE จำลอง เปิด Use webhook ได้จากเทสต์ */
async function fakeLine() {
  const state = { active: false, pushed: [] as string[], nonce: '', cancel: false };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d: Buffer) => { body += d.toString(); }).on('end', () => {
      const path = req.url!;
      const { pathname, searchParams: q } = new URL(path, 'http://x');
      // หน้าอนุญาตของ LINE กดอนุญาตให้ทันที
      if (pathname === '/oauth2/v2.1/authorize') {
        state.nonce = q.get('nonce')!;
        res.writeHead(302, { location: `${q.get('redirect_uri')}?${state.cancel ? 'error=ACCESS_DENIED' : 'code=c'}&state=${q.get('state')}` });
        return res.end();
      }
      res.setHeader('content-type', 'application/json');
      if (pathname.startsWith('/oauth2/')) return res.end(JSON.stringify({ id_token: 'signed', sub: 'U1', nonce: state.nonce, name: 'เมย์ ใจดี', picture: 'https://pic.example/customer' }));
      if (req.headers.authorization !== `Bearer ${TOKEN}`) { res.statusCode = 401; return res.end('{}'); }
      if (path.endsWith('/push')) state.pushed.push((JSON.parse(body) as { messages: { text: string }[] }).messages[0]!.text);
      res.end(JSON.stringify({ basicId: '@123abc', displayName: 'ร้านทดลอง', pictureUrl: 'https://pic.example/shop', success: true, active: state.active, type: 'limited', value: 300, totalUsage: 12 }));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { state, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, stop: () => server.close() };
}

/** รูปโปรไฟล์จำลอง สีต่างกันจึงแยกในภาพได้ */
const pictures = (page: Page) => page.route('https://pic.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${r.request().url().endsWith('shop') ? '#f28a3c' : '#5b8def'}"/><circle cx="48" cy="38" r="16" fill="#fff"/><path d="M16 96a32 32 0 0 1 64 0z" fill="#fff"/></svg>` }));

test('a customer signs in with LINE, sees their picture, and gets the points of their old membership', async ({ browser }, info) => {
  const line = await fakeLine();
  line.state.active = true;
  const server = await startServer({ signedIn: true, lineUrl: line.url });
  const { url } = server;
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'th-TH' })).newPage();
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'th-TH' })).newPage();
    const errors: string[] = [];
    for (const p of [page, phone]) { p.on('pageerror', (e) => errors.push(e.message)); await pictures(p); }
    const shot = (name: string, p = page) => p.screenshot({ path: info.outputPath(`${name}.png`) });
    await openApp(page, url);
    const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
    await rpc('save_catalog', { entity: 'table', row: { id: 't1', name: '1', kind: 'camp', seats: 4, sort: 0 } });
    await rpc('save_catalog', { entity: 'product', row: { id: 'water', categoryId: 'milk', name: 'น้ำเปล่า', price: 5000, soldOut: false, imageId: null, sort: 9, optionGroupIds: [] } });
    await rpc('save_member', { id: 'm1', phone: '0812345678', name: 'พี่เมย์' });
    const [{ code }] = await rpc<[{ code: string }]>('table_links');
    await phone.goto(`${url}/t/${code}`);
    await expect(phone.getByRole('button', { name: /^น้ำเปล่า/ })).toBeVisible();
    await expect(phone.getByRole('link', { name: /ด้วย LINE/ })).toHaveCount(0);

    await page.getByRole('tab', { name: 'ตั้งค่า', exact: true }).click();
    await page.getByRole('navigation', { name: 'หมวดตั้งค่า' }).getByRole('button', { name: 'LINE' }).click();
    await page.getByLabel('Channel secret', { exact: true }).fill(SECRET);
    await page.getByLabel('Channel access token').fill(TOKEN);
    await page.getByLabel('Channel ID (LINE Login)').fill('1234567890');
    await page.getByLabel('Channel secret (LINE Login)').fill('f'.repeat(32));
    await page.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' }).click();
    await expect(page.getByRole('status', { name: 'สถานะ LINE', exact: true })).toHaveText('เชื่อมแล้ว');
    await expect(page.getByRole('heading', { name: 'ร้านทดลอง' })).toBeVisible();
    await expect(page.getByRole('status', { name: 'สถานะลูกค้าล็อกอินด้วย LINE' })).toHaveText('รอลองล็อกอิน');
    await expect(page.getByText(`${url}/api/shop/login/back`)).toBeVisible();
    await page.getByRole('status', { name: 'สถานะ LINE', exact: true }).scrollIntoViewIfNeeded();
    await shot('settings');
    await page.getByText('ตั้งค่า LINE Login ยังไง').click();
    await page.getByText('Developing').scrollIntoViewIfNeeded();
    await shot('settings-login');

    await phone.reload();
    await expect(phone.getByRole('link', { name: /สะสมแต้มด้วย LINE/ })).toBeVisible();
    await shot('phone-offer', phone);
    line.state.cancel = true;
    await phone.getByRole('link', { name: /สะสมแต้มด้วย LINE/ }).click();
    await expect(phone.getByRole('alert')).toContainText('ยังไม่ได้เข้าสู่ระบบ');
    expect(phone.url()).toBe(`${url}/t/${code}`);
    line.state.cancel = false;
    await phone.getByRole('link', { name: /สะสมแต้มด้วย LINE/ }).click();
    const account = phone.getByRole('dialog', { name: 'บัญชีของคุณ' });
    await expect(account.getByText('เมย์ ใจดี')).toBeVisible();
    await shot('phone-new', phone);
    await account.getByLabel('เบอร์โทรของคุณ').fill('081-234-5678');
    await account.getByRole('button', { name: 'เริ่มสะสมแต้ม' }).click();
    await expect(account.getByRole('status')).toContainText('รอร้านยืนยัน');
    await expect(account.getByLabel('ใส่ผิด เปลี่ยนเบอร์')).toHaveValue('');
    await shot('phone-waiting', phone);
    await account.getByRole('button', { name: 'ปิด' }).click();

    await phone.getByRole('button', { name: /^น้ำเปล่า/ }).click();
    await phone.getByRole('button', { name: /^ดูตะกร้า/ }).click();
    await phone.getByRole('radio', { name: /^เงินสด/ }).check();
    await phone.getByRole('button', { name: /^สั่งเลย/ }).click();
    await expect(phone.getByText('จะแจ้งทาง LINE เมื่อทำเสร็จ')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /รอรับเงินสด/ }).click();
    await expect(page.getByRole('dialog').getByText('เมย์ ใจดี')).toBeVisible();
    await shot('owner-order');
    await page.getByRole('button', { name: 'รับเงินสดแล้ว' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('tab', { name: 'สมาชิก', exact: true }).click();
    const claims = page.getByRole('region', { name: 'รอยืนยัน LINE' });
    await expect(claims).toContainText('พี่เมย์');
    await shot('owner-claim');
    await claims.getByRole('button', { name: 'ใช่ ผูกเลย' }).click();
    await expect(claims).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'ข้อมูลสมาชิก' }).getByText('เมย์ ใจดี')).toBeVisible();
    await shot('owner-member');
    await page.setViewportSize({ width: 390, height: 844 });
    await shot('owner-member-390');

    await phone.reload();
    const mine = phone.getByRole('button', { name: 'บัญชี LINE เมย์ ใจดี' });
    await expect(mine).toContainText(/[1-9]\d*แต้ม$/);
    await shot('phone-member', phone);
    await mine.click();
    await shot('phone-account', phone);
    await phone.setViewportSize({ width: 320, height: 640 });
    expect(await phone.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await account.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(phone.getByRole('link', { name: /สะสมแต้มด้วย LINE/ })).toBeVisible();
    await shot('phone-320', phone);
    expect(errors).toEqual([]);
  } finally {
    await server.stop();
    line.stop();
  }
});

test('connects LINE from the settings page and tells a table customer the food is done', async ({ browser }, info) => {
  const line = await fakeLine();
  const server = await startServer({ signedIn: true, lineUrl: line.url });
  const { url } = server;
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'th-TH' })).newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = (name: string, p = page) => p.screenshot({ path: info.outputPath(`${name}.png`) });
    await openApp(page, url);
    await page.getByRole('tab', { name: 'ตั้งค่า', exact: true }).click();
    const nav = page.getByRole('navigation', { name: 'หมวดตั้งค่า' });
    await nav.getByRole('button', { name: 'LINE' }).click();
    await expect(page.getByText('ปรับข้อความถึงลูกค้า')).toHaveCount(0);
    await shot('line-empty');
    const [save, status] = [page.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' }), page.getByRole('status', { name: 'สถานะ LINE' })];
    await page.getByLabel('Channel secret', { exact: true }).fill(SECRET);
    await page.getByLabel('Channel access token').fill(`${TOKEN}wrong`);
    await save.click();
    await expect(page.getByRole('alert')).toContainText('LINE ไม่รับ Channel access token นี้');
    await page.getByLabel('Channel access token').fill(TOKEN);
    await save.click();
    await expect(status).toHaveText('ใส่รหัสแล้ว แต่ยังใช้ไม่ได้');
    await expect(page.getByText('เหลืออีกขั้น')).toBeVisible();
    line.state.active = true;
    await page.getByRole('button', { name: 'ตรวจการเชื่อมต่อ' }).click();
    await expect(status).toHaveText('เชื่อมแล้ว');
    await expect(page.getByText('12 จาก 300')).toBeVisible();
    // รหัสที่ใส่แล้วพับเป็นแถว เปิดเปลี่ยนได้โดยไม่เห็นของเดิม
    await expect(page.getByLabel('Channel secret', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'เปลี่ยน Channel secret', exact: true }).click();
    await expect(page.getByLabel('Channel secret', { exact: true })).toBeFocused();
    await expect(page.getByLabel('Channel secret', { exact: true })).toHaveValue('');
    await shot('line-on');
    const words = page.getByLabel('ข้อความตอนออกส่ง');
    await expect(words).toBeHidden();
    await page.getByText('ปรับข้อความถึงลูกค้า').click();
    await expect(words).toBeVisible();
    await page.getByLabel('ข้อความตอนทำเสร็จ').scrollIntoViewIfNeeded();
    await words.fill('ออกจากร้านแล้ว รอรับได้เลย');
    await expect(page.getByText(/บิล A012ออกจากร้านแล้ว รอรับได้เลย/)).toBeVisible();
    await shot('line-words');
    await words.fill('ออกจากร้านแล้ว กำลังไปส่งให้คุณ');
    await expect(page.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' })).toBeDisabled();

    const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
    await rpc('save_catalog', { entity: 'table', row: { id: 't1', name: '1', kind: 'camp', seats: 4, sort: 0 } });
    await rpc('save_catalog', { entity: 'product', row: { id: 'water', categoryId: 'milk', name: 'น้ำเปล่า', price: 1000, soldOut: false, imageId: null, sort: 9, optionGroupIds: [] } });
    const [{ code }] = await rpc<[{ code: string }]>('table_links');
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'th-TH' })).newPage();
    await phone.goto(`${url}/t/${code}`);
    await phone.getByRole('button', { name: /^น้ำเปล่า/ }).click();
    await phone.getByRole('button', { name: /^ดูตะกร้า/ }).click();
    await phone.getByRole('radio', { name: /^เงินสด/ }).check();
    await phone.getByRole('button', { name: /^สั่งเลย/ }).click();
    const ask = phone.getByRole('link', { name: 'รับแจ้งเตือนทาง LINE' });
    const chat = new URL((await ask.getAttribute('href'))!);
    expect(chat.pathname).toBe('/R/oaMessage/%40123abc/');
    await shot('customer-ask', phone);

    const send = (text: string) => {
      const body = JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source: { userId: 'U1' }, message: { type: 'text', text } }] });
      return page.request.post(`${url}/api/shop/line`, { headers: { ...json, 'x-line-signature': createHmac('sha256', SECRET).update(body).digest('base64') }, data: body });
    };
    expect((await send(decodeURIComponent(chat.search.slice(1)))).status()).toBe(200);
    await expect(phone.getByText('จะแจ้งทาง LINE เมื่อทำเสร็จ')).toBeVisible({ timeout: 15_000 });
    await shot('customer-on', phone);

    const orders = await rpc<{ id: string }[]>('list_table_orders');
    await rpc('accept_table_order', { id: orders[0]!.id, payMethod: 'cash', deviceId: 'd1' });
    await rpc('apply_op', { op: { opId: 'done-1', at: new Date().toISOString(), kind: 'set_status', orderId: orders[0]!.id, status: 'done' } });
    await expect.poll(() => line.state.pushed.length).toBe(1);
    expect(line.state.pushed[0]).toContain('ทำเสร็จแล้ว');

    await nav.getByRole('button', { name: 'เสียง' }).click();
    await page.getByRole('switch', { name: 'ปิดเสียงช่วงเวลาที่กำหนด' }).click();
    await shot('sound');
    for (const [w, h] of [[390, 844], [820, 1180]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await nav.getByRole('button', { name: 'เสียง' }).click();
      await shot(`sound-${w}`);
      await nav.getByRole('button', { name: 'LINE' }).click();
      await shot(`line-${w}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    }
    await page.getByRole('button', { name: 'ตัดการเชื่อมต่อ' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'ตัดการเชื่อมต่อ' }).click();
    await expect(status).toHaveText('ยังไม่ได้เชื่อม');
    expect(errors).toEqual([]);
  } finally {
    await server.stop();
    line.stop();
  }
});
