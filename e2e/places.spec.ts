import type { Page } from '@playwright/test';
import type { PlaceEdit, PlaceRow } from '../src/domain/place';
import rows from '../src/map/places.json' with { type: 'json' };
import { fakeMaps } from './fake-maps';
import { expect, openApp, test } from './fixtures';

const [ID, NAME, , , LAT, LNG] = (rows as PlaceRow[]).find((r) => r[1] === 'สากแม่สวย')!;

test('the owner adds, renames, moves, hides and removes places on the map', async ({ page, url }) => {
  test.slow(); // วาดแผนที่จริงบนเครื่องที่ไม่มีการ์ดจอใช้เวลา
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const saved = async () => (await (await page.request.post(`${url}/api/shop/places`, { headers: { 'content-type': 'application/json' }, data: {} })).json()) as PlaceEdit[];
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const nameBox = page.getByRole('textbox', { name: 'ชื่อสถานที่' });
  const map = page.getByRole('region', { name: 'แผนที่สถานที่' });
  const middle = async (p: Page = page) => { const b = (await map.boundingBox())!; const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 }; await p.mouse.move(at.x, at.y); return at; };
  const search = (text: string) => page.getByRole('searchbox', { name: 'ค้นหาชื่อสถานที่' }).fill(text);
  await fakeMaps(page);
  await openApp(page, url);
  await page.getByRole('tab', { name: 'ตั้งค่า' }).click();
  await button('สถานที่บนแผนที่').click();
  await button('เปิดแผนที่').click();

  // เพิ่มร้านที่ขาด
  await expect(page.getByText('ยังไม่ได้แก้อะไร')).toBeVisible();
  await button('เพิ่มสถานที่ตรงกลางแผนที่').click();
  await expect(button('บันทึก')).toBeDisabled();
  await nameBox.fill('ร้านทดลอง');
  await page.getByText('ร้านค้า', { exact: true }).click();
  await button('บันทึก').click();
  await expect(page.getByRole('status').getByText('บันทึกแล้ว')).toBeVisible();
  await expect(button(/^ร้านทดลอง ร้านค้า เพิ่มเอง$/)).toBeVisible();
  expect(await saved()).toMatchObject([{ name: 'ร้านทดลอง', kind: 'shop', hidden: false }]);
  // แตะไอคอนบนแผนที่ก็เปิดแก้ได้
  await page.waitForTimeout(1500); // รอแผนที่วาดร้านใหม่
  const icon = await middle();
  await page.mouse.click(icon.x, icon.y);
  await expect(nameBox).toHaveValue('ร้านทดลอง');
  await button('ลบสถานที่').click();
  await button('ยืนยันลบ').click();
  await expect(page.getByText('ลบแล้ว', { exact: true })).toBeVisible();
  expect(await saved()).toEqual([]);

  // เปลี่ยนชื่ออย่างเดียวแล้วซูม จุดต้องไม่ขยับ
  await search(NAME);
  await button(new RegExp(`^${NAME}`)).click();
  await nameBox.fill('ชื่อใหม่');
  const at = await middle();
  await page.mouse.move(at.x + 90, at.y + 60);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(500);
  await button('บันทึก').click();
  await expect(button(/^ชื่อใหม่ .* แก้แล้ว$/)).toBeVisible();
  expect(await saved()).toMatchObject([{ id: ID, name: 'ชื่อใหม่', lat: LAT, lng: LNG }]);

  // ย้ายจุดด้วยการลากแผนที่ ปิดกลางคันต้องถามก่อน
  await button(/^ชื่อใหม่/).click();
  await page.waitForTimeout(800); // แผนที่เลื่อนไปหาร้าน
  await middle();
  await page.mouse.down();
  await page.mouse.move(at.x - 120, at.y, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByText(/^ย้ายจากเดิม \d+ ม\.$/)).toBeVisible();
  await button('ปิด').click();
  await button('แก้ต่อ').click();
  await button('บันทึก').click();
  await expect(page.getByRole('status').getByText('บันทึกแล้ว')).toBeVisible();
  const [there] = await saved();
  expect(there!.lng).toBeGreaterThan(LNG);
  expect(there!.lat).toBeCloseTo(LAT, 4);
  await button(/^ชื่อใหม่/).click();
  await button('กลับเป็นข้อมูลเดิม').click();
  await expect(page.getByText('กลับเป็นข้อมูลเดิมแล้ว')).toBeVisible();
  expect(await saved()).toEqual([]);

  // ซ่อนแล้วยังหาเจอและเอากลับได้
  await search(NAME);
  await button(new RegExp(`^${NAME}`)).click();
  await button('ซ่อนจากแผนที่').click();
  await button(new RegExp(`^${NAME} .* ซ่อนอยู่$`)).click();
  expect(await saved()).toMatchObject([{ id: ID, hidden: true }]);
  await button('แสดงบนแผนที่').click();
  await expect(page.getByText('ยังไม่ได้แก้อะไร')).toBeVisible();
  expect(await saved()).toEqual([]);
  expect(errors).toEqual([]);
});
