import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

it('offers a reload instead of a blank page', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Broken = () => { throw new Error('boom'); };
  render(<ErrorBoundary><Broken /></ErrorBoundary>);
  expect(screen.getByRole('alert').textContent).toContain('บิลที่บันทึกแล้วไม่หาย');
  expect(screen.getByRole('button', { name: 'เปิดแอปใหม่' })).toBeTruthy();
});
