import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog } from '../../domain/api';
import type { Backend } from '../../backend';
import { businessDay } from '../../domain/business-day';
import { refreshCatalog } from '../../local/catalog';
import { setConnection } from '../../local/connection';
import { db } from '../../local/db';
import { SellScreen } from './SellScreen';
import { testCatalog } from './test-catalog';

const user = userEvent.setup();
const button = (name: string | RegExp) => screen.getByRole('button', { name });
async function open(options: { device?: string; online?: boolean; change?: (c: Catalog) => void } = {}) {
  const catalog = testCatalog();
  options.change?.(catalog);
  await db.setMeta('catalog', catalog);
  await db.setMeta('deviceId', options.device ?? 'main');
  act(() => setConnection(options.online === false ? 'offline' : 'online'));
  render(<SellScreen />);
  await screen.findByRole('button', { name: /^ชาไทย/ });
}
async function payExact() {
  await user.click(await screen.findByRole('button', { name: 'พอดี' }));
  await user.click(button(/^ยืนยันรับเงิน/));
}
async function addThai() {
  await user.click(button(/^ชาไทย/));
  await user.click(await screen.findByRole('button', { name: /^เพิ่ม/ }));
}
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
});

describe('selling', () => {
  it('blocks sold-out drinks and options', async () => {
    await open();
    expect(button(/^ชาเขียว.*หมด/)).toHaveProperty('disabled', true);
    await user.click(button(/^ชาไทย/));
    expect(await screen.findByRole('checkbox', { name: /พุดดิ้ง.*หมด/ })).toHaveProperty('disabled', true);
  });
  it('makes one bill from a double tap, with one queue number', async () => {
    await open();
    await addThai();
    await user.click(button(/^เงินสด/));
    await user.click(await screen.findByRole('button', { name: 'พอดี' }));
    const confirm = button(/^ยืนยันรับเงิน/);
    act(() => { confirm.click(); confirm.click(); });
    await screen.findByText('ใบเสร็จรับเงิน');
    expect(await db.orders.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
    expect((await db.orders.toArray())[0]).toMatchObject({ queueNo: 'A001', total: 4500, received: 4500, status: 'waiting' });
    expect((await db.counters.toArray())[0]!.last).toBe(1);
    await user.click(button('บิลใหม่'));
    expect(screen.getByText('แตะเมนูเพื่อเริ่มขาย')).toBeTruthy();
  });
  it('gives change for typed cash and refuses too little', async () => {
    await open();
    await addThai();
    await user.click(button(/^เงินสด/));
    const input = await screen.findByLabelText('รับเงินสดมา (บาท)');
    await user.type(input, '40');
    expect(screen.getByRole('status').textContent).toBe('ยังขาดอีก฿5.00');
    expect(button(/^ยืนยันรับเงิน/)).toHaveProperty('disabled', true);
    await user.clear(input);
    await user.type(input, '60.');
    expect(screen.getByRole('status').textContent).toBe('เงินทอน฿15.00');
    await user.click(button(/^ยืนยันรับเงิน/));
    expect(await screen.findByText('เงินทอน 15 บาท')).toBeTruthy();
  });
  it('takes part cash and the rest by PromptPay', async () => {
    await open();
    await addThai();
    await user.click(button(/^เงินสด/));
    await user.click(button('เงินสด + พร้อมเพย์'));
    expect(button('ใส่ยอดเงินสดที่รับมาก่อน')).toHaveProperty('disabled', true);
    await user.click(button('+20'));
    expect(screen.getByRole('status').textContent).toBe('ส่วนที่จ่ายพร้อมเพย์฿25.00');
    expect(button(/^ยืนยันรับเงิน/)).toHaveProperty('disabled', true); // QR ยังไม่ขึ้น
    await screen.findByRole('img', { name: 'QR พร้อมเพย์ 25 บาท' });
    expect(await db.orders.count()).toBe(0);
    await user.click(button(/^ยืนยันรับเงิน/));
    await screen.findByText('ใบเสร็จรับเงิน');
    expect((await db.orders.toArray())[0]).toMatchObject({ payMethod: 'mixed', received: 2000, total: 4500 });
  });
  it('counts a split payment whose cash covers the bill as cash, with change', async () => {
    await open();
    await addThai();
    await user.click(button(/^เงินสด/));
    await user.click(button('เงินสด + พร้อมเพย์'));
    await user.click(button('+50'));
    expect(screen.getByRole('status').textContent).toBe('เงินทอน฿5.00');
    expect(screen.queryByRole('img', { name: /^QR/ })).toBeNull();
    await user.click(button(/^ยืนยันรับเงิน/));
    await screen.findByText('เงินทอน 5 บาท');
    expect((await db.orders.toArray())[0]).toMatchObject({ payMethod: 'cash', received: 5000 });
  });
  it('confirms PromptPay with Enter once the code shows', async () => {
    await open();
    await addThai();
    await user.click(button(/^เงินสด/));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'พร้อมเพย์' }));
    await screen.findByRole('img', { name: 'QR พร้อมเพย์ 45 บาท' });
    await user.keyboard('{Enter}');
    await screen.findByText('ใบเสร็จรับเงิน');
    expect((await db.orders.toArray())[0]).toMatchObject({ payMethod: 'promptpay' });
  });
  it('cannot sell on credit before a member is picked', async () => {
    await open();
    await addThai();
    await user.click(button(/^เงินสด/));
    expect(button('ติดหนี้ (เลือกสมาชิกก่อน)')).toHaveProperty('disabled', true);
  });
  it('blocks payment until a changed price is settled', async () => {
    await open();
    await addThai();
    const dearer = testCatalog(); dearer.products[0]!.price = 5000;
    await act(() => db.setMeta('catalog', dearer));
    await user.click(await screen.findByRole('button', { name: 'ใช้ราคาใหม่' }));
    await waitFor(() => expect(button(/^เงินสด/)).toHaveProperty('disabled', false));
    expect(screen.getByTestId('cart-total').textContent).toBe('50');
    const dearest = testCatalog(); dearest.products[0]!.price = 6000;
    await act(() => db.setMeta('catalog', dearest));
    await screen.findByRole('button', { name: 'ใช้ราคาเดิม' });
    expect(button(/^เงินสด/)).toHaveProperty('disabled', true);
  });
});

