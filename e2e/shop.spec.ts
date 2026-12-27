import { expect, openApp, test } from './fixtures';
import type { Order } from '../src/domain/order';
import { json, narrow, PHONE, send as sendOrder, slipPhoto, snap } from './customer';
import { fakeMaps } from './fake-maps';

test('a customer orders ahead with a code and a slip, and follows it to ready', async ({ page, url, browser }) => {
  test.setTimeout(60_000);
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  await rpc('save_settings', { shopName: 'ChaTam', promptpayId: '0812345678', dayCutoff: '04:00', warnMin: 5, lateMin: 10 });
  await rpc('save_catalog', { entity: 'product', row: { id: 'fries', categoryId: 'milk', name: 'เฟรนช์ฟรายส์', price: 5900, soldOut: false, imageId: null, sort: 9, optionGroupIds: [], detail: 'มันฝรั่งทอดกรอบ เลือกผงได้', badge: 'new' } });
  await rpc('save_pickup', { on: true, ship: true, from: '04:00', to: '03:50', step: 10, capacity: 10, pieceMin: 2 });
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า', exact: true }).click();
  await page.getByRole('navigation', { name: 'หมวดตั้งค่า' }).getByRole('button', { name: 'สั่งล่วงหน้า' }).click();
  await page.getByRole('button', { name: 'เพิ่มโค้ด' }).click();
  await page.getByLabel('โค้ด', { exact: true }).fill('fries10');
  await page.getByLabel('ลดกี่บาท').fill('10');
  await page.getByRole('button', { name: 'บันทึกการเปลี่ยนแปลง' }).click();
  await expect(page.getByRole('status', { name: 'ผลการบันทึก' })).toHaveText('บันทึกแล้ว');
  await snap(page, 'owner-settings');

  const phone = await (await browser.newContext(PHONE)).newPage();
  const errors: string[] = [];
  for (const p of [page, phone]) p.on('pageerror', (e) => errors.push(e.message));
  await phone.goto(`${url}/t/shop`);
  const rounds = phone.getByRole('region', { name: 'รอบมารับ' }).getByRole('button');
  await expect(rounds.first()).toHaveAttribute('aria-pressed', 'true');
  await rounds.nth(2).click();
  await expect(phone.getByRole('region', { name: 'รอบมารับ' })).toContainText('พร้อมรับประมาณ');
  const time = (await rounds.nth(2).innerText()).slice(0, 5);
  await phone.getByRole('button', { name: /^เฟรนช์ฟรายส์/ }).first().click();
  await expect(phone.getByText('มันฝรั่งทอดกรอบ เลือกผงได้').last()).toBeVisible();
  await phone.getByRole('button', { name: 'อีกหนึ่งชิ้น' }).click();
  await phone.getByRole('button', { name: /^ใส่ตะกร้า/ }).click();
  await narrow(phone, 'home');
  await phone.getByRole('button', { name: /^ชาไทย/ }).first().click();
  await narrow(phone, 'item');
  await phone.getByRole('button', { name: 'กลับ' }).click();
  await phone.getByRole('button', { name: /ดูตะกร้า/ }).click();

  // เลือกจำนวนผิด แก้จากตะกร้าได้โดยไม่ต้องสั่งใหม่
  await phone.getByRole('button', { name: 'แก้ เฟรนช์ฟรายส์' }).click();
  await phone.getByRole('button', { name: 'อีกหนึ่งชิ้น' }).click();
  await phone.getByRole('button', { name: /^บันทึก/ }).click();
  await expect(phone.getByRole('button', { name: /^แนบสลิปเพื่อยืนยัน · ฿177/ })).toBeVisible();
  await phone.getByRole('button', { name: 'ลด เฟรนช์ฟรายส์' }).click();
  await expect(phone.getByRole('region', { name: 'รอบ', exact: true })).toContainText(`รอบรับ ${time}`);
  await phone.getByRole('button', { name: 'เปลี่ยนรอบหรือวิธีรับ' }).click();
  await expect(phone.getByRole('dialog').getByRole('button', { name: time })).toHaveAttribute('aria-pressed', 'true');
  await narrow(phone, 'round');
  await phone.getByRole('button', { name: 'ใช้รอบนี้' }).click();
  await expect(phone.getByLabel(/^(ชื่อ|เบอร์โทร)$/)).toHaveCount(0);
  // ของแนะนำที่ไม่มีตัวเลือกเพิ่มได้ในแตะเดียว
  await expect(phone.getByRole('region', { name: 'สั่งคู่กันไหม' }).getByRole('button', { name: /เฟรนช์ฟรายส์/ })).toHaveCount(0);
  await narrow(phone, 'cart');
  // โค้ดที่พิมพ์ค้างไว้ต้องไม่ถูกลืม
  const saving = phone.getByRole('region', { name: 'ส่วนลด', exact: true });
  await saving.getByRole('button', { name: 'โค้ดส่วนลด' }).click();
  await expect(phone.getByRole('dialog')).toHaveCount(0);
  await saving.getByRole('textbox').fill('nope');
  await narrow(phone, 'extras-typing');
  await phone.getByRole('heading', { name: 'วิธีชำระเงิน' }).click();
  await expect(saving.getByText('NOPE · ไม่มีโค้ดนี้')).toBeVisible();
  await narrow(phone, 'extras-wrong');
  for (const again of [true, false]) {
    await saving.getByRole('button', { name: 'โค้ดส่วนลด' }).click();
    await saving.getByRole('textbox').fill('fries10');
    await saving.getByRole('button', { name: 'ใช้โค้ด', exact: true }).click();
    await expect(saving.getByText('ลด 10 บาท')).toBeVisible();
    if (again) await saving.getByRole('button', { name: 'เอาโค้ด FRIES10 ออก' }).click();
  }
  const bill = phone.getByRole('region', { name: 'สรุปยอด' });
  await expect(bill).toContainText('โค้ด FRIES10');
  await expect(bill.getByRole('listitem')).toHaveText(['2 × เฟรนช์ฟรายส์฿118 บาท']);
  await bill.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await narrow(phone, 'bill');
  await expect(phone.getByText('บอกร้านเพิ่มเติม')).toHaveCount(0);
  await narrow(phone, 'extras-ok');
  // บันทึก QR ไปโอนแล้วแก้อะไรไม่ได้ แม้มือถือโหลดหน้าใหม่ตอนสลับไปแอปธนาคาร
  const save = async () => { const file = phone.waitForEvent('download'); await phone.getByRole('link', { name: 'บันทึกรูป QR' }).click(); expect((await file).suggestedFilename()).toBe('promptpay-108.png'); };
  await save();
  await phone.reload();
  await expect(phone.getByRole('img', { name: 'QR พร้อมเพย์ของร้าน' })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'ลด เฟรนช์ฟรายส์' })).toHaveCount(0);
  await expect(phone.getByRole('button', { name: 'เปลี่ยนรอบหรือวิธีรับ' })).toHaveCount(0);
  await narrow(phone, 'pay');
  // จะแก้ต้องยืนยันก่อน
  await phone.getByRole('button', { name: 'แก้ออเดอร์' }).click();
  await expect(phone.getByRole('dialog')).toContainText('ถ้าโอนเงินไปแล้ว');
  await phone.getByRole('button', { name: 'ยังไม่ได้โอน แก้ออเดอร์' }).click();
  await expect(phone.getByRole('button', { name: 'ลด เฟรนช์ฟรายส์' })).toBeVisible();
  await save();
  // ไปเพิ่มของจากหน้าเมนูระหว่างรอโอน ต้องเตือนไม่ให้โอนซ้ำ
  await phone.getByRole('button', { name: 'กลับ' }).click();
  await phone.getByRole('button', { name: /^เฟรนช์ฟรายส์/ }).first().click();
  await phone.getByRole('button', { name: /^ใส่ตะกร้า/ }).click();
  await phone.getByRole('button', { name: /ดูตะกร้า/ }).click();
  await expect(phone.getByRole('alert')).toContainText('อย่าโอนซ้ำ');
  await phone.getByRole('button', { name: 'ยังไม่ได้โอน' }).click();
  await phone.getByRole('button', { name: 'ลด เฟรนช์ฟรายส์' }).click();
  const picker = phone.waitForEvent('filechooser');
  await phone.getByRole('button', { name: /^แนบสลิปเพื่อยืนยัน · ฿108/ }).click();
  await (await picker).setFiles(await slipPhoto(phone));
  await expect(phone.getByRole('button', { name: 'ยืนยันคำสั่งซื้อ · ฿108' })).toBeEnabled();
  // ออกไปดูเมนูแล้วกลับมาสลิปต้องไม่หาย
  await phone.goBack();
  await phone.getByRole('button', { name: /ดูตะกร้า/ }).click();
  await expect(phone.getByText('แนบสลิปแล้ว')).toBeVisible();
  await expect(phone.getByRole('button', { name: 'ลด เฟรนช์ฟรายส์' })).toHaveCount(0);
  await snap(phone, 'pay-slip');
  await sendOrder(phone, 'ยืนยันคำสั่งซื้อ');
  await expect(phone.getByRole('heading', { name: 'สถานะออเดอร์' })).toBeVisible();
  await expect(phone.getByText('รอร้านกดรับ')).toBeVisible();
  await expect(phone.getByRole('button', { name: 'ยกเลิกออเดอร์นี้' })).toHaveCount(0); // โอนแล้วต้องคุยกับร้าน
  await phone.goBack(); // ต้องไม่ย้อนไปหน้าโอนที่ส่งแล้ว
  await expect(phone.getByRole('region', { name: 'รอบมารับ' })).toBeVisible();
  await phone.goForward();

  await page.getByRole('button', { name: /มารับเอง.*108 บาท.*แนบสลิปแล้ว/ }).click();
  const review = page.getByRole('dialog');
  await expect(review.getByRole('img', { name: 'สลิปที่ลูกค้าแนบ' })).toBeVisible();
  await expect(review).toContainText(`มารับ ${time}`);
  await expect(review).toContainText('ลูกค้าออนไลน์');
  await snap(page, 'owner-review');
  await review.getByRole('button', { name: 'ได้รับเงินแล้ว รับออเดอร์' }).click();
  await expect(phone.getByRole('article', { name: 'คิว B001' })).toContainText('พร้อมรับประมาณ', { timeout: 10_000 });
  await narrow(phone, 'status');
  await page.getByRole('tab', { name: 'คิว' }).click();
  await expect(page.getByRole('article', { name: 'คิว B001' })).toContainText(`รับ ${time}`);
  await page.getByRole('button', { name: 'เสร็จ B001' }).click();
  await expect(phone.getByText('พร้อมรับแล้ว')).toBeVisible({ timeout: 10_000 });
  expect((await rpc<Order[]>('get_queue'))[0]).toMatchObject({ source: 'online', total: 10800, promo: 'FRIES10', payMethod: 'promptpay' });
  expect(errors).toEqual([]);
});

