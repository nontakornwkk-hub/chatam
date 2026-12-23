import type { Satang } from './money';

export type CartOption = { optionId: string; groupName: string; name: string; priceDelta: Satang };
export type CartLine = {
  id: string;
  productId: string;
  name: string;
  unitPrice: Satang;
  options: CartOption[];
  qty: number;
  note: string;
};
export type Discount = { kind: 'baht'; value: Satang } | { kind: 'percent'; value: number } | null;

export function lineTotal(line: CartLine): Satang {
  return (line.unitPrice + line.options.reduce((sum, o) => sum + o.priceDelta, 0)) * line.qty;
}

/** ส่วนลดเปอร์เซ็นต์ปัดเป็นบาทเต็ม และส่วนลดไม่เกินราคารวม */
export function priceCart(lines: CartLine[], discount: Discount): { subtotal: Satang; discount: Satang; total: Satang } {
  const subtotal = lines.reduce((sum, l) => sum + lineTotal(l), 0);
  const wanted =
    discount === null ? 0 : discount.kind === 'baht' ? discount.value : Math.round((subtotal * discount.value) / 10000) * 100;
  const applied = Math.min(subtotal, Math.max(0, wanted));
  return { subtotal, discount: applied, total: subtotal - applied };
}

export function changeDue(total: Satang, received: Satang): Satang | null {
  return received < total ? null : received - total;
}
