import { expect, openApp, test } from './fixtures';
import type { Order } from '../src/domain/order';
import { json, narrow, PHONE, slipPhoto, send as sendOrder, snap } from './customer';

test('a table orders twice, asks for the bill and pays once with a slip', async ({ page, url, browser }) => {
  test.setTimeout(60_000);
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  for (const [i, kind] of ['camp', 'cafe'].entries()) await rpc('save_catalog', { entity: 'table', row: { id: `t${i + 1}`, name: String(i + 1), kind, seats: 4, sort: i } });
  await rpc('save_settings', { shopName: 'ChaTam', promptpayId: '0812345678', dayCutoff: '04:00', warnMin: 5, lateMin: 10 });
  await openApp(page, url);
  await page.getByRole('tab', { name: 'โต๊ะ' }).click();
  await page.getByRole('button', { name: 'QR ให้ลูกค้าสั่ง' }).click();
  await page.getByRole('button', { name: 'โต๊ะ 2', exact: true }).last().click();
  await expect(page.getByRole('img', { name: 'QR โต๊ะ 2' })).toBeVisible();
  const link = (await page.getByRole('link', { name: 'ดูหน้าลูกค้า' }).getAttribute('href'))!;
  await page.getByRole('button', { name: 'ปิด', exact: true }).click();

  const phone = await (await browser.newContext(PHONE)).newPage();
  const errors: string[] = [];
  for (const p of [page, phone]) p.on('pageerror', (e) => errors.push(e.message));
  await phone.goto(link);
  await expect(phone.getByRole('heading', { name: 'โต๊ะ 2' })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'ขอเช็คบิล' })).toBeDisabled();
  const order = async (start: string) => {
    await phone.getByRole('button', { name: start }).click();
    await phone.getByRole('button', { name: /^ชาไทย/ }).first().click();
    await phone.getByRole('button', { name: /^ใส่ตะกร้า/ }).click();
    await phone.reload(); // ตะกร้าและหน้าที่เปิดอยู่ต้องไม่หาย
    await phone.getByRole('button', { name: /ดูตะกร้า/ }).click();
    await snap(phone, 'table-cart');
    await sendOrder(phone, 'ส่งเข้าครัว');
    await expect(phone.getByRole('article', { name: /^ครั้งที่/ }).first()).toContainText('รอร้านรับ');
  };
  await order('เริ่มสั่งอาหาร');
  const incoming = page.getByRole('button', { name: /โต๊ะ 2.*จ่ายตอนเช็คบิล/ });
  await page.getByRole('tab', { name: 'ขาย', exact: true }).click(); // แถบแจ้งอยู่ทุกแท็บ
  await incoming.click();
  await snap(page, 'owner-table-order');
  await page.getByRole('button', { name: 'รับออเดอร์', exact: true }).click();
  await expect(phone.getByText(/ส่งเข้าครัวแล้ว · คิว B001/)).toBeVisible({ timeout: 10_000 });
  await order('สั่งอาหารเพิ่ม');
  await incoming.click();
  await page.getByRole('button', { name: 'รับออเดอร์', exact: true }).click();
  await expect(phone.getByText(/คิว B002/)).toBeVisible({ timeout: 10_000 });

  await page.getByRole('tab', { name: 'คิว' }).click();
  await expect(page.getByRole('region', { name: 'ยังไม่จ่าย' })).toContainText('2 บิล');
  await snap(page, 'owner-queue');
  await page.getByRole('button', { name: 'เสร็จ B001' }).click();
  await expect(phone.getByText(/เสิร์ฟเมื่อ/)).toBeVisible({ timeout: 10_000 });
  await phone.getByRole('button', { name: 'เรียกพนักงาน' }).click();
  await expect(phone.getByRole('button', { name: 'เรียกแล้ว' })).toBeDisabled();
  await narrow(phone, 'table');
  await page.getByRole('button', { name: /โต๊ะ 2.*เรียกพนักงาน/ }).click();
  await page.getByRole('button', { name: 'ไปที่โต๊ะแล้ว' }).click();
  await expect(phone.getByRole('button', { name: 'เรียกพนักงาน' })).toBeEnabled({ timeout: 10_000 });

  await phone.getByRole('button', { name: 'โอนและส่งสลิป' }).click();
  await expect(phone.getByRole('img', { name: 'QR พร้อมเพย์ของร้าน' })).toBeVisible();
  await phone.getByLabel(/แนบสลิปการโอน/).setInputFiles(await slipPhoto(phone));
  await expect(phone.getByText('แนบสลิปแล้ว')).toBeVisible();
  await snap(phone, 'table-pay');
  await phone.getByRole('button', { name: 'ส่งสลิปให้ร้าน' }).click();
  await expect(phone.getByText('ส่งสลิปแล้ว รอร้านตรวจสอบ')).toBeVisible();
  const slip = page.getByRole('button', { name: /โต๊ะ 2.*ส่งสลิปแล้ว/ });
  await slip.click();
  await expect(page.getByRole('img', { name: 'สลิปที่ลูกค้าแนบ' })).toBeVisible();
  await snap(page, 'owner-slip');
  await page.getByRole('button', { name: 'ได้รับเงินแล้ว' }).click();
  await expect(slip).toBeHidden();
  await expect(page.getByRole('region', { name: 'ยังไม่จ่าย' })).toHaveCount(0);
  await expect(phone.getByText('จ่ายแล้ว')).toHaveCount(2, { timeout: 10_000 });
  expect((await rpc<Order[]>('get_queue')).map((o) => [o.payMethod, !!o.unpaid])).toEqual([['promptpay', false], ['promptpay', false]]);
  expect(errors).toEqual([]);
});