test('a customer pays at pickup, and the owner takes the money later', async ({ page, url, browser }) => {
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  await rpc('save_pickup', { on: true, ship: false, from: '04:00', to: '03:50', step: 10, capacity: 1, pieceMin: 2 });
  const phone = await (await browser.newContext(PHONE)).newPage();
  await phone.goto(`${url}/t/shop`);
  await phone.getByRole('button', { name: /^ชาไทย/ }).first().click();
  await phone.getByRole('button', { name: /^ใส่ตะกร้า/ }).click();
  await phone.getByRole('button', { name: /ดูตะกร้า/ }).click();
  await phone.getByRole('radio', { name: /ชำระที่ร้านตอนรับ/ }).check({ force: true });
  await sendOrder(phone, 'ยืนยันคำสั่งซื้อ');
  await expect(phone.getByRole('heading', { name: 'สถานะออเดอร์' })).toBeVisible();
  await expect(phone.getByText('ชำระที่ร้านตอนรับ')).toBeVisible();
  // รอบที่เต็มเลือกไม่ได้
  await phone.getByRole('button', { name: 'กลับ' }).click();
  await phone.reload();
  await expect(phone.getByRole('region', { name: 'รอบมารับ' }).getByRole('button', { name: /เต็มแล้ว/ })).toBeDisabled();

  await openApp(page, url);
  await page.getByRole('button', { name: /มารับเอง.*จ่ายตอนรับ/ }).click();
  await page.getByRole('button', { name: 'รับออเดอร์', exact: true }).click();
  await page.getByRole('tab', { name: 'คิว' }).click();
  await page.getByRole('button', { name: 'เสร็จ B001' }).click();
  await page.getByRole('button', { name: 'รับเงิน B001 ลูกค้าออนไลน์' }).click();
  await page.getByRole('button', { name: 'พอดี' }).click();
  await page.getByRole('button', { name: /^ยืนยันรับเงิน/ }).click();
  await expect(page.getByRole('region', { name: 'ยังไม่จ่าย' })).toHaveCount(0);
  await page.getByRole('button', { name: 'บิลวันนี้' }).click();
  await expect(page.getByRole('region', { name: 'รายละเอียดบิล' })).toContainText('ใบเสร็จรับเงิน');
});

