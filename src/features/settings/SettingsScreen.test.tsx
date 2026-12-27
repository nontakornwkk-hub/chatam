import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Catalog } from '../../domain/api';
import { db } from '../../local/db';
import { testCatalog } from '../sell/test-catalog';
import { DEFAULT_SOUND, readSound } from '../tables/chime';
import type { Draft } from './form';
import { SettingsScreen } from './SettingsScreen';

// ตัวจำลองไม่มีผืนวาดรูป ภาพจริงตรวจในเบราว์เซอร์
vi.mock('./line-menu-image', () => ({ drawMenu: () => Promise.resolve(), menuJpeg: () => 'x' }));
const user = userEvent.setup();
const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const go = (name: string) => user.click(within(screen.getByRole('navigation', { name: 'หมวดตั้งค่า' })).getByRole('button', { name }));
const retype = async (name: string, text: string) => { await user.clear(box(name)); await user.type(box(name), text); };
const shopWith = (settings: Partial<Catalog['settings']>): Catalog => {
  const c = testCatalog();
  return { ...c, settings: { ...c.settings, delivery: { times: ['10:00'], capacity: 10, fee: 2000, phone: '', days: [0, 1, 2, 3, 4, 5, 6], closeMin: 0, freeOver: 0, km: null }, map: { shop: null }, qrOpen: true, line: { hasSecret: false, hasToken: false, name: '', picture: '', ready: false, hasLoginId: false, hasLoginSecret: false, loginOk: false, outOn: true, doneOn: true, outText: 'ออกแล้ว', doneText: 'เสร็จแล้ว' }, ...settings } };
};
let server: Catalog;
let calls: [string, Record<string, unknown>][];
let online: boolean;

/** แท็บอื่นของแอปแทนด้วยปุ่มสลับ */
function Shop() {
  const [draft, setDraft] = useState<Draft>({});
  const [here, setHere] = useState(true);
  return <><button onClick={() => setHere(!here)}>สลับแท็บ</button>{here && <SettingsScreen draft={draft} onDraft={setDraft} update={null} onTables={() => setHere(false)} />}</>;
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  localStorage.clear();
  server = shopWith({});
  calls = [];
  online = true;
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    if (!online) throw new TypeError('offline');
    const fn = path.split('/').at(-1)!;
    if (fn === 'get_bootstrap') return Response.json(server);
    const args = JSON.parse(init.body as string) as Record<string, unknown>;
    calls.push([fn, args]);
    if (fn === 'save_settings') server = { ...server, settings: { ...server.settings, ...args } };
    return Response.json({ ok: true });
  }));
  await db.setMeta('catalog', server);
  await db.setMeta('deviceId', 'main');
  render(<Shop />);
  await screen.findByRole('textbox', { name: 'ชื่อร้าน' });
});

it('shows only the twelve categories that do something', () => {
  const nav = screen.getByRole('navigation', { name: 'หมวดตั้งค่า' });
  expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['ร้าน', 'สั่งล่วงหน้า', 'รอบส่ง', 'สมาชิกและแต้ม', 'ชำระเงิน', 'จัดส่ง', 'สถานที่บนแผนที่', 'คิว', 'โต๊ะ', 'LINE', 'เสียง', 'อุปกรณ์']);
});

it('keeps what was typed while looking at another category or another tab', async () => {
  await retype('ชื่อร้าน', 'ชาตาม');
  await go('สมาชิกและแต้ม');
  expect(screen.queryByRole('textbox', { name: 'ชื่อร้าน' })).toBeNull();
  await retype('ลดให้ (บาท)', '70');
  await user.click(button('สลับแท็บ'));
  await user.click(button('สลับแท็บ'));
  expect((await screen.findByRole<HTMLInputElement>('textbox', { name: 'ชื่อร้าน' })).value).toBe('ชาตาม');
  await go('สมาชิกและแต้ม');
  expect(box('ลดให้ (บาท)').value).toBe('70');
});