test('a customer changes their mind, the owner takes cash at the counter, and an old QR says so', async ({ page, url, browser }) => {
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  await rpc('save_catalog', { entity: 'table', row: { id: 't1', name: '1', kind: 'camp', seats: 4, sort: 0 } });
  await rpc('save_settings', { shopName: 'ChaTam', promptpayId: '', dayCutoff: '04:00', warnMin: 5, lateMin: 10 });
  const [{ code }] = await rpc<[{ code: string }]>('table_links');
  const phone = await (await browser.newContext(PHONE)).newPage();
  await phone.goto(`${url}/t/${code}`);
  const order = async (start: string) => {
    await phone.getByRole('button', { name: start }).click();
    await phone.getByRole('button', { name: /^ชาไทย/ }).first().click();
    await phone.getByRole('button', { name: /^ใส่ตะกร้า/ }).click();
    await phone.getByRole('button', { name: /ดูตะกร้า/ }).click();
    await sendOrder(phone, 'ส่งเข้าครัว');
  };
  await order('เริ่มสั่งอาหาร');
  await phone.getByRole('button', { name: 'ยกเลิกออเดอร์นี้' }).click();
  await phone.getByRole('button', { name: 'ยืนยันยกเลิก' }).click();
  await expect(phone.getByText('ยกเลิกแล้ว')).toBeVisible();
  expect(await rpc('list_table_orders')).toEqual([]);

  await order('สั่งอาหารเพิ่ม');
  await openApp(page, url);
  await page.getByRole('button', { name: /โต๊ะ 1.*จ่ายตอนเช็คบิล/ }).click();
  await page.getByRole('button', { name: 'รับออเดอร์', exact: true }).click();
  await expect(phone.getByRole('button', { name: 'โอนและส่งสลิป' })).toBeDisabled(); // ร้านยังไม่มีพร้อมเพย์
  await phone.getByRole('button', { name: 'จ่ายที่เคาน์เตอร์' }).click({ timeout: 10_000 });
  await expect(phone.getByText(/ไปที่เคาน์เตอร์ บอกว่าโต๊ะ 1/)).toBeVisible();
  await page.getByRole('button', { name: /โต๊ะ 1.*จะจ่ายที่เคาน์เตอร์/ }).click();
  await snap(page, 'owner-settle');
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(phone.getByText('จ่ายแล้ว')).toBeVisible({ timeout: 10_000 });

  await rpc('set_qr_open', { open: false });
  await phone.reload();
  await expect(phone.getByText(/ร้านพักรับออเดอร์/)).toBeVisible();
  await rpc('renew_table_link', { tableId: 't1' });
  await phone.reload();
  await expect(phone.getByText(/QR นี้ใช้ไม่ได้แล้ว/)).toBeVisible();
});

test('the whole menu is one list, and the back button goes one page back', async ({ page, url, browser }) => {
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  await rpc('save_catalog', { entity: 'table', row: { id: 't1', name: '1', kind: 'camp', seats: 4, sort: 0 } });
  for (const i of [1, 2, 3, 4, 5, 6]) await rpc('save_catalog', { entity: 'product', row: { id: `water${i}`, categoryId: 'milk', name: `น้ำเปล่า ${i}`, price: 1000, soldOut: false, imageId: null, sort: 9 + i, optionGroupIds: [] } });
  const [{ code }] = await rpc<[{ code: string }]>('table_links');
  const phone = await (await browser.newContext(PHONE)).newPage();
  await phone.goto(`${url}/t/${code}`);
  await phone.getByRole('button', { name: 'เริ่มสั่งอาหาร' }).click();
  const [first, last] = [phone.getByRole('button', { name: 'ชา', exact: true }), phone.getByRole('button', { name: 'นม', exact: true })];
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await last.click();
  await expect(phone.getByRole('heading', { name: 'นม' })).toBeInViewport();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  const water = phone.getByRole('button', { name: /^น้ำเปล่า 1/ });
  for (let i = 0; i < 2; i++) {
    await water.click();
    await phone.getByRole('button', { name: /^ใส่ตะกร้า/ }).click();
  }
  await expect(water).toBeInViewport(); // กลับมาที่เดิม ไม่เด้งขึ้นบนสุด
  await expect(water).toHaveAccessibleName(/ในตะกร้า 2$/);
  await water.click();
  await expect(phone.getByRole('heading', { name: 'น้ำเปล่า 1' })).toBeVisible();
  await phone.goBack();
  await expect(phone.getByRole('button', { name: /^ใส่ตะกร้า/ })).toHaveCount(0);
  await expect(phone.getByRole('button', { name: /ดูตะกร้า/ })).toBeVisible();
  await phone.goBack();
  await expect(phone.getByRole('heading', { name: 'โต๊ะ 1' })).toBeVisible();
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
  const pdf = await page.pdf({ format: 'A4' });
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
});
