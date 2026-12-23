import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Catalog } from '../../domain/api';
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
    const exact = await screen.findByRole('button', { name: 'พอดี' });
    act(() => { exact.click(); exact.click(); });
    await screen.findByText('ใบเสร็จรับเงิน');
    expect(await db.orders.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
    expect((await db.orders.toArray())[0]).toMatchObject({ queueNo: 'A001', total: 4500, received: 4500, status: 'waiting' });
    expect((await db.counters.toArray())[0]!.last).toBe(1);
    await user.click(button('บิลใหม่'));
    expect(screen.getByText('ยังไม่มีรายการ')).toBeTruthy();
  });
  it('gives change for typed cash and refuses too little', async () => {
    await open();
    await addThai();
    await user.click(button(/^เงินสด/));
    const input = await screen.findByLabelText('รับเงินมา (บาท)');
    await user.type(input, '40');
    expect(button('รับเงิน')).toHaveProperty('disabled', true);
    await user.clear(input);
    await user.type(input, '60');
    await user.click(button('รับเงิน'));
    expect(await screen.findByText('เงินทอน 15 บาท')).toBeTruthy();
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
