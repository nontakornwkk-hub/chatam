import type { Page } from '@playwright/test';
import { fakeMaps } from './fake-maps';
import type { Order } from '../src/domain/order';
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
  await page.getByRole('textbox', { name: 'ค่าส่ง', exact: true }).fill('20');
  await expect(page.getByText(`รอบ ${times.join(', ')} รอบละไม่เกิน 10 บิล ค่าส่ง 20 บาท`)).toBeVisible();
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('button', { name: `เลือกรอบ ตอนนี้ ${times[0]} ไม่มีออเดอร์` })).toBeVisible();
}
/** เรื่องที่ใช้น้อยอยู่หลังปุ่มเพิ่มเติม */
async function more(page: Page, bill: string, action: string) {
  await page.getByRole('region', { name: 'จุดส่งของรอบ' }).getByRole('button', { name: `เพิ่มเติม ${bill}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: action, exact: true }).click();
}
const pickRound = async (page: Page, tabName: RegExp, name: string | RegExp) => {
  await page.getByRole('button', { name: /^เลือกรอบ/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: tabName }).click();
  await page.getByRole('dialog').getByRole('button', { name }).click();
};
/** เทสต์ไม่ใช้แผนที่จากเน็ต */
test.beforeEach(async ({ page }) => { if (!process.env.SHOTS) await fakeMaps(page); });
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
  await expect(panel.getByRole('button', { name: 'ออกส่ง 2 จุด' })).toBeDisabled();
  await more(page, 'A002', 'ส่งเป็นจุดแรก');
  await expect(panel.getByRole('article').first()).toHaveAccessibleName('จุดส่ง A002');
  await panel.getByRole('button', { name: 'เพิ่มเติม A001' }).click();
  await expect(page.getByRole('link', { name: 'นำทางไป A001' })).toHaveAttribute('href', /google\.com\/maps/);
  await page.getByRole('button', { name: 'ปิด', exact: true }).click();
  await panel.getByRole('button', { name: 'ของในบิล A001' }).click();
  await expect(page.getByText('จ่ายแล้ว 65 บาท รวมค่าส่ง 20 บาท')).toBeVisible();
  await page.getByRole('button', { name: 'ปิด', exact: true }).click();
  await tab(page, 'คิว');
  await expect(page.getByRole('article', { name: 'คิว A001' })).toContainText('ออก 10:00');
  for (const no of ['A001', 'A002']) await page.getByRole('button', { name: `เสร็จ ${no}` }).click();
  await tab(page, 'จัดส่ง');
  // ลืมเช็กของหรือส่งลิงก์ ถามก่อนออก
  await panel.getByRole('button', { name: 'ของขึ้นรถแล้ว A001' }).click();
  await expect(panel.getByText('เช็กของขึ้นรถ 1/2')).toBeVisible();
  await panel.getByRole('button', { name: 'ออกส่ง 2 จุด' }).click();
  const check = page.getByRole('dialog', { name: 'เช็กอีกนิดก่อนออก' });
  await expect(check).toContainText('ยังไม่ได้เช็กของ 1 บิลA002');
  await expect(check).toContainText('ยังไม่ได้ส่งลิงก์ 2 บ้าน');
  await check.getByRole('button', { name: 'ออกส่งเลย' }).click();
  await expect(panel.getByRole('button', { name: 'กลับถึงร้าน' })).toHaveCount(0);
  await more(page, 'A002', 'ไว้ส่งท้ายสุด');
  await expect(panel.getByRole('button', { name: 'ส่งแล้ว A001' })).toBeVisible();
  await more(page, 'A002', 'ไปจุดนี้ก่อน');

  // เน็ตหลุดระหว่างทาง ผลต้องไม่หาย
  await context.setOffline(true);
  await panel.getByRole('button', { name: 'ส่งแล้ว A002' }).click();
  await more(page, 'A001', 'ส่งไม่ได้');
  await page.getByText('โทรไม่ติด').click();
  await page.getByRole('button', { name: 'บันทึกว่าส่งไม่ได้' }).click();
  await expect(panel.getByText('ส่งไม่ได้: โทรไม่ติด')).toBeVisible();
  await context.setOffline(false);
  await page.clock.runFor(20_000);
  await panel.getByRole('button', { name: 'กลับถึงร้าน' }).click();
  // แผงขวาไปรอบถัดไปเอง รอบเดิมยังเปิดดูได้
  await expect(panel.getByRole('heading', { name: 'รอบ 11:30' })).toBeVisible();
  await pickRound(page, /^จบแล้ว/, 'รอบ 10:00 กลับแล้ว ส่งแล้ว 1/2');
  await expect(panel.getByText(/^กลับถึงร้าน \d/)).toBeVisible();

  await panel.getByRole('button', { name: 'ต้องจัดการ 1 บิล' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'ย้ายรอบ A001' }).click();
  await page.getByRole('radio', { name: /^11:30/ }).click();
  await expect(page.getByText('ต้องจัดการ 1 บิล')).toHaveCount(0);
  await page.reload();
  await tab(page, 'จัดส่ง');
  await expect(page.getByRole('button', { name: 'เลือกรอบ ตอนนี้ 11:30 ทำเสร็จ 1/1' })).toBeVisible();
  await pickRound(page, /^จบแล้ว/, 'รอบ 10:00 กลับแล้ว ส่งแล้ว 1/1');
});

test('charges by the road from the shop and warns when the home moves away', async ({ page, url }) => {
  const rpc = async <T>(fn: string, data: object = {}) => (await (await page.request.post(`${url}/api/rpc/${fn}`, { headers: { 'content-type': 'application/json' }, data })).json()) as T;
  const shots = process.env.SHOTS;
  const here = { lat: 13.75, lng: 100.5 };
  await page.context().grantPermissions(['geolocation'], { origin: url });
  await page.context().setGeolocation({ latitude: here.lat, longitude: here.lng });
  await morning(page);
  await openApp(page, url);
  await setTimes(page, '10:00');
  await page.getByRole('button', { name: 'ตั้งค่าส่ง' }).click();
  if (shots) await page.screenshot({ path: `${shots}/new-settings-top.png` });
  await page.getByText('ตามระยะ กม.').click();
  await expect(page.getByText('คิดตามระยะต้องปักหมุดร้านก่อน')).toBeVisible();
  await expect(page.getByRole('button', { name: 'บันทึก' })).toBeDisabled();
  await page.getByRole('button', { name: 'ปักหมุดร้าน' }).click();
  await page.getByRole('button', { name: 'ใช้ตำแหน่งปัจจุบัน' }).click();
  await page.getByRole('button', { name: 'ใช้ตำแหน่งนี้' }).click();
  await page.getByLabel('รวมกี่ กม. แรก').fill('1');
  await page.getByLabel('เกินแล้วคิดเพิ่ม กม. ละ').fill('5');
  await page.getByLabel('ส่งฟรีเมื่อซื้อครบ').fill('90');
  if (shots) await page.screenshot({ path: `${shots}/new-settings.png` });
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await tab(page, 'ขาย');
  await page.getByRole('button', { name: /^ชาไทย/ }).click();
  await page.getByRole('button', { name: /^เพิ่ม/ }).click();
  await page.getByRole('button', { name: 'จัดส่ง', exact: true }).click();
  await page.getByLabel('ชื่อลูกค้า').fill('เมย์');
  await page.getByLabel('เบอร์โทร').fill('081-234-5678');
  await page.getByLabel('ที่อยู่และจุดสังเกต').fill('ซอย 1');
  const fee = page.getByRole('textbox', { name: 'ค่าส่ง', exact: true });
  await expect(fee).toHaveValue('20');
  await expect(page.getByText('ยังไม่ได้คิดตามระยะ ใช้ราคาเริ่มต้น')).toBeVisible();
  await page.getByRole('button', { name: 'ปักหมุดบ้าน' }).click();
  await page.getByRole('button', { name: 'ใช้ตำแหน่งปัจจุบัน' }).click();
  await page.getByRole('button', { name: 'ใช้หมุดนี้' }).click();
  await expect(page.getByText('2.0 กม. จากร้าน')).toBeVisible(); // บริการเส้นทางปลอมตอบ 2 กม. เสมอ
  await expect(fee).toHaveValue('25');
  if (shots) await page.screenshot({ path: `${shots}/new-sell.png` });
  await fee.fill('10');
  await page.getByRole('button', { name: 'ใช้ราคาที่คิดให้ ฿25' }).click();
  await expect(fee).toHaveValue('25');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  const total = page.getByTestId('cart-total');
  await expect(total).toHaveText('70');
  await page.getByRole('button', { name: /^อีกชิ้น/ }).click(); // ครบ 90 บาท ส่งฟรีเอง
  await expect(total).toHaveText('90');
  await page.getByRole('button', { name: /^ลด / }).click();
  await expect(total).toHaveText('70');
  await page.getByRole('button', { name: 'พร้อมเพย์' }).click();
  await page.getByRole('button', { name: 'ได้รับเงินแล้ว' }).click();
  await page.getByRole('button', { name: 'บิลใหม่' }).click();

  // ลูกค้าย้ายหมุดหลังจ่าย ยอดเดิมไม่เปลี่ยน แต่เจ้าของเห็นว่าขาด
  await page.clock.runFor(5000);
  const [bill] = await rpc<Order[]>('get_queue');
  expect(bill).toMatchObject({ total: 7000, delivery: { fee: 2500, meters: 2000, pinMeters: 2000 } });
  await page.request.post(`${url}/api/shop/pin`, { headers: { 'content-type': 'application/json' }, data: { code: bill!.delivery!.code, lat: 14.1, lng: 100.6 } });
  expect((await rpc<Order[]>('get_queue'))[0]).toMatchObject({ total: 7000, delivery: { fee: 2500, meters: 2000, pinMeters: 6000 } });
  await tab(page, 'จัดส่ง');
  await page.clock.runFor(20_000);
  await expect(page.getByText('บ้านไกลขึ้น ค่าส่งขาด ฿20')).toBeVisible();
});

test('a phone adds a round for today and removes it again', async ({ page, url }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await morning(page);
  await openApp(page, url);
  await setTimes(page, '10:00');
  const panel = page.getByRole('region', { name: 'จุดส่งของรอบ' });
  await expect(panel.getByRole('heading', { name: 'รอบ 10:00' })).toBeVisible();
  await page.getByRole('button', { name: /^เลือกรอบ/ }).click();
  await page.getByLabel('เวลาออกของรอบใหม่').fill('12:15');
  await page.getByRole('button', { name: 'เพิ่มรอบ', exact: true }).click();
  await expect(panel.getByRole('heading', { name: 'รอบ 12:15' })).toBeVisible();
  await panel.getByRole('button', { name: 'ลบรอบนี้' }).click();
  await expect(panel.getByRole('heading', { name: 'รอบ 10:00' })).toBeVisible();
});

test('the customer follows their own bill from a link the owner sends', async ({ page, url, context, browser }) => {
  const shots = process.env.SHOTS;
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url });
  await morning(page);
  await openApp(page, url);
  await setTimes(page, '10:00');
  await page.getByRole('button', { name: 'ตั้งค่าส่ง' }).click();
  await page.getByLabel('เบอร์ร้าน ให้ลูกค้ากดโทรจากลิงก์ติดตาม').fill('02-123-4567');
  if (shots) await page.screenshot({ path: `${shots}/track-rules.png` });
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await sell(page, 'เมย์');
  await sell(page, 'นัท');
  await tab(page, 'จัดส่ง');
  const panel = page.getByRole('region', { name: 'จุดส่งของรอบ' });
  await page.clock.runFor(5000); // รหัสลิงก์มาจากเซิร์ฟเวอร์
  await panel.getByRole('button', { name: 'ส่งลิงก์ A002' }).click();
  await expect(panel.getByText(/^คัดลอกแล้ว/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'ส่งลิงก์ A002 อีกครั้ง' })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/track-owner.png` });
  if (shots) {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.screenshot({ path: `${shots}/track-owner-${width}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  const message = await page.evaluate(() => navigator.clipboard.readText());
  expect(message).toContain('บิล A002 รอบ 10:00');
  const link = message.split('\n')[1]!;

  const phone = await (await browser.newContext({ viewport: { width: 375, height: 740 }, locale: 'th-TH' })).newPage();
  const errors: string[] = [];
  phone.on('pageerror', (e) => errors.push(e.message));
  const see = async (title: string | RegExp, shot: string) => {
    // เร่งนาฬิกาแทนการรอหน้าถามสถานะเองทุก 10 วินาที
    await expect(async () => {
      await phone.clock.runFor(10_000);
      await expect(phone.getByRole('heading', { name: title })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    if (shots) await phone.screenshot({ path: `${shots}/track-${shot}.png` });
  };
  await phone.clock.install();
  await phone.goto(link);
  await see('ออกส่งรอบ 10:00', 'making');
  await expect(phone.getByRole('link', { name: 'โทรหาร้าน 02-123-4567' })).toHaveAttribute('href', 'tel:021234567');
  await expect(phone.getByText('จ่ายแล้ว')).toBeVisible();
  for (const secret of ['เมย์', 'นัท', 'ซอย 1']) await expect(phone.getByText(secret)).toHaveCount(0);
  await tab(page, 'คิว');
  for (const no of ['A001', 'A002']) await page.getByRole('button', { name: `เสร็จ ${no}` }).click();
  await tab(page, 'จัดส่ง');
  await panel.getByRole('button', { name: 'ออกส่ง 2 จุด' }).click();
  await expect(page.getByRole('dialog')).toContainText('ยังไม่ได้ส่งลิงก์ 1 บ้านA001 เมย์');
  await page.getByRole('button', { name: 'ออกส่งเลย' }).click();
  await see('อีก 1 จุดก่อนถึงคุณ', 'ahead');
  await panel.getByRole('button', { name: 'ส่งแล้ว A001' }).click();
  await see('กำลังไปหาคุณ', 'next');
  await more(page, 'A002', 'ส่งไม่ได้');
  await page.getByText('โทรไม่ติด').click();
  await page.getByRole('button', { name: 'บันทึกว่าส่งไม่ได้' }).click();
  await see('ส่งไม่สำเร็จ', 'failed');
  await panel.getByRole('button', { name: 'แก้ผลการส่ง A002' }).click();
  await panel.getByRole('button', { name: 'ส่งแล้ว A002' }).click();
  await see(/^ส่งถึงแล้ว/, 'done');
  await phone.goto(`${url}/t/d/nope`);
  await expect(phone.getByText(/ลิงก์นี้ใช้ไม่ได้แล้ว/)).toBeVisible();
  expect(errors).toEqual([]);
});
