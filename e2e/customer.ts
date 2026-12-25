import { expect, type Page } from '@playwright/test';

export const json = { 'content-type': 'application/json' };
export const PHONE = { viewport: { width: 390, height: 844 }, locale: 'th-TH' };
const shots = process.env.SHOTS;
/** เก็บภาพเมื่อสั่ง SHOTS=โฟลเดอร์ */
export async function snap(page: Page, name: string) {
  if (!shots) return;
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));
  await page.screenshot({ path: `${shots}/${name}.png` });
}
/** หน้าลูกค้าต้องไม่ล้นจอที่แคบที่สุด */
export async function narrow(page: Page, name: string) {
  await snap(page, name);
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => [...document.querySelectorAll('main')].every((m) => m.scrollWidth <= m.clientWidth))).toBe(true);
  await snap(page, `${name}-320`);
  await page.setViewportSize(PHONE.viewport);
}
/** คีย์บอร์ดใช้แทนการเลื่อนได้ */
export async function slide(page: Page, name: string) {
  const button = page.getByRole('button', { name, exact: true });
  await expect(button).toBeEnabled();
  await button.press('Enter');
}
export const slipPhoto = async (page: Page) => ({ name: 'slip.png', mimeType: 'image/png', buffer: await page.screenshot() });