describe('when payment is not possible', () => {
  const cash = () => button(/^เงินสด/) as HTMLButtonElement;
  const promptpay = () => button(/^พร้อมเพย์/) as HTMLButtonElement;
  it('main device offline: cash only', async () => {
    await open({ online: false });
    await addThai();
    expect([cash().disabled, promptpay().disabled]).toEqual([false, true]);
    expect(screen.getByText('พร้อมเพย์ใช้ไม่ได้ตอนไม่มีเน็ต')).toBeTruthy();
  });
  it('other device offline: nothing', async () => {
    await open({ online: false, device: 'phone' });
    await addThai();
    expect([cash().disabled, promptpay().disabled]).toEqual([true, true]);
    expect(screen.getByText('ขายออฟไลน์ได้เฉพาะเครื่องหลัก')).toBeTruthy();
  });
  it('no PromptPay without an ID', async () => {
    await open({ change: (c) => { c.settings.promptpayId = ''; } });
    await addThai();
    expect([cash().disabled, promptpay().disabled]).toEqual([false, true]);
    expect(screen.getByText('ยังไม่ได้ใส่หมายเลขพร้อมเพย์ในหน้าตั้งค่า')).toBeTruthy();
  });
  it('no PromptPay for a free bill', async () => {
    await open();
    await addThai();
    await user.click(button('ส่วนลด'));
    const dialog = within(await screen.findByRole('dialog', { name: 'ส่วนลด' }));
    await user.type(dialog.getByLabelText('จำนวน'), '100');
    await user.click(dialog.getByRole('radio', { name: 'เปอร์เซ็นต์' }));
    await user.click(dialog.getByRole('button', { name: 'ใช้ส่วนลด' }));
    expect(screen.getByTestId('cart-total').textContent).toBe('0');
    expect([cash().disabled, promptpay().disabled]).toEqual([false, true]);
  });
});