it('saves every changed category with one button, and nothing else', async () => {
  expect(button('บันทึกการเปลี่ยนแปลง').disabled).toBe(true);
  await retype('ชื่อร้าน', 'ชาตาม');
  await go('คิว');
  await retype('เป็นสีแดงเมื่อรอเกิน (นาที)', '12');
  await go('สมาชิกและแต้ม');
  await retype('ลดให้ (บาท)', '70');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  expect((await screen.findByRole('status', { name: 'ผลการบันทึก' })).textContent).toBe('บันทึกแล้ว');
  expect(calls).toEqual([
    ['save_settings', { shopName: 'ชาตาม', promptpayId: '0899999999', dayCutoff: '04:00', warnMin: 5, lateMin: 12 }],
    ['save_point_rules', { on: true, earnPer: 1000, redeemPoints: 100, redeemValue: 7000, mode: 'baht', cups: 10 }],
  ]);
});

it('goes to the category with the mistake instead of saving', async () => {
  await go('ชำระเงิน');
  await retype('หมายเลขพร้อมเพย์', '123');
  await go('คิว');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  expect(box('หมายเลขพร้อมเพย์').value).toBe('123');
  expect(screen.getByRole('alert').textContent).toContain('ยังไม่ได้บันทึก');
  await go('ร้าน');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(calls).toEqual([]);
});

it('asks before throwing away what was typed', async () => {
  await retype('ชื่อร้าน', 'ชาตาม');
  await user.click(button('ยกเลิก'));
  await user.click(button('แก้ต่อ'));
  expect(box('ชื่อร้าน').value).toBe('ชาตาม');
  await user.click(button('ยกเลิก'));
  await user.click(button('ทิ้งที่แก้ไว้'));
  expect(box('ชื่อร้าน').value).toBe('ร้านทดสอบ');
  expect(button('บันทึกการเปลี่ยนแปลง').disabled).toBe(true);
});

it('does not undo what another device saved meanwhile', async () => {
  await retype('ชื่อร้าน', 'ชาตาม');
  server = shopWith({ warnMin: 7 });
  await act(() => db.setMeta('catalog', server));
  await go('คิว');
  await waitFor(() => expect(box('เป็นสีเหลืองเมื่อรอเกิน (นาที)').value).toBe('7'));
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  await waitFor(() => expect(calls[0]?.[1]).toMatchObject({ shopName: 'ชาตาม', warnMin: 7 }));
});

it('keeps the typed text when the internet is gone', async () => {
  online = false;
  await retype('ชื่อร้าน', 'ชาตาม');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  expect((await screen.findByRole('alert')).textContent).toContain('ต้องต่ออินเทอร์เน็ต');
  expect(box('ชื่อร้าน').value).toBe('ชาตาม');
});

it('saves the shop phone with the delivery rules it belongs to', async () => {
  await user.type(box('เบอร์ร้าน'), '021234567');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  await waitFor(() => expect(calls).toEqual([['save_delivery_rules', { ...server.settings.delivery, days: [0, 1, 2, 3, 4, 5, 6], phone: '021234567' }]]));
});

it('needs the shop pin before charging by distance', async () => {
  await go('จัดส่ง');
  await user.click(screen.getByRole('radio', { name: 'ตามระยะ กม.' }));
  await go('ร้าน');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  expect(screen.getByText('คิดตามระยะต้องปักหมุดร้านก่อน')).toBeTruthy();
  expect(calls).toEqual([]);
});

it('pauses QR orders and opens the tables tab', async () => {
  await go('โต๊ะ');
  await user.click(screen.getByRole('switch', { name: 'รับออเดอร์จากมือถือลูกค้า' }));
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  await waitFor(() => expect(calls).toEqual([['set_qr_open', { open: false }]]));
  await user.click(button('ไปจัดโต๊ะ'));
  expect(screen.queryByRole('navigation', { name: 'หมวดตั้งค่า' })).toBeNull();
});

it('keeps the sound choice on this device, even without internet', async () => {
  online = false;
  await go('เสียง');
  fireEvent.change(screen.getByRole('slider', { name: 'ระดับเสียง' }), { target: { value: '90' } });
  await user.selectOptions(screen.getByRole('combobox', { name: 'ลูกค้าแนบสลิปแล้ว' }), 'ติ๊งสั้น');
  await user.click(screen.getByRole('switch', { name: 'เตือนซ้ำทุก 30 วินาที' }));
  await user.click(screen.getByRole('switch', { name: 'ปิดเสียงช่วงเวลาที่กำหนด' }));
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  await screen.findByRole('status', { name: 'ผลการบันทึก' });
  expect(readSound()).toEqual({ ...DEFAULT_SOUND, volume: 90, claim: 'ding', repeat: false, quiet: true });
});

