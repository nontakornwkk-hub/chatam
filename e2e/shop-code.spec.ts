import type { Browser, Page } from '@playwright/test';
import { expect, openApp, test } from './fixtures';

const CODE = '483029';
const shots = process.env.SHOTS;
async function look(page: Page, name: string) {
  for (const [size, width, height] of [['ipad', 1180, 820], ['phone', 390, 844], ['small', 320, 568]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/code-${name}-${size}.png` });
  }
}
async function openDevice(page: Page) {
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'อุปกรณ์' }).click();
}
async function setCode(page: Page, code = CODE) {
  await openDevice(page);
  await page.getByRole('button', { name: /^(ตั้ง|เปลี่ยน)รหัสร้าน$/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('รหัสใหม่', { exact: true }).fill(code);
  await dialog.getByLabel('ใส่รหัสใหม่อีกครั้ง').fill(code);
  await dialog.getByRole('button', { name: 'บันทึกรหัส' }).click();
  await expect(dialog).toHaveCount(0);
}
/** ที่อยู่นี้คือเซิร์ฟเวอร์เดียวกัน แต่ไม่ได้สิทธิ์เจ้าของของเครื่องทดลอง */
const outside = (url: string) => url.replace('127.0.0.1', 'shop.localhost');
const newDevice = async (browser: Browser) => (await browser.newContext()).newPage();
async function enter(page: Page, code = CODE) {
  for (const n of code) await page.getByRole('button', { name: n, exact: true }).click();
  await page.getByRole('button', { name: 'ตกลง' }).click();
}

test('the owner sets a code, and a new device goes in with it and stays in', async ({ page, url, browser }) => {
  await openApp(page, url);
  await setCode(page);
  await expect(page.getByRole('region', { name: 'รหัสร้าน' })).toContainText('ตั้งรหัสแล้ว');
  if (shots) await page.screenshot({ path: `${shots}/code-settings.png` });

  const other = await newDevice(browser);
  await other.goto(outside(url));
  await expect(other.getByLabel('รหัสร้าน')).toBeFocused();
  await expect(other.getByRole('tab')).toHaveCount(0);
  await look(other, 'start');
  await enter(other, '594130');
  await expect(other.getByRole('alert')).toHaveText('รหัสไม่ถูกต้อง');
  await look(other, 'wrong');
  await enter(other);
  await expect(other.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();
  await other.reload();
  await expect(other.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();
  await expect(other.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' })).toHaveCount(0);
});

test('a device that was signed out from elsewhere asks for the code, and goes on after it', async ({ page, url, browser }) => {
  await openApp(page, url);
  await setCode(page);
  const other = await newDevice(browser);
  await other.goto(outside(url));
  await enter(other);
  await expect(other.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'ออกจากระบบเครื่องอื่นทั้งหมด' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'ออกทุกเครื่องอื่น' }).click();
  await expect(page.getByRole('region', { name: 'รหัสร้าน' }).getByRole('status', { name: 'ผลการออกจากระบบ' })).toHaveText('เครื่องอื่นออกจากระบบแล้ว');

  await other.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' }).click();
  await expect(other.getByLabel('รหัสร้าน')).toBeVisible();
  await other.getByRole('button', { name: 'กลับไปที่ร้าน' }).click();
  await expect(other.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();
  await other.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' }).click();
  await enter(other);
  await expect(other.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();
  await expect(other.getByRole('button', { name: 'เข้าสู่ระบบอีกครั้ง' })).toHaveCount(0);
});

test('signing out of a device that used the code asks for it again', async ({ page, url, browser }) => {
  await openApp(page, url);
  await setCode(page);
  const other = await newDevice(browser);
  await other.goto(outside(url));
  await enter(other);
  await openDevice(other);
  await other.getByRole('button', { name: 'ออกจากระบบ', exact: true }).click();
  await other.getByRole('button', { name: 'ยืนยันออก' }).click();
  await expect(other.getByLabel('รหัสร้าน')).toBeVisible();
  await expect(other.getByRole('tab')).toHaveCount(0);
});

test('the number pad corrects mistakes, takes a keyboard, and fits the screen', async ({ page, url, browser }) => {
  await openApp(page, url);
  await setCode(page);
  const other = await newDevice(browser);
  await other.setViewportSize({ width: 1180, height: 820 });
  await other.goto(outside(url));
  const code = other.getByLabel('รหัสร้าน');
  await expect(code).toHaveAttribute('inputmode', 'none'); // แป้นของ iPad ต้องไม่เด้งมาบังแป้นในหน้า
  for (const n of ['4', '8', '9']) await other.getByRole('button', { name: n, exact: true }).click();
  await other.getByRole('button', { name: 'ลบตัวท้าย' }).click();
  await expect(code).toHaveValue('48');
  await other.keyboard.type('30x');
  await expect(code).toHaveValue('4830');
  for (const [width, height] of [[1180, 820], [820, 1180], [390, 844], [390, 664], [320, 568]] as const) {
    await other.setViewportSize({ width, height });
    for (const name of ['1', '0', 'ลบตัวท้าย', 'ตกลง']) await expect(other.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
  await other.keyboard.type('29');
  await other.keyboard.press('Enter');
  await expect(other.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();
});

test('a code with letters from before the number pad can still be typed', async ({ url, browser }) => {
  const other = await newDevice(browser);
  await other.goto(outside(url));
  await other.getByRole('button', { name: 'รหัสของฉันมีตัวอักษร' }).click();
  const code = other.getByLabel('รหัสร้าน');
  await expect(code).toBeFocused();
  await other.keyboard.type('fries and tea');
  await expect(code).toHaveValue('fries and tea');
  await expect(other.getByRole('button', { name: '1', exact: true })).toHaveCount(0);
});

test('five wrong codes lock the page for a while', async ({ page, url, browser }) => {
  await openApp(page, url);
  await setCode(page);
  const other = await newDevice(browser);
  await other.goto(outside(url));
  for (let i = 0; i < 5; i += 1) {
    await enter(other, `59413${i}`);
    await expect(other.getByRole('alert')).toHaveText('รหัสไม่ถูกต้อง');
    await expect(other.getByLabel('รหัสร้าน')).toHaveValue('');
  }
  await enter(other);
  await expect(other.getByRole('alert')).toContainText('รอ 15 นาที');
});

test('a weak or mistyped code is not saved', async ({ page, url }) => {
  await openApp(page, url);
  await openDevice(page);
  await expect(page.getByRole('region', { name: 'รหัสร้าน' })).toContainText('ยังไม่ได้ตั้ง');
  await page.getByRole('button', { name: 'ตั้งรหัสร้าน' }).click();
  const dialog = page.getByRole('dialog');
  const [code, again] = [dialog.getByLabel('รหัสใหม่', { exact: true }), dialog.getByLabel('ใส่รหัสใหม่อีกครั้ง')];
  const save = dialog.getByRole('button', { name: 'บันทึกรหัส' });
  await code.fill('123456');
  await again.fill('123456');
  await save.click();
  await expect(dialog).toContainText('เดาง่าย');
  await code.fill(CODE);
  await save.click();
  await expect(dialog).toContainText('สองช่องไม่ตรงกัน');
  if (shots) await page.screenshot({ path: `${shots}/code-dialog.png` });
  await again.fill(CODE);
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'รหัสร้าน' })).toContainText('ตั้งรหัสแล้ว');
});
