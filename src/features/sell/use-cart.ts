import { useCallback, useMemo, useState } from 'react';
import type { Catalog } from '../../domain/api';
import type { CartLine, Discount } from '../../domain/cart';
import type { Satang } from '../../domain/money';
import type { ServiceType } from '../../domain/order';
import { db } from '../../local/db';

export type CartIssue = { lineId: string } & ({ kind: 'sold_out' } | { kind: 'price_changed'; oldPrice: Satang; newPrice: Satang });
type Bill = { lines: CartLine[]; discount: Discount; service: ServiceType; note: string };
const EMPTY: Bill = { lines: [], discount: null, service: 'takeaway', note: '' };

const cupPrice = (l: CartLine) => l.unitPrice + l.options.reduce((s, o) => s + o.priceDelta, 0);
const sameDrink = (a: CartLine, b: CartLine) =>
  a.productId === b.productId && a.note === b.note && cupPrice(a) === cupPrice(b) &&
  a.options.map((o) => o.optionId).join() === b.options.map((o) => o.optionId).join();

/** รายการเดียวกันในราคาเมนูปัจจุบัน หรือ null ถ้าขายไม่ได้แล้ว */
function repriced(line: CartLine, c: Catalog): CartLine | null {
  const product = c.products.find((p) => p.id === line.productId && !p.soldOut);
  const options = line.options.map((o) => {
    const now = c.options.find((x) => x.id === o.optionId && !x.soldOut);
    return now && { ...o, priceDelta: now.priceDelta };
  });
  if (!product || options.some((o) => !o)) return null;
  return { ...line, unitPrice: product.price, options: options as CartLine['options'] };
}

function issueOf(line: CartLine, c: Catalog): CartIssue | null {
  const now = repriced(line, c);
  if (!now) return { lineId: line.id, kind: 'sold_out' };
  return cupPrice(now) === cupPrice(line) ? null : { lineId: line.id, kind: 'price_changed', oldPrice: cupPrice(line), newPrice: cupPrice(now) };
}

export function useCart(catalog: Catalog) {
  const [bill, setBill] = useState<Bill>(EMPTY);
  // จำว่าเจ้าของตัดสินเรื่องใดไปแล้ว ถ้าราคาเปลี่ยนอีกครั้งจะถามใหม่
  const [accepted, setAccepted] = useState<Record<string, string>>({});
  const update = useCallback((change: Partial<Bill> | ((b: Bill) => Partial<Bill>)) =>
    setBill((b) => ({ ...b, ...(typeof change === 'function' ? change(b) : change) })), []);

  const issues = useMemo(() => bill.lines.flatMap((l) => {
    const issue = issueOf(l, catalog);
    return issue && accepted[l.id] !== JSON.stringify(issue) ? [issue] : [];
  }), [bill.lines, catalog, accepted]);

  const clear = () => { setBill(EMPTY); setAccepted({}); };
  const heldRow = () => ({ id: crypto.randomUUID(), heldAt: new Date().toISOString(), ...bill });

  return {
    ...bill,
    issues,
    clear,
    setDiscount: (discount: Discount) => update({ discount }),
    setService: (service: ServiceType) => update({ service }),
    setNote: (note: string) => update({ note }),
    add: (line: CartLine) => update(({ lines }) => {
      const same = lines.find((l) => sameDrink(l, line));
      return { lines: same ? lines.map((l) => (l === same ? { ...l, qty: l.qty + line.qty } : l)) : [...lines, line] };
    }),
    setQty: (id: string, qty: number) => update(({ lines }) => ({ lines: qty <= 0 ? lines.filter((l) => l.id !== id) : lines.map((l) => (l.id === id ? { ...l, qty } : l)) })),
    remove: (id: string) => update(({ lines }) => ({ lines: lines.filter((l) => l.id !== id) })),
    resolve(id: string, choice: 'keep' | 'new_price') {
      const line = bill.lines.find((l) => l.id === id);
      const issue = line && issueOf(line, catalog);
      if (!line || !issue) return;
      if (choice === 'keep') setAccepted((a) => ({ ...a, [id]: JSON.stringify(issue) }));
      else update(({ lines }) => ({ lines: lines.map((l) => (l.id === id ? (repriced(l, catalog) ?? l) : l)) }));
    },
    async hold() {
      if (bill.lines.length === 0) return;
      await db.heldBills.add(heldRow());
      clear();
    },
    /** เรียกบิลที่พักไว้ ถ้ามีบิลค้างอยู่จะพักให้ก่อน */
    async resume(id: string) {
      const held = await db.transaction('rw', db.heldBills, async () => {
        const row = await db.heldBills.get(id);
        if (!row) return null;
        if (bill.lines.length > 0) await db.heldBills.add(heldRow());
        await db.heldBills.delete(id);
        return row;
      });
      if (!held) return;
      setBill({ lines: held.lines, discount: held.discount, service: held.service, note: held.note });
      setAccepted({});
    },
  };
}
export type Cart = ReturnType<typeof useCart>;
