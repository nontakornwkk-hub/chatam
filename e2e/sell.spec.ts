import type { Order } from '../src/domain/order';
import { expect, openApp, test } from './fixtures';

const json = { 'content-type': 'application/json' };

test('sells a default drink for exact cash in five taps', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await expect(page.getByText('ใบเสร็จรับเงิน')).toBeVisible();
  await expect.poll(async () => {
    const queue = (await (await page.request.post(`${url}/api/rpc/get_queue`, { headers: json, data: {} })).json()) as Order[];
    return queue.map((o) => [o.queueNo, o.total, o.lines[0]!.options.map((x) => x.name).join()]);
  }).toEqual([['A001', 4500, 'หวาน 100%,น้ำแข็งปกติ']]);
});

test('adds a topping and gives change from 100 baht', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('checkbox', { name: /^ไข่มุก/ }).check();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: '+100', exact: true }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await expect(page.getByText('เงินทอน 45 บาท')).toBeVisible();
});

test('shows a PromptPay code and waits for the owner to confirm', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('button', { name: /^โกโก้/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: /^พร้อมเพย์/ }).click();
  await expect(page.getByRole('img', { name: 'QR พร้อมเพย์ 50 บาท' })).toBeVisible();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await expect(page.getByText('ใบเสร็จรับเงิน')).toBeVisible();
});

test('a held bill survives a reload', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('button', { name: /^ลาเต้/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: 'พักบิล', exact: true }).click();
  await expect(page.getByText('แตะเมนูเพื่อเริ่มขาย')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /^บิลที่พักไว้/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /ลาเต้ x1/ }).click();
  await expect(page.getByTestId('cart-total')).toHaveText('55');
});
