import type { Page } from '@playwright/test';
import { expect, openApp, test } from './fixtures';

async function sell(page: Page, drink: RegExp) {
  await page.getByRole('button', { name: drink }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
}

test('two devices share one queue', async ({ page, url, browser }) => {
  await openApp(page, url);
  const other = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await openApp(other, url);
  await sell(page, /^ชาไทย/);
  await other.getByRole('tab', { name: 'คิว' }).click();
  await expect(other.getByRole('article', { name: 'คิว A001' })).toBeVisible({ timeout: 5000 });
  await other.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await expect(other.getByRole('article')).toHaveCount(0);
  await sell(other, /^โกโก้/);
  await page.getByRole('tab', { name: 'คิว' }).click();
  await expect(page.getByRole('article', { name: 'คิว B001' })).toBeVisible({ timeout: 5000 });
  await other.getByRole('tab', { name: 'คิว' }).click();
  await other.getByRole('button', { name: 'เสร็จ A001' }).click();
  await expect(page.getByRole('article', { name: 'คิว A001' })).toHaveCount(0, { timeout: 5000 });
  await expect(other.getByRole('article', { name: 'คิว A001' })).toHaveCount(0);
});

test('catches up after losing the connection', async ({ page, url, browser }) => {
  await openApp(page, url);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const other = await context.newPage();
  await openApp(other, url);
  await other.getByRole('tab', { name: 'คิว' }).click();
  await context.setOffline(true);
  await expect(other.getByText(/ขาดการเชื่อมต่อ/)).toBeVisible();
  await sell(page, /^ชาไทย/);
  await context.setOffline(false);
  await expect(other.getByRole('article', { name: 'คิว A001' })).toBeVisible();
  await expect(other.getByText(/ขาดการเชื่อมต่อ/)).toHaveCount(0);
});

test('a finished bill can be reopened, shown and cancelled from the day list', async ({ page, url }) => {
  await openApp(page, url);
  await sell(page, /^ชาไทย/);
  await page.getByRole('tab', { name: 'คิว' }).click();
  await page.getByRole('button', { name: 'เสร็จ A001' }).click();
  await page.getByRole('button', { name: 'บิลวันนี้' }).click();
  const row = page.getByRole('button', { name: /^ดูบิล A001/ });
  const detail = page.getByRole('region', { name: 'รายละเอียดบิล' });
  await expect(row).toContainText('เสร็จแล้ว');
  await expect(detail).toContainText('ใบเสร็จรับเงิน');
  await detail.getByRole('button', { name: 'กลับเข้าคิว' }).click();
  await expect(row).toContainText('รอทำ');
  // จอมือถือ ใบเสร็จเปิดทับรายการเมื่อแตะ และกลับมาที่รายการได้
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(detail).toBeHidden();
  await row.click();
  await expect(detail).toContainText('ใบเสร็จรับเงิน');
  await detail.getByRole('button', { name: 'กลับ', exact: true }).click();
  await expect(detail).toBeHidden();
  await row.click();
  await detail.getByRole('button', { name: 'ยกเลิกบิล' }).click();
  await page.getByRole('radio', { name: 'กดผิด' }).check();
  await page.getByRole('button', { name: 'ยืนยันยกเลิกบิล' }).click();
  await detail.getByRole('button', { name: 'กลับ', exact: true }).click();
  await expect(row).toContainText('ยกเลิกแล้ว');
});
