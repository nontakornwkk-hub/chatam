import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { businessDay } from '../../domain/business-day';
import type { Order } from '../../domain/order';
import { db } from '../../local/db';
import { testCatalog } from '../sell/test-catalog';
import { OrderHistory } from './OrderHistory';

const user = userEvent.setup();
const { settings } = testCatalog();
const order = (queueNo: string, over: Partial<Order> = {}): Order => ({
  id: queueNo, queueNo, businessDay: businessDay(new Date(), settings.dayCutoff), source: 'counter', service: 'takeaway', status: 'done',
  lines: [{ id: 'l', productId: 'thai', name: `ชา ${queueNo}`, unitPrice: 4500, qty: 1, note: '', options: [] }],
  note: '', subtotal: 4500, discount: 0, total: 4500, payMethod: 'cash', received: 4500, createdAt: `2026-12-24T05:0${queueNo.at(-1)}:00.000Z`, doneAt: null, cancelReason: null, member: null, ...over });
const detail = () => within(screen.getByRole('region', { name: 'รายละเอียดบิล' }));
const tile = (name: string) => screen.getByRole('group', { name }).textContent;

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
});

it('adds up the day without cancelled bills', async () => {
  await db.orders.bulkAdd([order('A001'), order('A002', { payMethod: 'promptpay', total: 9900 }), order('A003', { status: 'cancelled', cancelReason: 'กดผิด' })]);
  render(<OrderHistory settings={settings} />);
  await screen.findByRole('button', { name: /^ดูบิล A001/ });
  expect(tile('ขายแล้ว')).toContain('2');
  expect(tile('ขายแล้ว')).toContain('ยกเลิก 1 บิล');
  expect(tile('ยอดรวม')).toContain('144');
  expect(tile('เงินสด')).toContain('45');
  expect(tile('พร้อมเพย์')).toContain('99');
});

it('shows the newest bill first, then the one picked, and follows its changes', async () => {
  await db.orders.bulkAdd([order('A001'), order('A002')]);
  render(<OrderHistory settings={settings} />);
  await screen.findByRole('button', { name: /^ดูบิล A001/ });
  expect(detail().getByText(/ชา A002/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: /^ดูบิล A001/ }));
  expect(detail().getByText(/ชา A001/)).toBeTruthy();
  await user.click(detail().getByRole('button', { name: 'กลับเข้าคิว' }));
  await waitFor(() => expect(detail().queryByRole('button', { name: 'กลับเข้าคิว' })).toBeNull());
  expect(detail().getByText(/ชา A001/)).toBeTruthy();
  expect(screen.getByRole('button', { name: /^ดูบิล A001/ }).textContent).toContain('รอทำ');
});

it('offers nothing to do on a cancelled bill', async () => {
  await db.orders.add(order('A001', { status: 'cancelled', cancelReason: 'กดผิด' }));
  render(<OrderHistory settings={settings} />);
  await screen.findByRole('button', { name: /^ดูบิล A001/ });
  expect(detail().getByText(/กดผิด/)).toBeTruthy();
  expect(detail().queryByRole('button', { name: /ยกเลิก|กลับเข้าคิว/ })).toBeNull();
});
