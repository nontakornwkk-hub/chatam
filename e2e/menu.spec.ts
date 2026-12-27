import type { Order } from '../src/domain/order';
import { expect, openApp, test } from './fixtures';

test('a price change shows when selling and leaves the old bill alone', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'แก้ไข ชาไทย' }).click();
  await page.getByLabel('ราคา').fill('49.50');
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
  await page.getByRole('button', { name: 'เริ่มจากว่างๆ' }).click();
  await page.getByLabel('ชื่อสินค้า').fill('ชาพีช');
  await page.getByLabel('ราคา').fill('45');
  const png = await page.screenshot();
  await page.getByLabel('รูปสินค้า').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: png });
  await expect.poll(() => page.getByRole('dialog').locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'เพิ่มตัวเลือก' }).click();
  await page.getByRole('button', { name: 'เพิ่ม ความหวาน' }).click();
  await page.getByRole('button', { name: 'เสร็จ' }).click();
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  const tile = page.getByRole('button', { name: /^ชาพีช 45/ });
  await expect(tile).toBeVisible();
  await expect.poll(() => tile.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'แก้ไข ชาพีช' }).click();
  await expect(page.getByRole('dialog').locator('img')).toBeVisible();
  await page.getByRole('button', { name: 'เลิกขาย' }).click();
  await page.getByRole('button', { name: 'ยืนยันเลิกขาย' }).click();
  await expect(page.getByRole('button', { name: 'แก้ไข ชาพีช' })).toHaveCount(0);
});

test('a choice made in the product form can be sold at once', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'แก้ไข ชาไทย' }).click();
  await page.getByRole('button', { name: 'เพิ่มตัวเลือก' }).click();
  const form = page.getByRole('dialog', { name: 'สร้างตัวเลือกใหม่' });
  await form.getByLabel('ชื่อ', { exact: true }).fill('ขนาดแก้ว');
  await form.getByLabel('ตัวเลือกที่ 1', { exact: true }).fill('ปกติ');
  await form.getByLabel('ตัวเลือกที่ 2', { exact: true }).fill('ใหญ่');
  await form.getByLabel('คิดเงินเพิ่มที่ 2').fill('10');
  await form.getByRole('radio', { name: 'ต้องเลือก' }).check();
  await form.getByRole('button', { name: 'บันทึก' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'แก้ไข ขนาดแก้ว' })).toBeVisible();
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await expect(page.getByRole('radio', { name: 'ปกติ', exact: true })).toBeChecked();
  await page.getByRole('radio', { name: /^ใหญ่/ }).check();
  await expect(page.getByRole('button', { name: 'เพิ่ม 55' })).toBeVisible();
});

test('toppings without a limit can all go on one bill, for one product only', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'แก้ไข ชาไทย' }).click();
  await page.getByRole('button', { name: 'แก้ไข ท็อปปิ้ง' }).click();
  await page.getByRole('radio', { name: 'ไม่จำกัด' }).check();
  await page.getByRole('dialog', { name: 'แก้ไขตัวเลือก' }).getByRole('button', { name: 'บันทึก' }).click();
  await page.getByRole('button', { name: 'แก้เฉพาะเมนูนี้' }).click();
  await expect(page.getByRole('button', { name: 'แก้ไข ท็อปปิ้ง (ชาไทย)' })).toBeVisible();
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await expect(page.getByText('เลือกได้ไม่จำกัด')).toBeVisible();
  for (const name of ['ไข่มุก', 'เยลลี่', 'พุดดิ้ง', 'ครีมชีส']) await page.getByRole('checkbox', { name }).check();
  await expect(page.getByRole('button', { name: 'เพิ่ม 100' })).toBeVisible();
  await page.getByRole('button', { name: 'ปิด' }).click();
  await page.getByRole('button', { name: /^โกโก้/ }).click();
  await expect(page.getByText('เลือกได้ 3 อย่าง')).toBeVisible();
  await page.getByRole('button', { name: 'ปิด' }).click();
  // แก้ทุกเมนู และเอาตัวเลือกออก
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'แก้ไข โกโก้' }).click();
  await page.getByRole('button', { name: 'แก้ไข ท็อปปิ้ง' }).click();
  const form = page.getByRole('dialog', { name: 'แก้ไขตัวเลือก' });
  await expect(form.getByLabel('ตัวเลือกที่ 1', { exact: true })).toHaveValue('ไข่มุก');
  await form.getByRole('button', { name: 'เอาตัวเลือกที่ 1 ออก' }).click();
  await form.getByRole('button', { name: 'บันทึก' }).click();
  await page.getByRole('button', { name: 'แก้ทุกเมนู' }).click();
  await expect(form).toHaveCount(0);
  await page.getByRole('button', { name: 'ปิด' }).click(); // กลุ่มบันทึกแล้ว ฟอร์มสินค้าไม่มีอะไรค้าง
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await page.getByRole('button', { name: /^โกโก้/ }).click();
  await expect(page.getByRole('checkbox', { name: 'เยลลี่' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'ไข่มุก' })).toHaveCount(0);
});