it('finds a drink by part of its name, whatever category is open', async () => {
  await db.setMeta('catalog', testCatalog());
  render(<SellScreen />);
  const box = await screen.findByRole('searchbox', { name: 'ค้นหาเมนู' });
  await userEvent.type(box, 'ชาไ');
  expect(screen.getByRole('button', { name: /^ชาไทย/ })).toBeTruthy();
  await userEvent.clear(box);
  await userEvent.type(box, 'ไม่มีแน่');
  expect(screen.queryByRole('button', { name: /^ชาไทย/ })).toBeNull();
  expect(screen.getByText('ไม่พบเมนูที่ค้นหา')).toBeTruthy();
});

describe('paying on a slow connection', () => {
  const slow = () => {
    let fail = () => {};
    vi.stubGlobal('fetch', vi.fn(() => new Promise((_, no) => { const before = fail; fail = () => { before(); no(new TypeError('offline')); }; })));
    return () => fail();
  };
  it('cannot be closed and paid twice before the bill is saved', async () => {
    const fail = slow();
    await open();
    await addThai();
    await user.click(button(/^เงินสด/));
    await payExact();
    await user.click(button('ปิด'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fail();
    await screen.findByText('ใบเสร็จรับเงิน');
    expect(await db.orders.count()).toBe(1);
  });
  it('empties the cart once saved, while the other device still waits for a number', async () => {
    const fail = slow();
    await open({ device: 'phone' });
    await addThai();
    await user.click(button(/^เงินสด/));
    await payExact();
    expect(await screen.findByText(/บันทึกบิลแล้ว/)).toBeTruthy();
    expect(screen.getByText('แตะเมนูเพื่อเริ่มขาย')).toBeTruthy();
    await user.click(button('ปิด'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await db.orders.count()).toBe(1);
    await act(async () => fail());
  });
});

it('never reuses a number after the main device moved away and back', async () => {
  let last = 15;
  const asked = vi.fn();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (!String(url).endsWith('last_queue_no')) throw new TypeError('offline');
    asked();
    return Response.json({ last });
  }));
  await db.counters.put({ day: businessDay(new Date(), '04:00'), last: 10 });
  await open();
  const sellOne = async () => {
    await addThai();
    await user.click(button(/^เงินสด/));
    await payExact();
    const title = (await screen.findByRole('heading', { name: /^คิว A/ })).textContent;
    await user.click(button('บิลใหม่'));
    return title;
  };
  expect(await sellOne()).toBe('คิว A016');
  expect(await sellOne()).toBe('คิว A017');
  expect(asked).toHaveBeenCalledTimes(1);
  last = 30; // อีกเครื่องเป็นเครื่องหลักชั่วคราวแล้วขายต่อ
  await act(() => refreshCatalog({ call: async () => testCatalog() } as unknown as Backend));
  expect(await sellOne()).toBe('คิว A031');
});

it('survives a drink leaving the menu while its options are open', async () => {
  await open();
  await user.click(button(/^ชาไทย/));
  await screen.findByRole('button', { name: /^เพิ่ม/ });
  const gone = testCatalog(); gone.products = gone.products.slice(1);
  await act(() => db.setMeta('catalog', gone));
  expect(await screen.findByText('เมนูนี้เลิกขายแล้ว')).toBeTruthy();
  await user.click(await screen.findByRole('button', { name: 'ปิด' }));
  expect(screen.getByText('แตะเมนูเพื่อเริ่มขาย')).toBeTruthy();
});

