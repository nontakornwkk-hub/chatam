import type { Page } from '@playwright/test';
import { expect, openApp, test } from './fixtures';

async function addThai(page: Page) {
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
}
const status = (page: Page) => page.getByRole('dialog').getByRole('status');

test('takes cash from the keyboard alone, and Enter never presses the last button again', async ({ page, url }) => {
  await openApp(page, url);
  await addThai(page);
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.keyboard.type('19');
  await page.keyboard.press('Backspace');
  await expect(status(page)).toHaveText('ยังขาดอีก฿44.00');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'ชำระเงิน' })).toBeVisible();
  // แตะที่ว่างแล้วพิมพ์ต่อได้
  await page.getByText('ยอดที่ต้องจ่าย').click();
  await page.keyboard.type('0.5');
  await expect(status(page)).toHaveText('ยังขาดอีก฿34.50');
  await page.getByRole('button', { name: '+50', exact: true }).click();
  await expect(status(page)).toHaveText('เงินทอน฿15.50');
  await page.keyboard.press('Enter');
  await expect(page.getByText('เงินทอน 15.50 บาท')).toBeVisible();
});

test('splits a bill between cash and PromptPay, and says how to refund it', async ({ page, url }) => {
  await openApp(page, url);
  await addThai(page);
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: '+20', exact: true }).click();
  await page.getByRole('button', { name: 'เงินสด + พร้อมเพย์' }).click();
  await expect(status(page)).toHaveText('ส่วนที่จ่ายพร้อมเพย์฿25.00');
  await expect(page.getByRole('img', { name: 'QR พร้อมเพย์ 25 บาท' })).toBeVisible();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
  await page.getByRole('tab', { name: 'ยอดขาย' }).click();
  await expect(page.getByRole('group', { name: 'เงินสด' })).toContainText('20');
  await expect(page.getByRole('group', { name: 'พร้อมเพย์' })).toContainText('25');
  await expect(page.getByRole('group', { name: 'บิลที่ขาย' })).toContainText('1');
  await page.getByRole('tab', { name: 'คิว' }).click();
  await page.getByRole('button', { name: 'ยกเลิก A001' }).click();
  await expect(page.getByText(/คืนเงินสด 20 บาท และอีก 25 บาท ต้องโอนคืน/)).toBeVisible();
});

test('sells on credit to a member, then takes part of it back', async ({ page, url }) => {
  await page.request.post(`${url}/api/rpc/save_member`, { data: { id: 'm1', phone: '0812345678', name: 'เมย์' } });
  await openApp(page, url);
  await addThai(page);
  await page.getByRole('button', { name: 'เลือกสมาชิก' }).click();
  await page.getByRole('button', { name: /^ใช้ เมย์/ }).click();
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'ติดหนี้ เมย์' }).click();
  await expect(page.getByText(/รวมบิลนี้ค้าง ฿45.00/)).toBeVisible();
  await page.getByRole('button', { name: /^บันทึกติดหนี้/ }).click();
  await expect(page.getByText(/บันทึกหนี้ 45 บาทของ เมย์/)).toBeVisible();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();

  await page.getByRole('tab', { name: 'สมาชิก' }).click();
  await page.getByRole('button', { name: /^ติดหนี้ 1 คน/ }).click();
  const debt = page.getByRole('region', { name: 'ติดหนี้' });
  await expect(debt).toContainText('฿45.00');
  await debt.getByRole('button', { name: 'รับชำระหนี้' }).click();
  await page.getByRole('button', { name: 'จ่ายบางส่วน' }).click();
  await page.getByLabel('ลูกค้าจ่ายครั้งนี้กี่บาท').fill('30');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.keyboard.press('Enter');
  await expect(debt).toContainText('฿15.00');
  await page.getByRole('tab', { name: 'ยอดขาย' }).click();
  await expect(page.getByRole('group', { name: 'ยอดสุทธิ' })).toContainText('45');
  await expect(page.getByRole('group', { name: 'ติดหนี้' })).toContainText('45');
  await expect(page.getByRole('group', { name: 'รับชำระหนี้' })).toContainText('30');

  await page.getByRole('tab', { name: 'สมาชิก' }).click();
  await debt.getByRole('button', { name: 'ยกเลิกรับชำระ 30 บาท' }).click();
  await page.getByRole('button', { name: 'ยกเลิกรายการ' }).click();
  await expect(debt).toContainText('฿45.00');
});

test('collects a table bill with part cash and part PromptPay', async ({ page, url }) => {
  const order = {
    id: 'o1', queueNo: 'A001', source: 'counter', service: 'dine_in', note: '', subtotal: 9000, discount: 0, total: 9000, payMethod: 'cash', received: null, unpaid: true, member: null, table: { id: 't1', name: '1' },
    lines: [{ id: 'l1', productId: 'p1', name: 'ชาไทย', unitPrice: 4500, qty: 2, note: '', options: [] }],
  };
  const sent = await page.request.post(`${url}/api/rpc/apply_op`, { data: { op: { opId: 'x1', at: new Date().toISOString(), kind: 'create_order', order, deviceId: 'd1' } } });
  expect(sent.ok()).toBe(true);
  await page.setViewportSize({ width: 1180, height: 820 });
  await openApp(page, url);
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await page.getByRole('button', { name: /^รับเงิน/ }).first().click();
  const pay = page.getByRole('dialog');
  await expect(pay.getByText('ชาไทย x2')).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/settle.png` });
  await pay.getByRole('button', { name: 'เงินสด + พร้อมเพย์' }).click();
  await page.keyboard.type('40');
  await expect(pay.getByRole('img', { name: 'QR พร้อมเพย์ 50 บาท' })).toBeVisible();
  await pay.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await expect(pay).toHaveCount(0);
  await page.getByRole('tab', { name: 'ยอดขาย' }).click();
  await expect(page.getByRole('group', { name: 'เงินสด' })).toContainText('40');
  await expect(page.getByRole('group', { name: 'พร้อมเพย์' })).toContainText('50');
});

for (const [width, height] of [[1366, 850], [1180, 820], [820, 1180], [390, 844], [320, 568]] as const)
  test(`keeps the total to pay and the confirm button in sight at ${width}x${height}`, async ({ page, url }) => {
    await page.setViewportSize({ width, height });
    await openApp(page, url);
    await addThai(page);
    if (width < 768) await page.getByRole('button', { name: /^ดูบิล/ }).click();
    await page.getByRole('button', { name: /^เงินสด/ }).click();
    const pay = page.getByRole('dialog');
    await expect(pay.getByRole('group', { name: 'ยอดที่ต้องจ่าย' })).toBeInViewport({ ratio: 1 });
    await expect(pay.getByRole('button', { name: /^ยืนยันรับเงิน/ })).toBeInViewport({ ratio: 1 });
    expect(await pay.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (width >= 768) expect(await pay.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await pay.getByRole('button', { name: '+20', exact: true }).click();
    await pay.getByRole('button', { name: 'เงินสด + พร้อมเพย์' }).click();
    const qr = pay.getByRole('img', { name: 'QR พร้อมเพย์ 25 บาท' });
    await expect(qr).toBeVisible();
    if (width >= 768) {
      await expect(qr).toBeInViewport({ ratio: 1 });
      expect(await pay.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    }
    await expect(pay.getByRole('button', { name: /^ยืนยันรับเงิน/ })).toBeInViewport({ ratio: 1 });
  });
