import type { Page } from '@playwright/test';
import { expect, openApp, test } from './fixtures';

async function sellTo(page: Page, phone: string, action: string, name?: string) {
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click();
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: 'อีกชิ้น ชาไทย' }).click();
  await page.getByRole('button', { name: 'เลือกสมาชิก' }).click();
  await expect(page.getByLabel('เบอร์โทรลูกค้า')).toBeFocused();
  await page.keyboard.type(phone);
  await page.keyboard.press('Enter');
  if (name) await page.getByLabel(/ชื่อเล่น/).fill(name);
  await page.getByRole('button', { name: action }).click();
}
async function payCash(page: Page) {
  await page.getByRole('button', { name: /^เงินสด/ }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
}

test('a customer joins, collects, redeems, and gets points back on a refund', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'สมาชิกและแต้ม' }).click();
  await page.getByLabel('แลกครั้งละ (แต้ม)').fill('5');
  await page.getByLabel('ลดให้ (บาท)').fill('20');
  await expect(page.getByText('ซื้อครบ 50 บาท ได้ลด 20 บาท')).toBeVisible();
  await page.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' }).click();
  await expect(page.getByText('บันทึกแล้ว', { exact: true })).toBeVisible();

  await sellTo(page, '081-234-5678', 'สมัครและใช้ในบิลนี้', 'เมย์');
  await payCash(page);
  await expect(page.getByText('เมย์ ได้ 9 แต้ม รวม 9 แต้ม')).toBeVisible();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();

  await sellTo(page, '0812345678', 'ใช้สมาชิกนี้');
  await page.getByRole('button', { name: 'ใช้ 5 แต้ม ลด 20' }).click();
  await expect(page.getByTestId('cart-total')).toHaveText('70');
  await payCash(page);
  await expect(page.getByText('เมย์ ได้ 7 แต้ม รวม 11 แต้ม')).toBeVisible();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();

  await page.getByRole('tab', { name: 'สมาชิก' }).click();
  await expect(page.getByRole('button', { name: 'ดู เมย์ 11 แต้ม' })).toBeVisible();
  await page.getByRole('tab', { name: 'คิว' }).click();
  await page.getByRole('button', { name: 'ยกเลิก A002' }).click();
  await page.getByRole('radio', { name: 'กดผิด' }).check();
  await page.getByRole('button', { name: 'ยืนยันยกเลิกบิล' }).click();
  await expect(page.getByRole('article', { name: 'คิว A002' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'สมาชิก' }).click();
  await page.getByRole('button', { name: 'ดู เมย์ 9 แต้ม' }).click();
  await expect(page.getByText('ยกเลิกแล้ว ไม่นับแต้ม')).toBeVisible();
  await page.getByRole('tab', { name: 'ยอดขาย' }).click();
  await expect(page.getByRole('group', { name: 'สมัครใหม่' })).toContainText('1 คน');
  await expect(page.getByRole('group', { name: 'ยอดจากสมาชิก' })).toContainText('90');
});

test('adds, finds and deletes a member', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'สมาชิก' }).click();
  for (const [phone, name] of [['0812345678', 'เมย์'], ['0899999999', 'บอย']] as const) {
    await page.getByRole('button', { name: 'เพิ่มสมาชิก' }).click();
    await page.getByLabel('เบอร์โทร').fill(phone);
    await page.getByLabel('ชื่อเล่น').fill(name);
    await page.getByRole('button', { name: 'บันทึก' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.getByLabel('ค้นหาสมาชิก').fill('9999');
  await expect(page.getByRole('button', { name: /^ดู/ })).toHaveCount(1);
  await page.getByRole('button', { name: /^ดู บอย/ }).click();
  await page.getByRole('button', { name: 'แก้ไข', exact: true }).click();
  await page.getByLabel('เบอร์โทร').fill('0812345678');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByText('เบอร์นี้เป็นของสมาชิกคนอื่นแล้ว')).toBeVisible();
  await page.getByRole('button', { name: 'ลบสมาชิก' }).click();
  await page.getByRole('button', { name: 'ยืนยันลบสมาชิก' }).click();
  await expect(page.getByText('ไม่พบสมาชิกที่ค้นหา')).toBeVisible();
  await page.getByLabel('ค้นหาสมาชิก').fill('');
  await expect(page.getByRole('button', { name: /^ดู/ })).toHaveCount(1);
  // จอมือถือ ข้อมูลเปิดทับรายชื่อ และหายไปเองเมื่อคนนั้นถูกลบ
  await page.setViewportSize({ width: 390, height: 844 });
  const detail = page.getByRole('region', { name: 'ข้อมูลสมาชิก' });
  await expect(detail).toBeHidden();
  await page.getByRole('button', { name: /^ดู เมย์/ }).click();
  await expect(detail).toContainText('081-234-5678');
  await detail.getByRole('button', { name: 'กลับ' }).click();
  await expect(detail).toBeHidden();
  await page.getByRole('button', { name: /^ดู เมย์/ }).click();
  await detail.getByRole('button', { name: 'แก้ไข' }).click();
  await page.getByRole('button', { name: 'ลบสมาชิก' }).click();
  await page.getByRole('button', { name: 'ยืนยันลบสมาชิก' }).click();
  await expect(page.getByText('ยังไม่มีสมาชิก')).toBeVisible();
});
