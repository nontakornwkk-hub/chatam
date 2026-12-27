import type { Bootstrap } from '../src/domain/api';
import type { Order } from '../src/domain/order';
import { expect, openApp, test } from './fixtures';

const json = { 'content-type': 'application/json' };
const TABLES = [['camp', 6], ['cafe', 4], ['square', 4], ['bar', 3], ['picnic', 6]].map(([kind, seats], i) => ({ id: `t${i + 1}`, name: String(i + 1), kind, seats, sort: i }));

test('sets up tables, then serves an order to one, even offline', async ({ page, url, context }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await expect(page.locator('main canvas')).toBeVisible({ timeout: 15_000 });
  for (const kind of [/^แคมป์ปิ้ง/, /^กลมคาเฟ่/]) {
    await page.getByRole('button', { name: 'เพิ่มโต๊ะ' }).click();
    await page.getByRole('button', { name: kind }).click();
    await page.getByRole('button', { name: 'ดูทุกโต๊ะ' }).click();
  }
  await expect(page.getByText('2 โต๊ะ · กำลังทำ 0')).toBeVisible();

  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await context.setOffline(true);
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: 'ทานที่ร้าน' }).click();
  const view = page.getByRole('dialog');
  await view.locator('canvas').waitFor();
  await view.locator('[data-chip]', { hasText: 'โต๊ะ 2' }).click(); // แตะป้ายบนภาพ 3 มิติ
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await context.setOffline(false);
  await expect.poll(async () => ((await (await page.request.post(`${url}/api/rpc/get_queue`, { headers: json, data: {} })).json()) as Order[]).map((o) => o.table?.name)).toEqual(['2']);
  await page.getByRole('tab', { name: 'คิว' }).click();
  await expect(page.getByRole('button', { name: 'โต๊ะ 2 แตะเพื่อเปลี่ยน' })).toBeVisible();
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await page.getByRole('button', { name: 'โต๊ะ 2 กำลังทำ' }).click();
  await expect(page.locator('main canvas')).toBeVisible();
  await page.getByRole('button', { name: /^เสร็จ/ }).click();
  await expect(page.getByRole('button', { name: 'ลบโต๊ะ' })).toBeVisible();
});

test('picks a table by tapping the 3D model', async ({ page, url }) => {
  for (const row of TABLES.slice(0, 1)) await page.request.post(`${url}/api/rpc/save_catalog`, { headers: json, data: { entity: 'table', row } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openApp(page, url);
  await page.getByRole('button', { name: 'ทานที่ร้าน' }).click();
  const chip = page.locator('[data-chip="t1"]');
  await expect(page.locator('dialog canvas')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await chip.boundingBox())?.y ?? 0).toBeGreaterThan(60);
  const box = (await chip.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height + 60);
  await expect(page.getByRole('button', { name: 'โต๊ะ 1' })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
  expect(((await (await page.request.post(`${url}/api/rpc/get_bootstrap`, { headers: json, data: {} })).json()) as Bootstrap).tables).toHaveLength(1);
});

test('drags a table to a new place and finds it there after a reload', async ({ page, url }) => {
  const saved = async () => ((await (await page.request.post(`${url}/api/rpc/get_bootstrap`, { headers: json, data: {} })).json()) as Bootstrap).tables!;
  for (const row of TABLES.slice(0, 2)) await page.request.post(`${url}/api/rpc/save_catalog`, { headers: json, data: { entity: 'table', row } });
  await openApp(page, url);
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  const chip = page.locator('[data-chip="t1"]');
  await expect(page.locator('main canvas')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await chip.boundingBox())?.x ?? 0).toBeGreaterThan(150);
  const at = async () => { const b = (await chip.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const from = await at();
  // จับที่ตัวโต๊ะใต้ป้าย แล้วลากลงมาด้านหน้าร้าน
  await page.mouse.move(from.x, from.y + 60);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + 130, { steps: 6 });
  await page.mouse.move(from.x + 40, from.y + 200, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await saved()).map((t) => typeof t.z)).toEqual(['number', 'number']);
  const [one, two] = await saved();
  expect(one!.z! - two!.z!).toBeGreaterThan(1.5);
  await expect(page.getByRole('heading', { name: 'โต๊ะในร้าน' })).toBeVisible(); // ลากแล้วไม่นับเป็นการแตะเลือก

  // ลากที่ป้ายชื่อก็ได้
  await page.waitForTimeout(1300);
  const again = await at();
  await page.mouse.move(again.x, again.y);
  await page.mouse.down();
  await page.mouse.move(again.x + 60, again.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await saved())[0]!.x! - one!.x!).toBeGreaterThan(0.5);
  await expect(page.getByRole('heading', { name: 'โต๊ะในร้าน' })).toBeVisible();
  const place = await at();
  await page.reload();
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await expect(page.locator('main canvas')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => { const p = await at(); return Math.abs(p.x - place.x) < 25 && Math.abs(p.y - place.y) < 25; }).toBe(true);
});
