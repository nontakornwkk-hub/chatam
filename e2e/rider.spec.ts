import type { Page } from '@playwright/test';
import type { DeliveryView } from '../src/domain/delivery';
import type { Order } from '../src/domain/order';
import { fakeMaps } from './fake-maps';
import { expect, openApp, test } from './fixtures';

const shots = process.env.SHOTS; // มีค่านี้ใช้แผนที่จริงจากเน็ต
const DAY = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
const SHOP = { lat: 13.7466, lng: 100.5347 };
const snap = async (page: Page, name: string) => {
  if (!shots) return;
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${shots}/rider-${name}.png` });
};
async function slide(page: Page, name: string, share = 1) {
  const box = (await page.getByRole('region', { name: 'งานส่ง' }).getByRole('button', { name }).boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 30 + (box.width - 60) * share, box.y + 30, { steps: 6 });
  await page.mouse.up();
}

test('rides a round of four homes in the order of the road', async ({ page, url, context }) => {
  test.slow(); // วาดแผนที่จริงบนเครื่องที่ไม่มีการ์ดจอใช้เวลา
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const rpc = async <T>(fn: string, data: object = {}) => {
    const res = await page.request.post(`${url}/api/rpc/${fn}`, { headers: { 'content-type': 'application/json' }, data });
    expect(res.status(), fn).toBe(200);
    return (await res.json()) as T;
  };
  const apply = (op: object) => rpc('apply_op', { op: { opId: crypto.randomUUID(), at: new Date().toISOString(), ...op } });
  await rpc('save_delivery_rules', { times: ['23:30'], capacity: 9, fee: 0, phone: '0812345678' });
  await rpc('save_map', { shop: SHOP });
  // คีย์เรียงมั่ว ตามทางคือ A003 A001 A004 และ A002 ไม่มีหมุด
  const homes = [['A001', 'เมย์', 0.012, 0.004], ['A002', 'นัท', null, 0], ['A003', 'บีม', 0.005, 0.002], ['A004', 'ฝน', 0.02, 0.009]] as const;
  const id: Record<string, string> = {};
  for (const [queueNo, name, lng, lat] of homes) {
    id[queueNo] = crypto.randomUUID();
    await apply({ kind: 'create_order', deviceId: 'd1', order: {
      id: id[queueNo], queueNo, source: 'counter', service: 'delivery', note: queueNo === 'A003' ? 'ถึงแล้วโทรหา' : '', subtotal: 4500, discount: 0, total: 4500, payMethod: 'promptpay', received: null, member: null, table: null,
      lines: [{ id: crypto.randomUUID(), productId: 'p1', name: 'ชาไทย', unitPrice: 4500, qty: 1, note: '', options: [] }],
      delivery: { day: DAY, depart: '23:30', name, phone: '0899999999', address: `บ้าน${name} ซอยทดลอง`, mapUrl: '', fee: 0 },
    } });
    if (lng !== null) await rpc('set_pin', { orderId: id[queueNo], spot: { lat: SHOP.lat + lat, lng: SHOP.lng + lng } });
    if (queueNo !== 'A004') await apply({ kind: 'set_status', orderId: id[queueNo], status: 'done' });
    await new Promise((r) => setTimeout(r, 5));
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(['geolocation'], { origin: url });
  await context.setGeolocation({ latitude: SHOP.lat, longitude: SHOP.lng });
  if (!shots) await fakeMaps(page);
  await openApp(page, url);
  await page.getByRole('tab', { name: 'จัดส่ง', exact: true }).click();

  // เรียงตามทางให้เอง บ้านไม่มีหมุดอยู่ท้าย และออกไม่ได้จนกว่าจะทำเสร็จ
  const view = page.getByRole('dialog', { name: 'หน้าคนส่ง รอบ 23:30' });
  const panel = page.getByRole('region', { name: 'จุดส่งของรอบ' });
  const order = async (...names: string[]) => { for (const [i, n] of names.entries()) await expect(panel.getByRole('article').nth(i)).toHaveAccessibleName(`จุดส่ง ${n}`); };
  const more = async (bill: string, action: string) => {
    await panel.getByRole('button', { name: `เพิ่มเติม ${bill}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: action, exact: true }).click();
  };
  await order('A003', 'A001', 'A004', 'A002');
  await expect(panel.getByRole('article', { name: 'จุดส่ง A002' })).toContainText('ปักหมุด');
  await expect(panel.getByText('6.0 กม. · ขี่ราว 30 นาที')).toBeVisible();
  await expect(page.getByRole('button', { name: 'จุดที่ 1 A003' })).toBeVisible();
  const leave = panel.getByRole('button', { name: 'ออกส่ง 4 จุด' });
  await expect(leave).toBeDisabled();
  // ทำเสร็จจากหน้านี้ได้เลย ไม่ต้องสลับไปหน้าคิว
  await expect(leave).toContainText('รอทำ A004 ก่อน');
  await panel.getByRole('button', { name: 'ทำเสร็จ A004' }).click();
  await expect(panel.getByText('ทำเสร็จ 4/4')).toBeVisible();
  await expect(leave).toBeEnabled();
  await snap(page, '1-before');
  if (shots) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await snap(page, '1-before-wide');
    await page.setViewportSize({ width: 390, height: 844 });
  }

  // สลับเองแล้วปิดเปิดใหม่ ต้องไม่ถูกเรียงทับ
  await more('A004', 'เลื่อนขึ้นหนึ่งจุด');
  await order('A003', 'A004', 'A001', 'A002');
  await page.getByRole('tab', { name: 'คิว', exact: true }).click();
  await page.getByRole('tab', { name: 'จัดส่ง', exact: true }).click();
  await order('A003', 'A004', 'A001', 'A002');
  await panel.getByRole('button', { name: 'เรียงตามทาง' }).click();
  await order('A003', 'A001', 'A004', 'A002');

  // เช็กของครบแล้ว เหลือถามเรื่องลิงก์อย่างเดียว
  for (const n of ['A001', 'A002', 'A003', 'A004']) await panel.getByRole('button', { name: `ของขึ้นรถแล้ว ${n}` }).click();
  await expect(panel.getByText('ขึ้นรถ 4/4')).toBeVisible();
  await leave.click();
  await expect(page.getByText(/ยังไม่ได้เช็กของ/)).toHaveCount(0);
  await expect(page.getByText('ยังไม่ได้ส่งลิงก์ 4 บ้าน')).toBeVisible();
  await page.getByRole('button', { name: 'ออกส่งเลย' }).click();
  const next = (name: string) => view.getByRole('article', { name: `จุดถัดไป ${name}` });
  await expect(next('A003')).toContainText('จุดที่ 1 จาก 4');
  await expect(next('A003')).toContainText('ถึงแล้วโทรหา');
  await expect(next('A003').getByRole('heading', { name: '10 นาที', exact: true })).toBeVisible();
  await expect(next('A003').getByRole('link', { name: /^นำทางไป A003/ })).toHaveAttribute('href', /destination=13\.7486/);
  await expect(view.getByRole('img', { name: 'ตำแหน่งของคุณ' })).toBeVisible();
  await context.setGeolocation({ latitude: SHOP.lat, longitude: SHOP.lng + 0.003 });
  await expect(next('A003').getByRole('heading', { name: '6 นาที', exact: true })).toBeVisible();
  // ลูกค้าเห็นตำแหน่งจากหน้านี้เอง ไม่ต้องมีแอปอื่น
  await expect(next('A003').getByText('ลูกค้าเห็นตำแหน่งคุณอยู่')).toBeVisible();
  const { code } = (await rpc<Order>('get_order', { id: id.A003 })).delivery!;
  await expect(async () => {
    const seen = await (await page.request.post(`${url}/api/shop/delivery`, { headers: { 'content-type': 'application/json' }, data: { code } })).json() as DeliveryView;
    expect(seen.rider?.lng).toBeCloseTo(SHOP.lng + 0.003, 5);
  }).toPass({ timeout: 12_000 });
  const ahead = view.getByRole('status', { name: 'ทางข้างหน้า' });
  await expect(ahead).toContainText('เลี้ยวซ้าย เข้า ถนนทดลอง');
  await expect(ahead).toContainText('อีก 220 เมตร');
  await snap(page, '2-next');
  await view.getByRole('button', { name: 'ดูทั้งทาง' }).click();
  await view.getByRole('button', { name: 'ย่อรายละเอียด' }).click();
  await expect(next('A003').getByText('จ่ายแล้ว 45 บาท')).toHaveCount(0);
  await snap(page, '2-whole');
  await view.getByRole('button', { name: 'ดูรายละเอียดจุดส่ง' }).click();
  await view.getByRole('button', { name: 'ตามตัวฉัน' }).click();

  // แตะหรือเลื่อนไม่สุดยังไม่นับว่าส่งแล้ว
  await slide(page, 'ส่งแล้ว A003', 0);
  await slide(page, 'ส่งแล้ว A003', 0.4);
  await expect(next('A003')).toBeVisible();
  await slide(page, 'ส่งแล้ว A003');
  await expect(next('A001')).toContainText('จุดที่ 2 จาก 4');
  await expect(view.getByText('A003 ส่งแล้ว')).toBeVisible();
  await snap(page, '3-second');
  await view.getByRole('button', { name: 'ย้อนกลับ' }).click();
  await expect(next('A003')).toBeVisible();
  // ลูกค้าขอเลื่อน เก็บไว้ท้ายรอบ แล้วเปลี่ยนใจ
  await view.getByRole('button', { name: 'ไว้ส่งท้ายสุด A003' }).click();
  await expect(next('A001')).toBeVisible();
  await view.getByRole('button', { name: 'ดูทุกจุด' }).click();
  await view.getByRole('button', { name: 'ไป A003 ก่อน' }).click();
  await slide(page, 'ส่งแล้ว A003');
  await expect(next('A001')).toBeVisible();

  // มือถือโหลดหน้าใหม่หลังกลับจากแอปนำทาง ต้องกลับมาที่งานเดิม แม้ไม่มีเน็ต
  await page.reload();
  await expect(next('A001')).toBeVisible();
  await view.getByRole('button', { name: 'ปิดหน้าคนส่ง' }).click();
  await expect(panel.getByRole('button', { name: 'ส่งแล้ว A001' })).toBeVisible();
  await snap(page, '4-panel');
  if (shots) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await snap(page, '4-panel-wide');
    await page.setViewportSize({ width: 390, height: 844 });
  }
  // อีกเครื่องกดส่งแล้วระหว่างเปิดเมนูค้างไว้ การ์ดย้ายที่ แต่เมนูต้องไม่หาย
  await panel.getByRole('button', { name: 'เพิ่มเติม A004' }).click();
  await apply({ kind: 'set_delivery', orderId: id.A001, status: 'delivered', reason: null });
  await expect(panel.getByText('เหลือ 2 จุด', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('dialog').getByRole('button', { name: 'ส่งไม่ได้', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ปิด', exact: true }).click();
  await apply({ kind: 'set_delivery', orderId: id.A001, status: 'pending', reason: null });
  await expect(panel.getByRole('button', { name: 'ส่งแล้ว A001' })).toBeVisible({ timeout: 15_000 });
  await panel.getByRole('button', { name: 'เปิดหน้าคนส่ง' }).click();
  await view.getByRole('button', { name: 'ดูทุกจุด' }).click();
  await snap(page, '4-list');
  await view.getByRole('button', { name: 'ไป A004 ก่อน' }).click();
  await expect(next('A004')).toBeVisible();
  await context.setOffline(true);
  await slide(page, 'ส่งแล้ว A004');
  await view.getByRole('button', { name: 'ส่งไม่ได้ A001' }).click();
  await page.getByText('โทรไม่ติด').click();
  await page.getByRole('button', { name: 'บันทึกว่าส่งไม่ได้' }).click();
  await expect(next('A002').getByText('ยังไม่มีหมุด นำทางจากที่อยู่แทน')).toBeVisible();
  await context.setOffline(false);
  await view.getByRole('button', { name: 'ส่งแล้ว A002' }).press('Enter');
  await expect(view.getByText('ส่งแล้ว 3 จุด · ส่งไม่ได้ 1 จุด')).toBeVisible();
  await snap(page, '5-done');
  await expect(async () => {
    const bill = await rpc<Order>('get_order', { id: id.A002 });
    expect(bill.delivery!.status).toBe('delivered');
  }).toPass({ timeout: 15_000 });
  await view.getByRole('button', { name: 'กลับถึงร้าน' }).click();
  await expect(view).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the map is there before there is anything to deliver', async ({ page, url }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  if (!shots) await fakeMaps(page);
  await openApp(page, url);
  await page.getByRole('tab', { name: 'จัดส่ง', exact: true }).click();
  await expect(page.getByRole('region', { name: 'แผนที่รอบส่ง' })).toBeVisible();
  await expect(page.getByText('ยังไม่มีรอบส่ง')).toBeVisible();
  await snap(page, '0-empty');
  await page.getByRole('button', { name: 'ตั้งตำแหน่งร้าน' }).click();
  await expect(page.getByRole('dialog', { name: 'ตำแหน่งร้าน' })).toBeVisible();
  await page.getByRole('button', { name: 'ปิด', exact: true }).click();
});