test('settings are saved and the main device can move', async ({ page, url, browser }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'อุปกรณ์' }).click();
  await expect(page.getByText('เครื่องนี้เป็นเครื่องหลัก')).toBeVisible();
  const save = page.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' });
  await page.getByRole('button', { name: 'ร้าน', exact: true }).click();
  await page.getByLabel('ชื่อร้าน').fill('ชาตาม');
  await page.getByLabel('เบอร์ร้าน').fill('02-123-4567');
  await page.getByRole('button', { name: 'ชำระเงิน' }).click();
  await page.getByLabel('หมายเลขพร้อมเพย์').fill('123');
  await page.getByRole('button', { name: 'รอบส่ง' }).click();
  await page.getByLabel('เวลาออกส่งที่จะเพิ่ม').fill('11:30'); // ลืมกดเพิ่ม ก็ต้องนับ
  await save.click();
  await expect(page.getByRole('alert')).toContainText('ยังไม่ได้บันทึก');
  await page.getByLabel('หมายเลขพร้อมเพย์').fill('089-999-9999');
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click(); // สลับแท็บแล้วสิ่งที่พิมพ์ต้องอยู่
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await save.click();
  await expect(page.getByText('บันทึกแล้ว', { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  const other = await (await browser.newContext()).newPage();
  await openApp(other, url);
  await other.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await expect(other.getByLabel('ชื่อร้าน')).toHaveValue('ชาตาม');
  await expect(other.getByLabel('เบอร์ร้าน')).toHaveValue('02-123-4567');
  await other.getByRole('button', { name: 'รอบส่ง' }).click();
  await expect(other.getByRole('button', { name: 'ลบรอบ 11:30' })).toBeVisible();
  await other.getByRole('button', { name: 'อุปกรณ์' }).click();
  await other.getByRole('button', { name: 'ตั้งเครื่องนี้เป็นเครื่องหลัก' }).click();
  await expect(other.getByText('เครื่องนี้เป็นเครื่องหลัก')).toBeVisible();
  await page.getByRole('button', { name: 'อุปกรณ์' }).click();
  await expect(page.getByRole('button', { name: 'ตั้งเครื่องนี้เป็นเครื่องหลัก' })).toBeVisible();
});

test('signing out always asks, and says when bills are unsent', async ({ page, url, context }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'อุปกรณ์' }).click();
  await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
  await expect(page.getByRole('dialog')).toContainText('ขายไม่ได้จนกว่าจะเข้าสู่ระบบ');
  await page.getByRole('dialog').getByRole('button', { name: 'ยกเลิก' }).click();
  await context.route('**/api/rpc/apply_op', (r) => r.fulfill({ status: 409, json: { code: 'TOTAL_MISMATCH' } }));
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await expect(page.getByText('ส่งไม่ผ่าน 1 รายการ')).toBeVisible();
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'อุปกรณ์' }).click();
  await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
  await expect(page.getByText(/มี 1 รายการที่ยังไม่ส่ง/)).toBeVisible();
});

test('signing out offline is not possible, so the shop can keep selling', async ({ page, url, context }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'อุปกรณ์' }).click();
  await context.setOffline(true);
  await expect(page.getByRole('button', { name: 'ออกจากระบบ' })).toBeDisabled();
  await expect(page.getByText('ต้องต่ออินเทอร์เน็ตก่อนออกจากระบบ')).toBeVisible();
});

test('a new menu copied from another sells with the same choices', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'เมนู' }).click();
  await page.getByRole('button', { name: 'เพิ่มสินค้า' }).click();
  await page.getByRole('button', { name: 'เหมือนเมนูที่มีอยู่' }).click();
  await page.getByRole('button', { name: 'ใช้แบบ ชาไทย' }).first().click();
  await expect(page.getByLabel('ราคา')).toHaveValue('45');
  await page.getByLabel('ชื่อสินค้า').fill('ชานมใหม่');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await page.getByRole('button', { name: /^ชานมใหม่ 45/ }).click();
  await expect(page.getByRole('group', { name: /ท็อปปิ้ง/ })).toBeVisible();
});
