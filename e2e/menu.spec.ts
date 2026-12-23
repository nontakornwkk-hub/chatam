import type { Order } from '../src/domain/order';
import { expect, openApp, test } from './fixtures';

test('a price change shows when selling and leaves the old bill alone', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'แก้ไข ชาไทย' }).click();
  await page.getByLabel('ราคา (บาท)').fill('49.50');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await expect(page.getByRole('button', { name: /^ชาไทย 49.50/ })).toBeVisible();
  const queue = (await (await page.request.post(`${url}/api/rpc/get_queue`, { headers: { 'content-type': 'application/json' }, data: {} })).json()) as Order[];
  expect(queue.map((o) => o.total)).toEqual([4500]);
});

test('sold out is one tap, for drinks and options', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('switch', { name: 'มีขาย ชาไทย' }).click();
  await expect(page.getByRole('switch', { name: 'มีขาย ชาไทย' })).not.toBeChecked();
  await page.getByRole('button', { name: 'ตัวเลือก' }).click();
  await page.getByRole('switch', { name: 'มีขาย ไข่มุก' }).click();
  await expect(page.getByRole('switch', { name: 'มีขาย ไข่มุก' })).not.toBeChecked();
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await expect(page.getByRole('button', { name: /^ชาไทย.*หมด/ })).toBeDisabled();
  await page.getByRole('button', { name: /^โกโก้/ }).click();
  await expect(page.getByRole('checkbox', { name: /^ไข่มุก.*หมด/ })).toBeDisabled();
});

test('adds a drink with a photo, then hides it', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'เพิ่มสินค้า' }).click();
  await page.getByLabel('ชื่อสินค้า').fill('ชาพีช');
  await page.getByLabel('ราคา (บาท)').fill('45');
  const png = await page.screenshot();
  await page.getByLabel('รูป (ไม่บังคับ)').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('checkbox', { name: 'ความหวาน' }).check();
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  const tile = page.getByRole('button', { name: /^ชาพีช 45/ });
  await expect(tile).toBeVisible();
  await expect.poll(() => tile.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'แก้ไข ชาพีช' }).click();
  await page.getByRole('button', { name: 'เลิกขาย' }).click();
  await expect(page.getByRole('button', { name: 'แก้ไข ชาพีช' })).toHaveCount(0);
});

test('settings are saved and the main device can move', async ({ page, url, browser }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await expect(page.getByText('เครื่องนี้เป็นเครื่องหลัก')).toBeVisible();
  await page.getByLabel('ชื่อร้าน').fill('ชาตาม');
  await page.getByLabel('หมายเลขพร้อมเพย์').fill('123');
  await page.getByRole('button', { name: 'บันทึกการตั้งค่า' }).click();
  await expect(page.getByText('หมายเลขพร้อมเพย์ไม่ถูกต้อง')).toBeVisible();
  await page.getByLabel('หมายเลขพร้อมเพย์').fill('089-999-9999');
  await page.getByRole('button', { name: 'บันทึกการตั้งค่า' }).click();
  await expect(page.getByText('บันทึกแล้ว')).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await openApp(other, url);
  await other.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await expect(other.getByLabel('ชื่อร้าน')).toHaveValue('ชาตาม');
  await other.getByRole('button', { name: 'ตั้งเครื่องนี้เป็นเครื่องหลัก' }).click();
  await expect(other.getByText('เครื่องนี้เป็นเครื่องหลัก')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ตั้งเครื่องนี้เป็นเครื่องหลัก' })).toBeVisible();
});

test('signing out always asks, and says when bills are unsent', async ({ page, url, context }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
  await expect(page.getByRole('dialog')).toContainText('ขายไม่ได้จนกว่าจะเข้าสู่ระบบ');
  await page.getByRole('button', { name: 'ยกเลิก' }).click();
  await context.route('**/api/rpc/apply_op', (r) => r.fulfill({ status: 409, json: { code: 'TOTAL_MISMATCH' } }));
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await expect(page.getByText('ส่งไม่ผ่าน 1 รายการ')).toBeVisible();
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
  await expect(page.getByText(/มี 1 รายการที่ยังไม่ส่ง/)).toBeVisible();
});

test('signing out offline is not possible, so the shop can keep selling', async ({ page, url, context }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await context.setOffline(true);
  await expect(page.getByRole('button', { name: 'ออกจากระบบ' })).toBeDisabled();
  await expect(page.getByText('ต้องต่ออินเทอร์เน็ตก่อนออกจากระบบ')).toBeVisible();
});
