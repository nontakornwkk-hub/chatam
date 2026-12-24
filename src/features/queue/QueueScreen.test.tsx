import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Order } from '../../domain/order';
import { setConnection } from '../../local/connection';
import { db } from '../../local/db';
import { testCatalog } from '../sell/test-catalog';
import { QueueScreen } from './QueueScreen';

const user = userEvent.setup();
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const order = (queueNo: string, minutes: number, over: Partial<Order> = {}): Order => ({
  id: queueNo, queueNo, businessDay: '2026-12-23', source: 'counter', service: 'dine_in', status: 'waiting',
  lines: [{ id: 'l', productId: 'thai', name: 'ชาไทย', unitPrice: 4500, qty: 2, note: 'แยกน้ำแข็ง',
    options: [{ optionId: 's', groupName: 'ความหวาน', name: 'หวาน 50%', priceDelta: 0 }, { optionId: 'p', groupName: 'ท็อปปิ้ง', name: 'ไข่มุก', priceDelta: 1000 }] }],
  note: 'รีบ', subtotal: 11000, discount: 0, total: 11000, payMethod: 'cash', received: 11000, createdAt: ago(minutes), doneAt: null, cancelReason: null, member: null, ...over });
const cards = () => screen.queryAllByRole('article').map((c) => c.getAttribute('aria-label'));

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  await db.setMeta('catalog', testCatalog());
  act(() => setConnection('online'));
});
afterEach(() => vi.useRealTimers());

it('shows the oldest first with everything needed to make it', async () => {
  await db.orders.bulkAdd([order('A002', 1), order('A001', 3), order('A000', 9, { status: 'done', doneAt: ago(40) })]);
  render(<QueueScreen onSell={() => {}} />);
  await waitFor(() => expect(cards()).toEqual(['คิว A001', 'คิว A002']));
  const card = within(screen.getByRole('article', { name: 'คิว A001' }));
  for (const text of ['A001', '2 ชิ้น', '3 นาที', 'หวาน 50%', 'ไข่มุก', 'แยกน้ำแข็ง', 'รีบ', 'ทานที่ร้าน']) expect(card.getByText(text, { exact: false })).toBeTruthy();
});
it('changes colour at 5 and 10 minutes while open', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  await db.orders.add(order('A001', 4.95));
  render(<QueueScreen onSell={() => {}} />);
  const level = () => screen.getByRole('article').getAttribute('data-level');
  await waitFor(() => expect(level()).toBe('ok'));
  act(() => void vi.advanceTimersByTime(10_000));
  expect(level()).toBe('warn');
  act(() => void vi.advanceTimersByTime(5 * 60_000));
  expect(level()).toBe('late');
});
it('finishes in one tap and can undo to the same place', async () => {
  await db.orders.bulkAdd([order('A001', 3), order('A002', 1)]);
  render(<QueueScreen onSell={() => {}} />);
  await user.click(await screen.findByRole('button', { name: 'เสร็จ A001' }));
  await waitFor(() => expect(cards()).toEqual(['คิว A002']));
  await user.click(await screen.findByRole('button', { name: 'ย้อนกลับ A001' }));
  await waitFor(() => expect(cards()).toEqual(['คิว A001', 'คิว A002']));
  expect((await db.outbox.toArray()).map((r) => r.op)).toMatchObject([{ status: 'done' }, { status: 'waiting' }]);
});
it('cancels only with a reason, and says what to give back', async () => {
  await db.orders.add(order('A001', 3, { payMethod: 'promptpay', received: null }));
  render(<QueueScreen onSell={() => {}} />);
  await user.click(await screen.findByRole('button', { name: 'ยกเลิก A001' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/คืนเงินลูกค้า 110 บาท/)).toBeTruthy();
  expect(dialog.getByText(/โอนคืนในแอปธนาคาร/)).toBeTruthy();
  const confirm = dialog.getByRole('button', { name: 'ยืนยันยกเลิกบิล' }) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  await user.click(dialog.getByRole('radio', { name: 'อื่น ๆ' }));
  expect(confirm.disabled).toBe(true);
  await user.type(dialog.getByLabelText('เหตุผล'), 'แก้วหก');
  await user.click(confirm);
  await waitFor(() => expect(cards()).toEqual([]));
  expect(await db.orders.get('A001')).toMatchObject({ status: 'cancelled', cancelReason: 'แก้วหก' });
});
it('says when the connection is lost', async () => {
  render(<QueueScreen onSell={() => {}} />);
  expect(screen.queryByText(/ขาดการเชื่อมต่อ/)).toBeNull();
  act(() => setConnection('offline'));
  expect(await screen.findByText(/ขาดการเชื่อมต่อ/)).toBeTruthy();
});
it('adds up what to make across every waiting bill', async () => {
  const line = order('x', 0).lines[0]!;
  await db.orders.bulkAdd([
    order('A001', 3, { lines: [line, { ...line, id: 'g', productId: 'green', name: 'ชาเขียว', qty: 1 }] }),
    order('A002', 1, { lines: [{ ...line, qty: 3, options: [] }] }),
    order('A000', 9, { status: 'done', doneAt: ago(1) }),
  ]);
  render(<QueueScreen onSell={() => {}} />);
  const rows = () => within(screen.getByRole('region', { name: 'ต้องทำรวม' })).queryAllByRole('listitem').map((r) => r.textContent);
  await waitFor(() => expect(rows()).toEqual(['5ชาไทย', '1ชาเขียว']));
  await user.click(screen.getByRole('button', { name: 'เสร็จ A001' }));
  await waitFor(() => expect(rows()).toEqual(['3ชาไทย']));
});
it('keeps the last three finished bills within reach', async () => {
  await db.orders.bulkAdd([1, 2, 3, 4].map((n) => order(`A00${n}`, 20, { status: 'done', doneAt: ago(n) })));
  render(<QueueScreen onSell={() => {}} />);
  const undo = () => screen.queryAllByRole('button', { name: /^ย้อนกลับ/ }).map((b) => b.getAttribute('aria-label'));
  await waitFor(() => expect(undo()).toEqual(['ย้อนกลับ A001', 'ย้อนกลับ A002', 'ย้อนกลับ A003']));
  await user.click(screen.getByRole('button', { name: 'ย้อนกลับ A002' }));
  await waitFor(() => expect(cards()).toEqual(['คิว A002']));
});
it('leads back to selling when nothing is waiting', async () => {
  const onSell = vi.fn();
  render(<QueueScreen onSell={onSell} />);
  await user.click(await screen.findByRole('button', { name: 'ไปหน้าขาย' }));
  expect(onSell).toHaveBeenCalledOnce();
});
it('shows the table and moves the order to another one', async () => {
  await db.setMeta('catalog', { ...testCatalog(), tables: [{ id: 't1', name: '1', kind: 'camp', seats: 4, sort: 0 }, { id: 't2', name: '2', kind: 'bar', seats: 2, sort: 1 }] });
  await db.orders.add(order('A001', 1, { table: { id: 't1', name: '1' } }));
  render(<QueueScreen onSell={() => {}} />);
  await user.click(await screen.findByRole('button', { name: 'โต๊ะ 1 แตะเพื่อเปลี่ยน' }));
  await user.click(await screen.findByRole('button', { name: 'โต๊ะ 2' }));
  await screen.findByRole('button', { name: 'โต๊ะ 2 แตะเพื่อเปลี่ยน' });
  expect((await db.outbox.toArray())[0]?.op).toMatchObject({ kind: 'set_table', orderId: 'A001', table: { id: 't2', name: '2' } });
});
