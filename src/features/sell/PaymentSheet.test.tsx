import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { BillMember } from '../../domain/member';
import { PaymentSheet } from './PaymentSheet';
import { testCatalog } from './test-catalog';

const settings = { ...testCatalog().settings, points: { on: true, earnPer: 1000, redeemPoints: 10, redeemValue: 2000 } };
function open(member: BillMember, used = 0) {
  const cart = { lines: [], discount: null, service: 'takeaway' as const, note: '', member, usePoints: used > 0, table: null, delivery: null };
  const price = { subtotal: 4500, discount: 0, total: 4500, member: { phone: member.phone, name: member.name, used, earned: 4 } };
  render(<PaymentSheet cart={cart} price={price} method="cash" blocks={{ cash: null, promptpay: null }} settings={settings} onSold={() => {}} onClose={() => {}} />);
}
const may = { phone: '0812345678', name: 'เมย์', balance: 12, debt: 3000 };

it('shows the points now, from this bill and after it', () => {
  open(may);
  expect(screen.getByRole('group', { name: 'แต้มสมาชิก' }).textContent).toBe('แต้มปัจจุบัน12+ได้จากบิลนี้+4=รวมหลังซื้อ16');
  expect(screen.getByText('สมาชิก เมย์ · หนี้เดิม ฿30.00')).toBeTruthy();
});
it('takes redeemed points off first', () => {
  open(may, 10);
  expect(screen.getByRole('group', { name: 'แต้มสมาชิก' }).textContent).toBe('แต้มหลังแลก2+ได้จากบิลนี้+4=รวมหลังซื้อ6');
});
it('does not guess the total when the old points are unknown', () => {
  open({ phone: may.phone, name: 'เมย์', balance: null });
  expect(screen.getByRole('group', { name: 'แต้มสมาชิก' }).textContent).toBe('แต้มปัจจุบัน–+ได้จากบิลนี้+4=รวมหลังซื้อ–');
});
