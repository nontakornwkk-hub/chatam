import type { Page } from '@playwright/test';
import { expect, openApp, test } from './fixtures';

/** รอบส่งขึ้นกับเวลาจริง จึงล็อกนาฬิกาของหน้าเว็บไว้ช่วงเช้าของวันนี้ */
async function morning(page: Page) {
  const day = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
  await page.clock.install({ time: new Date(`${day}T09:00:00+07:00`) });
}
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true }).click();
async function setTimes(page: Page, ...times: string[]) {
  await tab(page, 'จัดส่ง');
  await page.getByRole('button', { name: 'ตั้งเวลาส่ง' }).click();
  for (const t of times) {
    await page.getByLabel('เวลาออกส่งที่จะเพิ่ม').fill(t);
    await page.getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  }
  await page.getByLabel('ค่าส่งปกติ').fill('20');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('button', { name: `รอบ ${times[0]} รับออเดอร์ ไม่มีออเดอร์` })).toBeVisible();
}
async function sell(page: Page, name: string) {
  await tab(page, 'ขาย');
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: 'จัดส่ง', exact: true }).click();
  await page.getByLabel('ชื่อลูกค้า').fill(name);
  await page.getByLabel('เบอร์โทร').fill('081-234-5678');
  await page.getByLabel('ที่อยู่และจุดสังเกต').fill(`บ้าน${name} ซอย 1`);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByTestId('cart-total')).toHaveText('65');
  await expect(page.getByRole('button', { name: 'เงินสด' })).toBeDisabled();
  await page.getByRole('button', { name: 'พร้อมเพย์' }).click();
  await expect(page.getByRole('img', { name: 'QR พร้อมเพย์ 65 บาท' })).toBeVisible();
  await page.getByRole('button', { name: 'ได้รับเงินแล้ว' }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();
}

test('runs a round from taking orders to coming back', async ({ page, url, context }) => {
  await morning(page);
  await openApp(page, url);
  await setTimes(page, '10:00', '11:30');
  await sell(page, 'เมย์');
  await sell(page, 'นัท');
  await tab(page, 'จัดส่ง');
  const panel = page.getByRole('region', { name: 'จุดส่งของรอบ' });
  await expect(panel.getByRole('button', { name: 'ออกส่ง' })).toBeDisabled();
  await panel.getByRole('button', { name: 'เลื่อน A002 ขึ้น' }).click();
  await expect(panel.getByRole('article').first()).toHaveAccessibleName('จุดส่ง A002');
  await expect(panel.getByRole('link', { name: 'นำทางไป A001' })).toHaveAttribute('href', /google\.com\/maps/);
  await tab(page, 'คิว');
  await expect(page.getByRole('article', { name: 'คิว A001' })).toContainText('ออก 10:00');
  for (const no of ['A001', 'A002']) await page.getByRole('button', { name: `เสร็จ ${no}` }).click();
  await tab(page, 'จัดส่ง');
  await panel.getByRole('button', { name: 'ออกส่ง' }).click();
  await expect(panel.getByRole('button', { name: 'กลับถึงร้าน' })).toBeDisabled();

  // เน็ตหลุดระหว่างทาง ผลต้องไม่หาย
  await context.setOffline(true);
  await panel.getByRole('button', { name: 'ส่งแล้ว A002' }).click();
  await panel.getByRole('button', { name: 'ส่งไม่ได้ A001' }).click();
  await page.getByText('โทรไม่ติด').click();
  await page.getByRole('button', { name: 'บันทึกว่าส่งไม่ได้' }).click();
  await expect(panel.getByText('ส่งไม่ได้: โทรไม่ติด')).toBeVisible();
  await context.setOffline(false);
  await page.clock.runFor(20_000);
  await panel.getByRole('button', { name: 'กลับถึงร้าน' }).click();
  // แผงขวาไปรอบถัดไปเอง รอบเดิมยังเปิดดูได้
  await expect(panel.getByRole('heading', { name: 'รอบ 11:30' })).toBeVisible();
  await page.getByRole('button', { name: 'รอบ 10:00 กลับแล้ว ส่งแล้ว 1/2' }).click();
  await expect(panel.getByText(/^กลับถึงร้าน \d/)).toBeVisible();

  await page.getByRole('region', { name: 'ปัญหาการส่ง' }).getByRole('button', { name: 'ย้ายรอบ A001' }).click();
  await page.getByRole('radio', { name: /^11:30/ }).click();
  await expect(page.getByRole('region', { name: 'ปัญหาการส่ง' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^รอบ 11:30 .*ทำเสร็จ 1\/1/ })).toBeVisible();
  await page.reload();
  await tab(page, 'จัดส่ง');
  await expect(page.getByRole('button', { name: 'รอบ 10:00 กลับแล้ว ส่งแล้ว 1/1' })).toBeVisible();
});

test('a phone opens the stops full screen and adds a round for today', async ({ page, url }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await morning(page);
  await openApp(page, url);
  await setTimes(page, '10:00');
  const panel = page.getByRole('region', { name: 'จุดส่งของรอบ' });
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'เพิ่มรอบวันนี้' }).click();
  await page.getByLabel('เวลาออกของรอบใหม่').fill('12:15');
  await page.getByRole('button', { name: 'เพิ่มรอบ', exact: true }).click();
  await page.getByRole('button', { name: /^รอบ 12:15/ }).click();
  await panel.getByRole('button', { name: 'ลบรอบนี้' }).click();
  await expect(page.getByRole('button', { name: /^รอบ 12:15/ })).toHaveCount(0);
});
