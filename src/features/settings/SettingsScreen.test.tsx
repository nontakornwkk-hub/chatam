import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { db } from '../../local/db';
import { testCatalog } from '../sell/test-catalog';
import { SettingsScreen } from './SettingsScreen';

const user = userEvent.setup();
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  await db.setMeta('catalog', testCatalog());
  await db.setMeta('deviceId', 'main');
  render(<SettingsScreen />);
});

it('keeps what was typed while looking at another category', async () => {
  const name = await screen.findByRole('textbox', { name: 'ชื่อร้าน' });
  await user.clear(name);
  await user.type(name, 'ชาตาม');
  await user.click(screen.getByRole('button', { name: 'สมาชิกและแต้ม' }));
  expect(screen.queryByRole('textbox', { name: 'ชื่อร้าน' })).toBeNull();
  expect(screen.getByRole('textbox', { name: 'ลดให้ (บาท)' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'ร้านและคิว' }));
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'ชื่อร้าน' }).value).toBe('ชาตาม');
});
