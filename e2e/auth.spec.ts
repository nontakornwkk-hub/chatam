import { expect, openApp, test } from './fixtures';

test('the owner sees every tab', async ({ page, url }) => {
  await openApp(page, url);
  await expect(page.getByRole('tab')).toHaveText(['ขาย', 'คิว', 'โต๊ะ', 'จัดส่ง', 'เมนู', 'สมาชิก', 'ยอดขาย', 'ตั้งค่า']);
});

test.describe('without a login', () => {
  test.use({ signedIn: false });
  test('a new device sees only the sign-in button', async ({ page, url }) => {
    await page.goto(url);
    await expect(page.getByRole('button', { name: 'เข้าสู่ระบบ' })).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByText('ชาไทย')).toHaveCount(0);
  });
});
