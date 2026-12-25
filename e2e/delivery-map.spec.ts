import type { Page } from '@playwright/test';
import type { Order } from '../src/domain/order';
import { fakeMaps } from './fake-maps';
import { expect, openApp, test } from './fixtures';

const shots = process.env.SHOTS; // มีค่านี้ใช้แผนที่จริงจากเน็ต
const DAY = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
const maps = async (page: Page) => { if (!shots) await fakeMaps(page); };
const snap = async (page: Page, name: string) => {
  if (!shots) return;
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${shots}/map-${name}.png` });
};
/** เหมือนสลับกลับมาที่หน้านี้ ข้อมูลโหลดใหม่ทันทีไม่ต้องรอรอบถาม */
const refresh = (page: Page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });

test('the customer pins their home and watches the rider come', async ({ page, url, browser }) => {
  test.slow(); // วาดแผนที่จริงบนเครื่องที่ไม่มีการ์ดจอใช้เวลา
  const rpc = async <T>(fn: string, data: object = {}) => {
    const res = await page.request.post(`${url}/api/rpc/${fn}`, { headers: { 'content-type': 'application/json' }, data });
    expect(res.status(), fn).toBe(200);
    return (await res.json()) as T;
  };
  const apply = (op: object) => rpc('apply_op', { op: { opId: crypto.randomUUID(), at: new Date().toISOString(), ...op } });
  await rpc('save_delivery_rules', { times: ['23:30'], capacity: 9, fee: 0, phone: '0812345678' });
  await rpc('save_map', { shop: { lat: 13.7466, lng: 100.5347 } });
  const bills = ['A001', 'A002'].map((queueNo) => ({ id: crypto.randomUUID(), queueNo }));
  for (const b of bills) {
    await apply({ kind: 'create_order', deviceId: 'd1', order: {
      ...b, source: 'counter', service: 'delivery', note: '', subtotal: 4500, discount: 0, total: 4500, payMethod: 'promptpay', received: null, member: null, table: null,
      lines: [{ id: crypto.randomUUID(), productId: 'p1', name: 'ชาไทย', unitPrice: 4500, qty: 1, note: '', options: [] }],
      delivery: { day: DAY, depart: '23:30', name: 'เมย์', phone: '0899999999', address: 'ซอยทดลอง', mapUrl: '', fee: 0 },
    } });
    await new Promise((r) => setTimeout(r, 5)); // ลำดับจุดส่งมาจากเวลา
  }
  const { code } = (await rpc<Order>('get_order', { id: bills[1]!.id })).delivery!;

  const context = await browser.newContext({ viewport: { width: 375, height: 740 }, locale: 'th-TH', geolocation: { latitude: 13.7563, longitude: 100.5018 }, permissions: ['geolocation'] });
  const phone = await context.newPage();
  const errors: string[] = [];
  phone.on('pageerror', (e) => errors.push(e.message));
  await maps(phone);
  await phone.goto(`${url}/t/d/${code}`);
  if (shots) await phone.getByRole('button', { name: 'ปักหมุด' }).waitFor();
  await snap(phone, 'ask');
  await phone.getByRole('button', { name: 'ปักหมุด' }).click();
  await expect(phone.getByRole('button', { name: 'ยืนยันจุดนี้' })).toBeEnabled(); // หาตำแหน่งให้เอง
  // ค้นสถานที่แล้วหมุดไปที่นั่น กลับมาบ้านด้วยปุ่มตำแหน่ง
  await phone.getByRole('searchbox').fill('สากแม่');
  await phone.getByRole('button', { name: /^สากแม่สวย/ }).click();
  await expect(phone.getByText('อยู่ที่ สากแม่สวย เลื่อนต่อให้ปลายหมุดตรงจุดส่ง')).toBeVisible();
  await phone.getByRole('button', { name: 'ใช้ตำแหน่งปัจจุบัน' }).click();
  await expect(phone.getByText('เลื่อนอีกนิดได้ถ้ายังไม่ตรง')).toBeVisible();
  await phone.getByLabel(/^บ้านเลขที่/).fill('32/1 รั้วเขียว ตรงข้ามร้านซ่อมรถ');
  await snap(phone, 'pick');
  await phone.getByRole('button', { name: 'ยืนยันจุดนี้' }).click();
  await expect(phone.getByText('ปักหมุดบ้านแล้ว')).toBeVisible();
  expect((await rpc<Order>('get_order', { id: bills[1]!.id })).delivery!.pin!.lat).toBeCloseTo(13.7563, 6);

  // ฝั่งร้านเห็นหมุด นำทางไปตามหมุด และปักแทนบ้านที่ยังไม่มีได้
  await maps(page);
  await openApp(page, url);
  await page.getByRole('tab', { name: 'จัดส่ง', exact: true }).click();
  const panel = page.getByRole('region', { name: 'จุดส่งของรอบ' });
  // ร้านกับบ้านมีหมุด จึงเรียงตามทางให้เองและเห็นบนแผนที่ทันที
  const menu = async (bill: string) => { await panel.getByRole('button', { name: `เพิ่มเติม ${bill}` }).click(); };
  const shut = () => page.getByRole('button', { name: 'ปิด', exact: true }).click();
  // แตะหมุดแล้วเห็นบิลนั้น
  await page.getByRole('button', { name: 'จุดที่ 1 A002' }).click();
  await expect(page.getByRole('dialog', { name: /^A002 · / })).toBeVisible();
  await shut();
  await expect(page.getByText('10 นาที (2.0 กม.)')).toBeVisible();
  await menu('A002');
  await expect(page.getByText('หน้าบ้าน: 32/1 รั้วเขียว ตรงข้ามร้านซ่อมรถ')).toBeVisible();
  await expect(page.getByRole('link', { name: 'นำทางไป A002' })).toHaveAttribute('href', /destination=13\.7563,100\.5018/);
  await shut();
  await snap(page, 'owner');
  if (!shots) {
    await menu('A001');
    await page.getByRole('dialog').getByRole('button', { name: 'ปักหมุด A001' }).click();
    await expect(page.getByRole('button', { name: 'ใช้ตำแหน่งปัจจุบัน' })).toBeEnabled();
    await page.mouse.move(500, 300);
    await page.mouse.down();
    await page.mouse.move(420, 340, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByText('ซูมเข้าอีกให้เห็นตัวบ้าน')).toBeVisible();
    await expect(page.getByRole('button', { name: 'บันทึกหมุด' })).toBeDisabled(); // ซูมไกลเกินไป
    await page.getByRole('button', { name: 'ซูมเข้า' }).click();
    await expect(page.getByRole('button', { name: 'บันทึกหมุด' })).toBeEnabled();
    await page.getByRole('button', { name: 'บันทึกหมุด' }).click();
    await page.getByRole('button', { name: 'แก้หมุด A001' }).click();
    await page.getByRole('button', { name: 'ลบหมุด' }).click();
    await expect(page.getByRole('dialog', { name: 'หมุดบ้าน A001' })).toHaveCount(0);
    await expect(page.getByRole('dialog').getByRole('button', { name: 'ปักหมุด A001' })).toBeVisible();
    await shut();
  }

  // ออกส่งแล้ว จุดคนส่งขึ้นและขยับตาม
  for (const b of bills) await apply({ kind: 'set_status', orderId: b.id, status: 'done' });
  await apply({ kind: 'move_stop', orderId: bills[0]!.id, position: 1 });
  await rpc('set_round', { day: DAY, depart: '23:30', state: 'out' });
  const push = (lat: number, lng: number) => rpc('rider_at', { lat, lng });
  await push(13.7466, 100.5247);
  const rider = phone.getByRole('img', { name: 'คนส่ง' });
  await refresh(phone);
  await expect(rider).toBeVisible({ timeout: 12_000 });
  await expect(phone.getByRole('heading', { name: 'อีก 1 จุดก่อนถึงคุณ' })).toBeVisible();
  await expect(phone.getByText('ตำแหน่งคนส่งตอนนี้')).toBeVisible();
  await expect(phone.getByRole('button', { name: 'แก้หมุด' })).toHaveCount(0);
  await snap(phone, 'live');
  await refresh(page);
  await expect(panel.getByText(/^ออกจากร้าน .* เหลือ 2 จุด$/)).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText(/ลูกค้าจึงจะเห็นตำแหน่งคุณ/)).toHaveCount(0); // เตือนเฉพาะตอนไม่เห็น
  await snap(page, 'owner-out');
  const before = (await rider.boundingBox())!;
  await push(13.7520, 100.5147);
  await refresh(phone);
  await expect(async () => expect(Math.abs((await rider.boundingBox())!.x - before.x)).toBeGreaterThan(10)).toPass({ timeout: 12_000 });

  // ส่งจุดแรกแล้ว บิลนี้เป็นจุดถัดไป จึงเห็นเส้นทางและเวลาถึง
  await apply({ kind: 'set_delivery', orderId: bills[0]!.id, status: 'delivered', reason: null });
  await push(13.7520, 100.5147);
  await refresh(phone);
  await expect(phone.getByRole('heading', { name: 'ถึงในราว 10 นาที' })).toBeVisible({ timeout: 12_000 });
  await expect(phone.getByText('อีก 1.9 กม. คุณคือจุดถัดไป')).toBeVisible();
  await expect(phone.getByRole('link', { name: 'Powered by Geoapify' })).toBeVisible();
  await snap(phone, 'route');

  // ส่งถึงแล้ว ตำแหน่งต้องหายไป
  await apply({ kind: 'set_delivery', orderId: bills[1]!.id, status: 'delivered', reason: null });
  await refresh(phone);
  await expect(phone.getByRole('heading', { name: /^ส่งถึงแล้ว/ })).toBeVisible({ timeout: 12_000 });
  await expect(rider).toHaveCount(0);
  expect(errors).toEqual([]);
});
