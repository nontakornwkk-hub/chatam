import { expect, openApp, test } from './fixtures';

// iPad Air 11 นิ้วแนวนอน เครื่องหลักของร้าน
test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });

test('sells on an iPad with the newest item in sight and no system keyboard', async ({ page, url }) => {
  await openApp(page, url);
  const menu = page.getByRole('button', { name: /^(ชา|กาแฟ|โกโก้|นม|เฟรนช์|ฟรายส์)/ });
  await expect(menu.first()).toBeVisible();
  const bill = page.getByRole('region', { name: 'บิลนี้' });
  for (let i = 0; i < 7; i += 1) {
    await page.getByRole('button', { name: /^ชาไทย/ }).first().tap();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('textbox', { name: 'หมายเหตุ' }).fill(`แก้ว ${i + 1}`);
    await sheet.getByRole('button', { name: /^เพิ่ม/ }).tap();
  }
  await expect(bill.getByText(/แก้ว 7/)).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: /^เงินสด/ }).tap();
  const pay = page.getByRole('dialog');
  await expect(pay.getByRole('textbox', { name: 'รับเงินมา (บาท)' })).toHaveAttribute('inputmode', 'none');
  const pad = pay.getByRole('group', { name: 'แป้นตัวเลข' });
  for (const key of ['4', '00', 'ลบ', '5']) await pad.getByRole('button', { name: key, exact: true }).tap();
  await expect(pay.getByText('ต้องทอน 90 บาท')).toBeVisible();
  await expect(pay.getByRole('button', { name: 'รับเงิน' })).toBeInViewport({ ratio: 1 });
  await pay.getByRole('button', { name: 'รับเงิน' }).tap();
  await expect(page.getByText('เงินทอน 90 บาท')).toBeVisible();
});
