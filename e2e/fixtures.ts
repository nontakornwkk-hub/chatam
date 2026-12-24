import { test as base, expect, type Page } from '@playwright/test';
import { startServer } from './server';

/** ทุกเทสต์ได้เซิร์ฟเวอร์และฐานข้อมูลของตัวเอง */
export const test = base.extend<{ signedIn: boolean; url: string }>({
  signedIn: [true, { option: true }],
  url: async ({ signedIn }, use) => {
    const server = await startServer({ signedIn });
    await use(server.url);
    await server.stop();
  },
});
export { expect };

export async function openApp(page: Page, url: string) {
  await page.goto(url);
  await expect(page.getByRole('tab', { name: 'ขาย', exact: true })).toBeVisible();
}
