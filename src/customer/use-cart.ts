import { useMemo } from 'react';
import { type CartLine, lineTotal } from '../domain/cart';
import { linesFrom, MAX_LINES, MAX_QTY, type ShopMenu, type WantedLine } from '../domain/table-order';
import { useStored } from './use-stored';

export const wantedOf = (l: CartLine): WantedLine => ({ productId: l.productId, optionIds: l.options.map((o) => o.optionId), qty: l.qty, note: l.note });
const sameItem = (a: CartLine, b: CartLine) => JSON.stringify({ ...wantedOf(a), qty: 0 }) === JSON.stringify({ ...wantedOf(b), qty: 0 });

export function useCart(code: string, menu: ShopMenu) {
  const [lines, setLines] = useStored<CartLine[]>(`chatam-cart-${code}`, []);
  /** ราคาและของหมดตามเมนูล่าสุดเสมอ gone คือรายการที่สั่งไม่ได้แล้ว */
  const items = useMemo(() => lines.map((line) => {
    const fresh = linesFrom(menu, [wantedOf(line)])?.[0];
    return { line: fresh ? { ...fresh, id: line.id } : line, gone: !fresh };
  }), [lines, menu]);
  /** คืนข้อความเมื่อเพิ่มไม่ได้ */
  const add = (line: CartLine): string | null => {
    const same = lines.find((l) => sameItem(l, line));
    if (!same && lines.length >= MAX_LINES) return `สั่งได้ครั้งละไม่เกิน ${MAX_LINES} รายการ`;
    setLines(same ? lines.map((l) => (l === same ? { ...l, qty: Math.min(MAX_QTY, l.qty + line.qty) } : l)) : [...lines, line]);
    return null;
  };
  const setQty = (id: string, qty: number) => setLines(qty < 1 ? lines.filter((l) => l.id !== id) : lines.map((l) => (l.id === id ? { ...l, qty } : l)));
  /** แก้แล้วเหมือนรายการอื่นให้รวมกัน */
  const replace = (id: string, line: CartLine) => {
    const same = lines.find((l) => l.id !== id && sameItem(l, line));
    setLines(same ? lines.filter((l) => l.id !== id).map((l) => (l === same ? { ...l, qty: Math.min(MAX_QTY, l.qty + line.qty) } : l)) : lines.map((l) => (l.id === id ? { ...line, id } : l)));
  };
  const counts = new Map<string, number>();
  for (const l of lines) counts.set(l.productId, (counts.get(l.productId) ?? 0) + l.qty);
  return {
    items, counts, add, replace, setQty, clear: () => setLines([]),
    total: items.reduce((s, c) => s + (c.gone ? 0 : lineTotal(c.line)), 0), count: lines.reduce((s, l) => s + l.qty, 0),
  };
}
export type Cart = ReturnType<typeof useCart>;