test('a customer has it delivered by distance after pinning their home', async ({ page, url, browser }) => {
  test.setTimeout(60_000);
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: json, data })).json()) as T;
  const at = (min: number) => new Date(Date.now() + min * 60_000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
  await rpc('save_settings', { shopName: 'ChaTam', promptpayId: '0812345678', dayCutoff: at(-60), warnMin: 5, lateMin: 10 });
  await rpc('save_map', { shop: { lat: 6.63, lng: 100.42 } });
  await rpc('save_delivery_rules', { times: [at(120)], capacity: 5, fee: 2000, phone: '021234567', days: [0, 1, 2, 3, 4, 5, 6], closeMin: 0, freeOver: 0, km: { within: 1, perKm: 500, max: 10 } });
  await rpc('save_pickup', { on: false, ship: true, from: '10:00', to: '20:00', step: 30, capacity: 10, pieceMin: 2 });
  const phone = await (await browser.newContext({ ...PHONE, geolocation: { latitude: 6.64, longitude: 100.43 }, permissions: ['geolocation'] })).newPage();
  await fakeMaps(phone);
  await phone.goto(`${url}/t/shop`);
  await expect(phone.getByRole('region', { name: 'รอบส่ง' })).toContainText('ค่าส่งคิดตามระยะ');
  await phone.getByRole('button', { name: /^ชาไทย/ }).first().click();
  await phone.getByRole('button', { name: /^ใส่ตะกร้า/ }).click();
  await phone.getByRole('button', { name: /ดูตะกร้า/ }).click();
  // เริ่มจากตำแหน่งปัจจุบันเองโดยไม่ต้องกด และไม่มีแผนที่
  const where = phone.getByRole('region', { name: 'ที่จัดส่ง' });
  const [here, own] = [where.getByRole('button', { name: /^ตำแหน่งปัจจุบัน/ }), where.getByRole('button', { name: /^ปักหมุดเองบนแผนที่/ })];
  const next = (sum: string) => phone.getByRole('button', { name: new RegExp(`^แนบสลิปเพื่อยืนยัน · ฿${sum}`) });
  await expect(here).toHaveAccessibleName(/ใกล้|ได้ตำแหน่งแล้ว/, { timeout: 10_000 });
  await expect(here).toHaveAttribute('aria-pressed', 'true');
  await expect(phone.locator('canvas')).toHaveCount(0);
  await phone.getByRole('button', { name: /^ใส่ที่อยู่ก่อน/ }).click();
  await expect(where.getByLabel('ที่อยู่')).toBeFocused();
  await where.getByLabel('ที่อยู่').fill('99/1 ซอยสุขใจ');
  await where.getByLabel('จุดสังเกต').fill('รั้วเขียว ตรงข้ามร้านซ่อมรถ');
  await expect(next('70')).toBeVisible();
  await narrow(phone, 'receive-here');
  await own.click();
  await phone.getByRole('button', { name: 'ยืนยันจุดนี้' }).click();
  await expect(phone.getByRole('dialog')).toHaveCount(0);
  await expect(own).toHaveAttribute('aria-pressed', 'true');
  await expect(here).toHaveAttribute('aria-pressed', 'false');
  await expect(where.getByLabel('จุดสังเกต')).toHaveValue('รั้วเขียว ตรงข้ามร้านซ่อมรถ');
  await narrow(phone, 'receive-pin');
  expect(await phone.getByRole('heading', { name: 'ตะกร้า', exact: true }).evaluate((h) => h.getBoundingClientRect().top)).toBeGreaterThan(0); // หัวต้องไม่หลุดจอ
  // ไปอยู่อีกที่แล้วหาตำแหน่งใหม่ ที่อยู่เดิมต้องไม่ติดไปกับหมุดใหม่
  await phone.evaluate(() => { navigator.geolocation.getCurrentPosition = () => {}; }); // ไม่เอาตำแหน่งที่เบราว์เซอร์จำไว้
  await phone.context().setGeolocation({ latitude: 6.65, longitude: 100.43 });
  await here.click();
  await expect(where.getByLabel('ที่อยู่')).toHaveValue('', { timeout: 10_000 });
  await phone.context().setGeolocation({ latitude: 6.64, longitude: 100.43 });
  await here.click();
  await where.getByLabel('ที่อยู่').fill('99/1 ซอยสุขใจ'); // พิมพ์ระหว่างรอตำแหน่งต้องไม่หาย
  await where.getByLabel('จุดสังเกต').fill('รั้วเขียว ตรงข้ามร้านซ่อมรถ');
  await expect(phone.getByText(/^ค่าส่ง 2\.0 กม\.$/)).toBeVisible({ timeout: 10_000 });
  // ที่ส่งที่ครบแล้วพับเหลือแถวเดียว
  await phone.getByRole('button', { name: 'ใช้ที่ส่งนี้' }).click();
  await expect(where).toHaveCount(0);
  await expect(phone.getByRole('main')).toContainText('99/1 ซอยสุขใจรั้วเขียว');
  await narrow(phone, 'delivery-folded');
  await expect(next('70')).toBeVisible();
  await narrow(phone, 'pay-delivery');
  await phone.getByLabel(/แนบสลิปการโอน/).setInputFiles(await slipPhoto(phone));
  await sendOrder(phone, 'ยืนยันคำสั่งซื้อ');
  await expect(phone.getByText('ร้านกำลังตรวจสอบสลิป').first()).toBeVisible();
  await openApp(page, url);
  await page.getByRole('button', { name: /จัดส่ง.*แนบสลิปแล้ว/ }).click();
  await expect(page.getByRole('dialog')).toContainText('99/1 ซอยสุขใจ (รั้วเขียว ตรงข้ามร้านซ่อมรถ)');
  await page.getByRole('button', { name: 'ได้รับเงินแล้ว รับออเดอร์' }).click();
  await expect(phone.getByRole('article', { name: 'จัดส่ง B001' })).toContainText('ออกส่งรอบ', { timeout: 15_000 });
  await narrow(phone, 'status-delivery');
  expect((await rpc<Order[]>('get_queue'))[0]!.delivery).toMatchObject({ name: 'ลูกค้าออนไลน์', phone: '', address: '99/1 ซอยสุขใจ', fee: 2500 });
});
