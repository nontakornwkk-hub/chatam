import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, openApp, test } from './fixtures';
import { startServer } from './server';

const SECRET = '0123456789abcdef0123456789abcdef';
const TOKEN = 'made-up-token-for-tests-only-0000000000000000000000';
const json = { 'content-type': 'application/json' };

/** LINE จำลอง เปิด Use webhook ได้จากเทสต์ */
async function fakeLine() {
  const state = { active: false, pushed: [] as string[] };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d: Buffer) => { body += d.toString(); }).on('end', () => {
      const path = req.url!;
      res.setHeader('content-type', 'application/json');
      if (req.headers.authorization !== `Bearer ${TOKEN}`) { res.statusCode = 401; return res.end('{}'); }
      if (path.endsWith('/push')) state.pushed.push((JSON.parse(body) as { messages: { text: string }[] }).messages[0]!.text);
      res.end(JSON.stringify({ basicId: '@123abc', displayName: 'ร้านทดลอง', success: true, active: state.active, type: 'limited', value: 300, totalUsage: 12 }));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return { state, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, stop: () => server.close() };
}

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
    await page.getByLabel('Channel secret').fill(SECRET);
    await page.getByLabel('Channel access token').fill(`${TOKEN}wrong`);
    await save.click();
    await expect(page.getByRole('alert')).toContainText('LINE ไม่รับ Channel access token นี้');
    await page.getByLabel('Channel access token').fill(TOKEN);
    await save.click();
    await expect(status).toHaveText('ใส่รหัสแล้ว แต่ยังใช้ไม่ได้');
    await expect(page.getByText('เหลืออีกขั้น')).toBeVisible();
    line.state.active = true;
    await page.getByRole('button', { name: 'ตรวจการเชื่อมต่อ' }).click();
    await expect(status).toHaveText('เชื่อมแล้ว · ร้านทดลอง');
    await expect(page.getByText('12 จาก 300')).toBeVisible();
    await expect(page.getByLabel('Channel secret')).toHaveValue('');
    await shot('line-on');
    const words = page.getByLabel('ข้อความตอนออกส่ง');
    await expect(words).toBeHidden();
    await page.getByText('ปรับข้อความถึงลูกค้า').click();
    await expect(words).toBeVisible();
    await shot('line-words');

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
