import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expect, openApp, test } from './fixtures';

async function sell(page: Page, drink: RegExp, method: 'เงินสด' | 'พร้อมเพย์', topping?: RegExp) {
  await page.getByRole('button', { name: drink }).click();
  if (topping) await page.getByRole('checkbox', { name: topping }).check();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: method }).click();
  if (method === 'เงินสด') await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: method === 'เงินสด' ? /^ยืนยันรับเงิน/ : 'ได้รับเงินแล้ว' }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
}

test('shows sales after a cancelled bill, and exports them', async ({ page, url }) => {
  await openApp(page, url);
  await sell(page, /^ชาไทย/, 'เงินสด', /^ไข่มุก/);
  await sell(page, /^ชาไทย/, 'พร้อมเพย์');
  await page.getByRole('tab', { name: 'คิว' }).click();
  await page.getByRole('button', { name: 'ยกเลิก A002' }).click();
  await page.getByRole('radio', { name: 'กดผิด' }).check();
  await page.getByRole('button', { name: 'ยืนยันยกเลิกบิล' }).click();
  await expect(page.getByRole('article', { name: 'คิว A002' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'ยอดขาย' }).click();
  const figure = (name: string) => page.getByRole('group', { name, exact: true });
  await expect(figure('ยอดสุทธิ')).toContainText('55');
  await expect(figure('เงินสด')).toContainText('55');
  await expect(figure('พร้อมเพย์')).toContainText('0');
  await expect(figure('คืนเงิน')).toContainText('45');
  await expect(page.getByRole('row', { name: /ชาไทย x1 55/ })).toBeVisible();
  // หัวตารางที่ซ่อนไว้เคยดันให้ทั้งหน้าเลื่อนเลยเมนูล่าง
  await page.setViewportSize({ width: 390, height: 500 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 720 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'ดาวน์โหลด CSV' }).click()]);
  expect(await readFile(await download.path(), 'utf8')).toContain('ยอดสุทธิ,55.00');
  await page.getByRole('button', { name: 'เมื่อวาน' }).click();
  await expect(figure('ยอดสุทธิ')).toContainText('0');
  await expect(page.getByText('ไม่มียอดขายในช่วงนี้')).toBeVisible();
});

test('says what is missing while offline', async ({ page, url, context }) => {
  await openApp(page, url);
  await context.setOffline(true);
  await sell(page, /^ชาไทย/, 'เงินสด');
  await page.getByRole('tab', { name: 'ยอดขาย' }).click();
  await expect(page.getByText('ต้องต่ออินเทอร์เน็ตเพื่อดูยอดขาย')).toBeVisible();
  await expect(page.getByText('ยังไม่รวม 1 บิลที่รอส่ง')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('group', { name: 'ยอดสุทธิ', exact: true })).toContainText('45');
  await expect(page.getByText(/ยังไม่รวม/)).toHaveCount(0);
});
