import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import type { CatalogRow } from '../../domain/api';
import type { ShopTable } from '../../domain/table';
import { setConnection } from '../../local/connection';
import { db } from '../../local/db';
import { SellScreen } from '../sell/SellScreen';
import { testCatalog } from '../sell/test-catalog';
import { TablesScreen } from './TablesScreen';

const user = userEvent.setup();
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const TABLES: ShopTable[] = [{ id: 't1', name: '1', kind: 'camp', seats: 6, sort: 0 }, { id: 't2', name: '2', kind: 'bar', seats: 3, sort: 1 }];
let server: ShopTable[];

/** เซิร์ฟเวอร์จำลองที่จำโต๊ะได้ */
function serve(online = true) {
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    if (!online) throw new TypeError('offline');
    if (path.endsWith('save_catalog')) {
      const { row } = JSON.parse(init.body as string) as Extract<CatalogRow, { entity: 'table' }>;
      server = [...server.filter((t) => t.id !== row.id), ...(row.archived ? [] : [row])].sort((a, b) => a.sort - b.sort);
      return Response.json({ ok: true });
    }
    if (path.endsWith('get_bootstrap')) return Response.json({ ...testCatalog(), tables: server });
    throw new TypeError('offline');
  }));
}
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  server = TABLES;
  await db.setMeta('catalog', { ...testCatalog(), tables: TABLES });
  await db.setMeta('deviceId', 'main');
  act(() => setConnection('online'));
  serve();
});
const openTable = async (name: string) => { render(<TablesScreen />); await user.click(await screen.findByRole('button', { name })); };

it('puts the table on the bill in one tap and prints it on the receipt', async () => {
  serve(false);
  render(<SellScreen />);
  await user.click(await screen.findByRole('button', { name: /^ชาไทย/ }));
  await user.click(await screen.findByRole('button', { name: /^เพิ่ม/ }));
  await user.click(button('ทานที่ร้าน'));
  await user.click(await screen.findByRole('button', { name: 'โต๊ะ 2' }));
  expect(button('โต๊ะ 2').getAttribute('aria-pressed')).toBe('true');
  await user.click(button(/^เงินสด/));
  await user.click(await screen.findByRole('button', { name: 'พอดี' }));
  await user.click(button(/^ยืนยันรับเงิน/));
  await screen.findByText('ใบเสร็จรับเงิน');
  expect((await db.orders.toArray())[0]).toMatchObject({ service: 'dine_in', table: { id: 't2', name: '2' } });
  expect(screen.getByText('โต๊ะ 2', { selector: 'p' })).toBeTruthy();
});
it('sells without a table, and drops the table when it becomes takeaway', async () => {
  render(<SellScreen />);
  await user.click(await screen.findByRole('button', { name: 'ทานที่ร้าน' }));
  await user.click(await screen.findByRole('button', { name: 'ไม่ระบุโต๊ะ' }));
  await user.click(button('ทานที่ร้าน'));
  await user.click(await screen.findByRole('button', { name: 'โต๊ะ 1' }));
  await user.click(button('กลับบ้าน'));
  expect(button('ทานที่ร้าน').getAttribute('aria-pressed')).toBe('false');
});
it('changes the kind, caps the seats and saves by itself', async () => {
  await openTable('โต๊ะ 1');
  await user.click(button(/^ไม้สี่เหลี่ยม/));
  expect(screen.getByTestId('seats').textContent).toBe('4');
  expect(button('เพิ่มที่นั่ง')).toHaveProperty('disabled', true);
  await user.click(button('ลดที่นั่ง'));
  await waitFor(() => expect(server[0]).toMatchObject({ id: 't1', kind: 'square', seats: 3 }));
  // รอให้โหลดข้อมูลร้านกลับมาก่อน ไม่อย่างนั้นจะไปทับข้อมูลของเทสต์ถัดไป
  await waitFor(async () => expect((await db.getMeta('catalog'))?.tables?.[0]?.seats).toBe(3));
});
it('still saves when the tab is left right after a change', async () => {
  const { unmount } = render(<TablesScreen />);
  await user.click(await screen.findByRole('button', { name: 'โต๊ะ 1' }));
  await user.click(button('ลดที่นั่ง'));
  unmount();
  await waitFor(() => expect(server[0]?.seats).toBe(5));
});
it('adds a table with the next number and deletes it after a second tap', async () => {
  await openTable('เพิ่มโต๊ะ');
  await waitFor(() => expect(server.map((t) => t.name)).toEqual(['1', '2', '3']));
  expect(screen.getByRole('heading', { name: 'โต๊ะ 3' })).toBeTruthy();
  await user.click(button('ลบโต๊ะ'));
  expect(server).toHaveLength(3);
  await user.click(button('ยืนยันลบ'));
  await waitFor(() => expect(server.map((t) => t.name)).toEqual(['1', '2']));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'โต๊ะ 3' })).toBeNull());
});
it('refuses a name that is taken and goes back to the old one', async () => {
  await openTable('โต๊ะ 1');
  const name = screen.getByRole('textbox', { name: 'ชื่อหรือเลขโต๊ะ' });
  await user.clear(name);
  await user.type(name, '2');
  expect((await screen.findByRole('alert')).textContent).toContain('อยู่แล้ว');
  await user.click(button('ดูทุกโต๊ะ'));
  expect(button('โต๊ะ 1')).toBeTruthy();
  expect(server).toEqual(TABLES);
});
it('goes back to what is saved when saving fails', async () => {
  serve(false);
  await openTable('โต๊ะ 1');
  await user.click(button('ลดที่นั่ง'));
  expect(screen.getByTestId('seats').textContent).toBe('5');
  expect((await screen.findByRole('alert')).textContent).toContain('อินเทอร์เน็ต');
  expect(screen.getByTestId('seats').textContent).toBe('6');
});
it('does not delete a table that still has an order waiting', async () => {
  await db.orders.add({ id: 'o', queueNo: 'A001', businessDay: '2026-12-24', source: 'counter', service: 'dine_in', status: 'waiting', lines: [], note: '', subtotal: 0, discount: 0, total: 0,
    payMethod: 'cash', received: 0, createdAt: new Date().toISOString(), doneAt: null, cancelReason: null, member: null, table: { id: 't1', name: '1' } });
  await openTable('โต๊ะ 1 กำลังทำ');
  expect(screen.queryByRole('button', { name: 'ลบโต๊ะ' })).toBeNull();
});
it('shows what a table waits for and finishes it from the tables tab', async () => {
  await db.orders.add({ id: 'o', queueNo: 'A001', businessDay: '2026-12-24', source: 'counter', service: 'dine_in', status: 'waiting', lines: [], note: 'ไม่ใส่หลอด', subtotal: 0, discount: 0, total: 0,
    payMethod: 'cash', received: 0, createdAt: new Date().toISOString(), doneAt: null, cancelReason: null, member: null, table: { id: 't1', name: '1' } });
  render(<TablesScreen />);
  await user.click(await screen.findByRole('button', { name: 'โต๊ะ 1 กำลังทำ' }));
  expect(screen.getByText('ไม่ใส่หลอด')).toBeTruthy();
  await user.click(button('เสร็จ A001'));
  await screen.findByRole('button', { name: 'ลบโต๊ะ' });
  expect((await db.orders.get('o'))?.status).toBe('done');
});
it('offers to set up tables when there are none', async () => {
  await db.setMeta('catalog', testCatalog());
  render(<TablesScreen />);
  await screen.findByText('ยังไม่มีโต๊ะ');
  expect(await screen.findByRole('button', { name: 'เพิ่มโต๊ะ' })).toBeTruthy();
});
