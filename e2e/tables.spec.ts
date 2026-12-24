import type { Bootstrap } from '../src/domain/api';
import type { Order } from '../src/domain/order';
import { expect, openApp, test } from './fixtures';

const json = { 'content-type': 'application/json' };
const TABLES = [['camp', 6], ['cafe', 4], ['square', 4], ['bar', 3], ['picnic', 6]].map(([kind, seats], i) => ({ id: `t${i + 1}`, name: String(i + 1), kind, seats, sort: i }));

test('sets up tables, then serves an order to one, even offline', async ({ page, url, context }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await page.getByRole('button', { name: 'จัดโต๊ะ' }).click();
  const view = page.getByRole('dialog');
  await expect(view.locator('canvas')).toBeVisible({ timeout: 15_000 });
  for (const kind of [/^แคมป์ปิ้ง/, /^กลมคาเฟ่/]) {
    await view.getByRole('button', { name: 'เพิ่มโต๊ะ' }).click();
    await view.getByRole('button', { name: kind }).click();
    await view.getByRole('button', { name: 'บันทึก' }).click();
  }
  await view.getByRole('button', { name: 'จัดเสร็จแล้ว' }).click();
  await expect(page.getByText('2 โต๊ะ · กำลังทำ 0')).toBeVisible();

  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await context.setOffline(true);
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: 'ทานที่ร้าน' }).click();
  await view.locator('canvas').waitFor();
  await view.locator('[data-chip]', { hasText: 'โต๊ะ 2' }).click(); // แตะป้ายบนภาพ 3 มิติ
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await context.setOffline(false);
  await expect.poll(async () => ((await (await page.request.post(`${url}/api/rpc/get_queue`, { headers: json, data: {} })).json()) as Order[]).map((o) => o.table?.name)).toEqual(['2']);
  await page.getByRole('tab', { name: 'คิว' }).click();
  await expect(page.getByRole('button', { name: 'โต๊ะ 2 แตะเพื่อเปลี่ยน' })).toBeVisible();
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await page.getByRole('button', { name: 'โต๊ะ 2 กำลังทำ' }).click();
  await expect(page.locator('main canvas')).toBeVisible();
  await page.getByRole('button', { name: /^เสร็จ/ }).click();
  await expect(page.getByText('ไม่มีของที่รอทำ')).toBeVisible();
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
