import { expect, it } from 'vitest';
import type { CartLine } from './cart';
import { canRedeem, formatPhone, memberName, parsePhone, type PointRules, priceSale } from './member';

const rules: PointRules = { on: true, earnPer: 1000, redeemPoints: 100, redeemValue: 5000 };
const line: CartLine = { id: 'l', productId: 'p', name: 'ชา', unitPrice: 4500, qty: 2, note: '', options: [] };
const bill = (balance: number | null, usePoints = true) => ({ lines: [line], discount: null, member: { phone: '0812345678', name: 'เมย์', balance }, usePoints });

it('reads Thai phone numbers however they are typed', () => {
  expect(['081-234 5678', '+66812345678', '02 123 4567'].map(parsePhone)).toEqual(['0812345678', '0812345678', '021234567']);
  expect(['', '1234', '812345678', '08123456789', '08x2345678'].map(parsePhone)).toEqual([null, null, null, null, null]);
  expect(formatPhone('0812345678')).toBe('081-234-5678');
  expect(memberName({ name: '', phone: '0812345678' })).toBe('สมาชิก 5678');
});
it('earns from what was paid, in whole points', () => {
  expect(priceSale(bill(0, false), rules)).toEqual({ subtotal: 9000, discount: 0, total: 9000, member: { phone: '0812345678', name: 'เมย์', used: 0, earned: 9 } });
  expect(priceSale({ ...bill(100), discount: { kind: 'baht', value: 550 } }, rules)).toEqual({ subtotal: 9000, discount: 5550, total: 3450, member: { phone: '0812345678', name: 'เมย์', used: 100, earned: 3 } });
});
it('redeems only with enough known points and a big enough bill', () => {
  expect([bill(100), bill(99), bill(null), { ...bill(100), lines: [{ ...line, qty: 1 }] }].map((b) => canRedeem(b, rules))).toEqual(['ready', 'points', 'offline', 'total']);
  expect(priceSale(bill(99), rules)).toMatchObject({ discount: 0, member: { used: 0 } });
});
it('does nothing without a member or while points are off', () => {
  expect(priceSale({ ...bill(500), member: null }, rules)).toMatchObject({ total: 9000, member: null });
  expect(priceSale(bill(500), { ...rules, on: false })).toMatchObject({ total: 9000, member: null });
});
it('gives one point per drink and a free drink in cup mode', () => {
  const cup: PointRules = { ...rules, mode: 'cup', cups: 10 };
  const drinks = new Set(['p']);
  const fries = { ...line, id: 'f', productId: 'fries', unitPrice: 3000, qty: 1 };
  const small = { ...line, id: 's', unitPrice: 3500, qty: 1 };
  expect(priceSale({ ...bill(9), lines: [line, fries] }, cup, drinks)).toMatchObject({ total: 12000, member: { used: 0, earned: 2, kind: 'cup' } });
  // ฟรีแก้วที่ถูกที่สุด และแก้วฟรีไม่ได้แต้ม
  expect(priceSale({ ...bill(10), lines: [line, small, fries] }, cup, drinks)).toMatchObject({ discount: 3500, total: 12000, member: { used: 10, earned: 2 } });
  expect(canRedeem({ ...bill(10), lines: [fries] }, cup, drinks)).toBe('total');
});
