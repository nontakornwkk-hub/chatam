import type { Order } from '../src/domain/order';
import { expect, openApp, test } from './fixtures';

const json = { 'content-type': 'application/json' };
const PHONE = { viewport: { width: 390, height: 844 }, locale: 'th-TH' };
const shots = process.env.SHOTS;

test('a customer scans, pays by PromptPay, and sees the queue number', async ({ page, url, browser }) => {
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  for (const [i, kind] of ['camp', 'cafe'].entries()) await rpc('save_catalog', { entity: 'table', row: { id: `t${i + 1}`, name: String(i + 1), kind, seats: 4, sort: i } });
  await rpc('save_settings', { shopName: 'ChaTam', promptpayId: '0812345678', dayCutoff: '04:00', warnMin: 5, lateMin: 10 });
  await openApp(page, url);
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await page.getByRole('button', { name: 'QR ให้ลูกค้าสั่ง' }).click();
  await page.getByRole('button', { name: 'โต๊ะ 2', exact: true }).last().click();
  await expect(page.getByRole('img', { name: 'QR โต๊ะ 2' })).toBeVisible();
  const link = (await page.getByRole('link', { name: 'ดูหน้าลูกค้า' }).getAttribute('href'))!;
  if (shots) await page.screenshot({ path: `${shots}/qr-dialog.png` });
  await page.getByRole('button', { name: 'ปิด', exact: true }).click();

  const phone = await (await browser.newContext(PHONE)).newPage();
  const errors: string[] = [];
  phone.on('pageerror', (e) => errors.push(e.message));
  await phone.goto(link);
  await expect(phone.getByText('โต๊ะ 2')).toBeVisible();
  if (shots) await phone.screenshot({ path: `${shots}/qr-menu.png` });
  await phone.getByRole('button', { name: /^ชาไทย/ }).click();
  await phone.getByRole('button', { name: /^เพิ่ม/ }).click();
  await phone.reload(); // ตะกร้าต้องไม่หาย
  await phone.getByRole('button', { name: /^ดูตะกร้า 1 ชิ้น/ }).click();
  if (shots) await phone.screenshot({ path: `${shots}/qr-cart.png` });
  await phone.getByRole('button', { name: /^สั่งเลย/ }).click();
  await expect(phone.getByRole('img', { name: /^QR พร้อมเพย์/ })).toBeVisible();
  if (shots) await phone.screenshot({ path: `${shots}/qr-pay.png` });
  await expect(page.getByRole('button', { name: /โต๊ะ 2.*รอลูกค้าโอน/ })).toBeVisible();
  expect(await rpc<Order[]>('get_queue')).toEqual([]);
  await phone.getByRole('button', { name: 'โอนแล้ว แจ้งร้าน' }).click();
  await expect(phone.getByText('ร้านกำลังเช็กเงิน')).toBeVisible();

  await page.getByRole('tab', { name: 'ขาย', exact: true }).click(); // แถบแจ้งอยู่ทุกแท็บ
  const alert = page.getByRole('button', { name: /โต๊ะ 2.*แจ้งว่าโอนแล้ว/ });
  await expect(alert).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/qr-strip.png` });
  await alert.click();
  if (shots) await page.screenshot({ path: `${shots}/qr-review.png` });
  await page.getByRole('button', { name: 'ได้รับเงินแล้ว' }).click();
  await expect(alert).toBeHidden();
  await expect(phone.getByText('B001')).toBeVisible({ timeout: 10_000 });
  if (shots) await phone.screenshot({ path: `${shots}/qr-making.png` });
  await page.getByRole('tab', { name: 'คิว' }).click();
  await expect(page.getByText('B001').first()).toBeVisible();
  await page.getByRole('button', { name: /^เสร็จ/ }).first().click();
  await expect(phone.getByText('เสร็จแล้ว')).toBeVisible({ timeout: 10_000 });
  expect(errors).toEqual([]);
});

test('a customer pays cash, changes their mind, or finds an old QR', async ({ page, url, browser }) => {
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  await rpc('save_catalog', { entity: 'table', row: { id: 't1', name: '1', kind: 'camp', seats: 4, sort: 0 } });
  await rpc('save_settings', { shopName: 'ChaTam', promptpayId: '', dayCutoff: '04:00', warnMin: 5, lateMin: 10 });
  const [{ code }] = await rpc<[{ code: string }]>('table_links');
  const phone = await (await browser.newContext(PHONE)).newPage();
  await phone.goto(`${url}/t/${code}`);
  await phone.getByRole('button', { name: /^ชาไทย/ }).click();
  await phone.getByRole('button', { name: /^เพิ่ม/ }).click();
  await phone.getByRole('button', { name: /^ดูตะกร้า/ }).click();
  await expect(phone.getByRole('radio', { name: 'พร้อมเพย์' })).toBeDisabled();
  await phone.getByRole('button', { name: /^สั่งเลย/ }).click();
  await expect(phone.getByText('ที่เคาน์เตอร์ บอกว่าโต๊ะ 1')).toBeVisible();
  await phone.getByRole('button', { name: 'ยกเลิกออเดอร์นี้' }).click();
  await phone.getByRole('button', { name: 'ยืนยันยกเลิก' }).click();
  await expect(phone.getByText('ยกเลิกแล้ว')).toBeVisible();
  expect(await rpc('list_table_orders')).toEqual([]);
  await rpc('set_qr_open', { open: false });
  await phone.goto(`${url}/t/${code}`);
  await expect(phone.getByText(/ร้านพักรับออเดอร์/)).toBeVisible();
  await rpc('renew_table_link', { tableId: 't1' });
  await phone.reload();
  await expect(phone.getByText(/QR นี้ใช้ไม่ได้แล้ว/)).toBeVisible();
});

test('the whole menu is one list, and plain items go straight into the cart', async ({ page, url, browser }) => {
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  await rpc('save_catalog', { entity: 'table', row: { id: 't1', name: '1', kind: 'camp', seats: 4, sort: 0 } });
  await rpc('save_catalog', { entity: 'product', row: { id: 'water', categoryId: 'milk', name: 'น้ำเปล่า', price: 1000, soldOut: false, imageId: null, sort: 9, optionGroupIds: [] } });
  const [{ code }] = await rpc<[{ code: string }]>('table_links');
  const phone = await (await browser.newContext(PHONE)).newPage();
  await phone.goto(`${url}/t/${code}`);
  const [first, last] = [phone.getByRole('button', { name: 'ชา', exact: true }), phone.getByRole('button', { name: 'นม', exact: true })];
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await last.click();
  await expect(phone.getByRole('heading', { name: 'นม' })).toBeInViewport();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  // ไม่มีอะไรให้เลือก กดครั้งเดียวเข้าตะกร้า และการ์ดบอกจำนวน
  const water = phone.getByRole('button', { name: /^น้ำเปล่า/ });
  await water.click();
  await water.click();
  await expect(phone.getByRole('dialog')).toHaveCount(0);
  await expect(water).toHaveAccessibleName(/ในตะกร้า 2$/);
  await expect(phone.getByRole('button', { name: /^ดูตะกร้า 2 ชิ้น/ })).toBeVisible();
  // เลื่อนกลับขึ้นไป แท็บตามหมวดที่เห็น
  await phone.getByRole('heading', { name: 'ChaTam' }).scrollIntoViewIfNeeded();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  // แผ่นล่างปิดได้ด้วยการแตะข้างนอก
  await phone.getByRole('button', { name: /^ดูตะกร้า/ }).click();
  await expect(phone.getByRole('dialog', { name: 'ตะกร้าของคุณ' })).toBeVisible();
  await phone.mouse.click(195, 20);
  await expect(phone.getByRole('dialog')).toHaveCount(0);
});

test('prints one card per table', async ({ page, url }) => {
  for (const i of [1, 2, 3, 4, 5]) await page.request.post(`${url}/api/rpc/save_catalog`, { headers: json, data: { entity: 'table', row: { id: `t${i}`, name: String(i), kind: 'camp', seats: 4, sort: i } } });
  await page.addInitScript(() => { window.print = () => {}; });
  await openApp(page, url);
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await page.getByRole('button', { name: 'QR ให้ลูกค้าสั่ง' }).click();
  await page.getByRole('button', { name: 'พิมพ์ทุกโต๊ะ' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-sheet > section')).toHaveCount(5);
  await expect(page.locator('.print-sheet > section').first()).toBeVisible();
  await expect(page.locator('#root')).toBeHidden();
  const pdf = await page.pdf({ format: 'A4', ...(shots && { path: `${shots}/qr-print.pdf` }) });
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
});