it('takes the LINE Login codes only as a pair, and not the ones from the other channel', async () => {
  await go('LINE');
  const [id, secret] = [screen.getByLabelText<HTMLInputElement>('Channel ID (LINE Login)'), screen.getByLabelText<HTMLInputElement>('Channel secret (LINE Login)')];
  await user.type(id, '1234567890');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  expect(calls).toEqual([]);
  await user.type(secret, 'cd'.repeat(16));
  await user.type(screen.getByLabelText('Channel secret'), 'cd'.repeat(16));
  expect(screen.getByText('รหัสนี้เป็นของ Messaging API ใช้ของช่อง LINE Login')).toBeTruthy();
  await user.clear(screen.getByLabelText('Channel secret'));
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  await screen.findByRole('status', { name: 'ผลการบันทึก' });
  expect(calls[0]).toEqual(['save_line', { loginId: '1234567890', loginSecret: 'cd'.repeat(16), outOn: true, doneOn: true, outText: 'ออกแล้ว', doneText: 'เสร็จแล้ว' }]);
  expect(secret.value).toBe('');
});
it('sends the LINE codes once, hides them, and stops a cut-off one', async () => {
  await go('LINE');
  expect(screen.getByRole('status', { name: 'สถานะ LINE' }).textContent).toBe('ยังไม่ได้เชื่อม');
  const [secret, token] = [screen.getByLabelText<HTMLInputElement>('Channel secret'), screen.getByLabelText<HTMLInputElement>('Channel access token')];
  expect(secret.type).toBe('password');
  await user.type(token, 'short');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  expect(screen.getByText('รหัสไม่ครบ คัดลอกใหม่ทั้งบรรทัด')).toBeTruthy();
  expect(calls).toEqual([]);
  await user.type(secret, 'ab'.repeat(16));
  await user.clear(token);
  await user.type(token, 'made-up/'.repeat(8));
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  await screen.findByRole('status', { name: 'ผลการบันทึก' });
  expect(calls[0]).toEqual(['save_line', { secret: 'ab'.repeat(16), token: 'made-up/'.repeat(8), outOn: true, doneOn: true, outText: 'ออกแล้ว', doneText: 'เสร็จแล้ว' }]);
  expect(token.value).toBe('');
});

it('sets the pickup rounds and a discount code, and refuses rounds that never come', async () => {
  await go('สั่งล่วงหน้า');
  fireEvent.change(screen.getByLabelText('รอบสุดท้าย'), { target: { value: '09:00' } });
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  expect(screen.getByText(/รอบสุดท้ายต้องมาหลังรอบแรก/)).toBeTruthy();
  expect(calls).toEqual([]);
  fireEvent.change(screen.getByLabelText('รอบสุดท้าย'), { target: { value: '18:00' } });
  await user.click(button('เพิ่มโค้ด'));
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  expect(calls).toEqual([]); // โค้ดยังว่าง
  await user.type(box('โค้ด'), 'fries10');
  await user.type(box('ลดกี่บาท'), '10');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  await screen.findByRole('status', { name: 'ผลการบันทึก' });
  expect(calls).toEqual([
    ['save_pickup', { on: true, ship: true, from: '10:00', to: '18:00', step: 30, capacity: 10, pieceMin: 2 }],
    ['save_promos', { promos: [{ code: 'FRIES10', kind: 'baht', value: 1000, min: 0, max: 0, ends: '' }] }],
  ]);
});

it('switches points to one per cup', async () => {
  await go('สมาชิกและแต้ม');
  await user.click(screen.getByRole('radio', { name: 'แก้วละ 1 แต้ม' }));
  await retype('ครบกี่แต้มได้ฟรี 1 แก้ว', '8');
  await user.click(button('บันทึกการเปลี่ยนแปลง'));
  await waitFor(() => expect(calls[0]?.[1]).toMatchObject({ mode: 'cup', cups: 8 }));
});
