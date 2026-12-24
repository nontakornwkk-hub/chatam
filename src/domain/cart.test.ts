import { describe, expect, it } from 'vitest';
import { type CartLine, changeDue, lineTotal, priceCart } from './cart';
import { formatBaht } from './money';

const tea: CartLine = {
  id: 'l1', productId: 'p1', name: 'ชาไทย', unitPrice: 4500, qty: 2, note: '',
  options: [{ optionId: 'o1', groupName: 'ท็อปปิ้ง', name: 'ไข่มุก', priceDelta: 1000 }],
};

describe('pricing', () => {
  it('adds options to every cup', () => expect(lineTotal(tea)).toBe(11000));
  it('totals a cart without a discount', () =>
    expect(priceCart([tea], null)).toEqual({ subtotal: 11000, discount: 0, total: 11000 }));
  it('takes a baht discount', () => expect(priceCart([tea], { kind: 'baht', value: 2000 }).total).toBe(9000));
  it('rounds a percent discount half-up to a whole baht', () =>
    expect(priceCart([{ ...tea, qty: 1 }], { kind: 'percent', value: 10 })).toEqual({ subtotal: 5500, discount: 600, total: 4900 }));
  it('caps a discount at the subtotal', () => {
    expect(priceCart([tea], { kind: 'baht', value: 99900 }).total).toBe(0);
    expect(priceCart([{ ...tea, qty: 1, unitPrice: 4550 }], { kind: 'percent', value: 100 }).total).toBe(0);
  });
  it('totals an empty cart as zero', () => expect(priceCart([], null).total).toBe(0));
  it('gives change, or null when the cash is short', () => {
    expect(changeDue(5500, 10000)).toBe(4500);
    expect(changeDue(5500, 5500)).toBe(0);
    expect(changeDue(5500, 5000)).toBeNull();
  });
  it('formats baht', () => expect([5500, 5550, 120000].map(formatBaht)).toEqual(['55', '55.50', '1,200']));
});
