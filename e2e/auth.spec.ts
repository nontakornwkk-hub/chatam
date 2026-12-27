import type { Page } from '@playwright/test';
import { expect, openApp, test } from './fixtures';

test('the owner sees every tab', async ({ page, url }) => {
  await openApp(page, url);
  await expect(page.getByRole('tab')).toHaveText(['ขาย', 'คิว', 'โต๊ะ', 'จัดส่ง', 'เมนู', 'สมาชิก', 'ยอดขาย', 'ตั้งค่า']);
});

/** ที่อยู่ที่หน้าเว็บพยายามเปิด โดยไม่ออกจากเครื่องทดสอบ */
async function nextPage(page: Page, click: () => Promise<void>) {
  await page.route(/\/(auth|cdn-cgi)\//, (r) => r.fulfill({ status: 204 }));
  const [request] = await Promise.all([page.waitForRequest(/\/(auth|cdn-cgi)\//), click()]);
  return new URL(request.url());
}
async function cloudflarePage(page: Page, click: () => Promise<void>) {
  await page.route(/\/cdn-cgi\//, (r) => r.fulfill({ status: 204 }));
  const [request] = await Promise.all([page.waitForRequest(/\/cdn-cgi\//), click()]);
  return new URL(request.url());
}
/** Cloudflare Access พาไปหน้าล็อกอินของตัวเองก่อนถึงเซิร์ฟเวอร์ */
const behindAccess = (page: Page) => page.route('**/api/**', (r) => r.fulfill({ status: 302, headers: { location: 'https://login.example.test/' } }));
const shots = process.env.SHOTS;
async function look(page: Page, name: string) {
  for (const [size, width, height] of [['wide', 1440, 900], ['phone', 390, 844], ['small', 320, 568]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/login-${name}-${size}.png` });
  }
}

test('signing out comes back to the shop, and the device forgets the shop', async ({ page, url }) => {
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await page.getByRole('button', { name: 'อุปกรณ์' }).click();
  await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
  // ล็อกอินของ Cloudflare อยู่ข้างหน้า จึงต้องออกจากที่นั่นด้วย
  await page.route('**/auth/leave', (r) => r.fulfill({ json: { access: true } }));
  const to = await cloudflarePage(page, () => page.getByRole('button', { name: 'ยืนยันออก' }).click());
  expect(to.pathname).toBe('/cdn-cgi/access/logout');
  expect(to.searchParams.get('returnTo')).toBe(`${url}/`);
});

test('a device that knows the shop can go back after the wrong account', async ({ page, url }) => {
  await openApp(page, url);
  await page.goto(`${url}/?denied=1`);
  await expect(page.getByRole('heading', { name: 'บัญชีนี้เข้าร้านไม่ได้' })).toBeVisible();
  await page.getByRole('button', { name: 'กลับไปที่ร้าน' }).click();
  await expect(page.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();
});

test.describe('without a login', () => {
  test.use({ signedIn: false });
  test('a new device sees only the sign-in button', async ({ page, url }) => {
    await behindAccess(page);
    await page.goto(url);
    const button = page.getByRole('button', { name: 'ไปหน้าเข้าร้าน' });
    await expect(button).toBeInViewport();
    await expect(page.getByText('Google')).toHaveCount(0);
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByText('ชาไทย')).toHaveCount(0);
    await look(page, 'start');
    await expect(button).toBeInViewport();
    expect((await nextPage(page, () => button.click())).pathname).toBe('/auth/start');
  });

  test('the wrong account is told so, and can pick another', async ({ page, url }) => {
    await page.goto(`${url}/?denied=1&kid=x&original_url=y`);
    const button = page.getByRole('button', { name: 'เลือกบัญชีอื่น' });
    await expect(button).toBeVisible();
    await expect(page).toHaveURL(`${url}/`);
    await expect(page.getByRole('button', { name: 'กลับไปที่ร้าน' })).toHaveCount(0);
    await expect(page.getByText('Google')).toHaveCount(0);
    await look(page, 'denied');
    const to = await nextPage(page, () => button.click());
    expect(to.pathname).toBe('/cdn-cgi/access/logout');
    expect(to.searchParams.get('returnTo')).toBe(`${url}/auth/start`);
    await page.reload();
    await expect(page.getByLabel('รหัสร้าน')).toBeVisible();
  });

  test('a first visit without the shop reachable says why', async ({ page, url }) => {
    await page.route('**/api/**', (r) => r.abort());
    await page.goto(url);
    await expect(page.getByRole('heading', { name: 'ต่อเน็ตไม่ได้' })).toBeVisible();
    await page.unroute('**/api/**');
    await page.getByRole('button', { name: 'ลองใหม่' }).click();
    await expect(page.getByLabel('รหัสร้าน')).toBeVisible();
  });
});