describe('members', () => {
  const reply = (balance: () => number | null) => vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (!/(find_member|list_members|pin_member)$/.test(url)) throw new TypeError('offline');
    const points = balance();
    const member = points === null ? null : { id: 'm', phone: '0812345678', name: 'เมย์', points, bills: 1, spent: 0, joinedAt: new Date().toISOString(), lastAt: null, pinned: false };
    return new Response(JSON.stringify({ member, members: member ? [member] : [], ok: true }), { headers: { 'content-type': 'application/json' } });
  }));
  /** action ว่าง = สมาชิกเดิม กด Enter แล้วใช้ได้เลย */
  async function pick(action?: string) {
    await addThai();
    await user.click(await screen.findByRole('button', { name: 'อีกชิ้น ชาไทย' }));
    await user.click(button('เลือกสมาชิก'));
    await user.type(await screen.findByLabelText('ค้นหาสมาชิก'), '081-234-5678{Enter}');
    if (action) await user.click(await screen.findByRole('button', { name: action }));
    await screen.findByRole('group', { name: 'สมาชิกของบิลนี้' });
  }
  const total = () => screen.getByTestId('cart-total').textContent;
  it('uses points for money off and earns on what is paid', async () => {
    reply(() => 120);
    await open();
    await pick();
    await user.click(button('ใช้ 100 แต้ม ลด 50 บาท'));
    expect(total()).toBe('40');
    await user.click(button(/^เงินสด/));
    await payExact();
    expect(await screen.findByText('เมย์ ได้ 4 แต้ม รวม 24 แต้ม')).toBeTruthy();
    expect((await db.orders.toArray())[0]).toMatchObject({ subtotal: 9000, discount: 5000, total: 4000, member: { phone: '0812345678', used: 100, earned: 4 } });
  });
  it('does not take money at the lower price when the points are gone', async () => {
    let points = 120;
    reply(() => points);
    await open();
    await pick();
    await user.click(button('ใช้ 100 แต้ม ลด 50 บาท'));
    points = 20;
    await user.click(button(/^เงินสด/));
    expect(await screen.findByText(/ไม่พอแล้ว/)).toBeTruthy();
    expect(total()).toBe('90');
    expect(await db.orders.count()).toBe(0);
  });
  it('counts points spent on a bill that is not sent yet', async () => {
    reply(() => 120);
    await open();
    await pick();
    await user.click(button('ใช้ 100 แต้ม ลด 50 บาท'));
    await user.click(button(/^เงินสด/));
    await payExact();
    await user.click(await screen.findByRole('button', { name: 'บิลใหม่' }));
    await pick();
    expect(screen.getByText('เมย์ · 24 แต้ม')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^ใช้ 100/ })).toBeNull();
  });
  it('signs up a new number with the bill, and earns without a connection', async () => {
    reply(() => null);
    await open();
    await pick('สมัครและใช้ในบิลนี้');
    expect(screen.getByText('สมาชิก 5678 · 0 แต้ม')).toBeTruthy();
    await user.click(button('เอา สมาชิก 5678 ออกจากบิล'));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await user.click(button('เลือกสมาชิก'));
    await user.type(await screen.findByLabelText('ค้นหาสมาชิก'), '0812345678{Enter}');
    await user.click(await screen.findByRole('button', { name: 'สะสมแต้มให้เบอร์นี้' }));
    expect(screen.queryByRole('button', { name: /^ใช้ 100/ })).toBeNull();
    await user.click(button(/^เงินสด/));
    await payExact();
    expect(await screen.findByText('สมาชิก 5678 ได้ 9 แต้ม')).toBeTruthy();
  });
  it('picks from the list with one tap, and says so when a pin is not saved', async () => {
    reply(() => 120);
    await open();
    await addThai();
    await user.click(button('เลือกสมาชิก'));
    const row = await screen.findByRole('button', { name: 'ใช้ เมย์ 120 แต้ม แลกได้' });
    expect(within(row).getByText('สมัครใหม่')).toBeTruthy();
    await user.click(button('ปักหมุด เมย์'));
    expect(button('ปักหมุด เมย์').getAttribute('aria-pressed')).toBe('true');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await user.click(button('ปักหมุด เมย์'));
    expect((await screen.findByRole('alert')).textContent).toContain('ปักหมุดไม่สำเร็จ');
    expect(button('ปักหมุด เมย์').getAttribute('aria-pressed')).toBe('true');
    await user.click(row);
    expect(screen.getByText('เมย์ · 120 แต้ม')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('waits for the last mobile digit before offering to sign up', async () => {
    reply(() => null);
    await open();
    await user.click(button('เลือกสมาชิก'));
    await user.type(await screen.findByLabelText('ค้นหาสมาชิก'), '081234567');
    expect(await screen.findByText('ไม่พบสมาชิกที่ค้นหา')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'สมัครและใช้ในบิลนี้' })).toBeNull();
    await user.keyboard('8{Enter}');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/ชื่อเล่น/)));
  });
  it('hides members while points are off', async () => {
    await open({ change: (c) => { c.settings.points.on = false; } });
    await addThai();
    expect(screen.queryByRole('button', { name: 'เลือกสมาชิก' })).toBeNull();
  });
});
