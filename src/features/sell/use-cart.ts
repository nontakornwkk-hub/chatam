import { useCallback, useMemo, useState } from 'react';
import type { Catalog } from '../../domain/api';
import type { CartLine, Discount } from '../../domain/cart';
import type { DeliveryDraft } from '../../domain/delivery';
import type { BillMember } from '../../domain/member';
import type { Satang } from '../../domain/money';
import type { ServiceType } from '../../domain/order';
import type { OrderTable } from '../../domain/table';
import { db } from '../../local/db';

export type CartIssue = { lineId: string } & ({ kind: 'sold_out' } | { kind: 'price_changed'; oldPrice: Satang; newPrice: Satang });
type Bill = { lines: CartLine[]; discount: Discount; service: ServiceType; note: string; member: BillMember | null; usePoints: boolean; table: OrderTable | null; delivery: DeliveryDraft | null };
const EMPTY: Bill = { lines: [], discount: null, service: 'takeaway', note: '', member: null, usePoints: false, table: null, delivery: null };

const cupPrice = (l: CartLine) => l.unitPrice + l.options.reduce((s, o) => s + o.priceDelta, 0);
const sameDrink = (a: CartLine, b: CartLine) =>
  a.productId === b.productId && a.note === b.note && cupPrice(a) === cupPrice(b) &&
  a.options.map((o) => o.optionId).join() === b.options.map((o) => o.optionId).join();

/** รายการเดียวกันในราคาเมนูปัจจุบัน ส่วนที่ไม่อยู่ในเมนูแล้วคงราคาเดิม */
function repriced(line: CartLine, c: Catalog): CartLine {
  return {
    ...line,
    unitPrice: c.products.find((p) => p.id === line.productId)?.price ?? line.unitPrice,
    options: line.options.map((o) => ({ ...o, priceDelta: c.options.find((x) => x.id === o.optionId)?.priceDelta ?? o.priceDelta })),
  };
}

/** เรื่องที่เจ้าของยังไม่ได้ตัดสิน ถามทีละเรื่อง key จำสาเหตุไว้ สาเหตุใหม่จึงถูกถามใหม่ */
function openIssue(line: CartLine, c: Catalog, accepted: string[] = []): { key: string; issue: CartIssue } | null {
  const forSale = (rows: { id: string; soldOut: boolean }[], id: string) => rows.some((r) => r.id === id && !r.soldOut);
  const missing = [
    ...(forSale(c.products, line.productId) ? [] : [line.productId]),
    ...line.options.filter((o) => !forSale(c.options, o.optionId)).map((o) => o.optionId),
  ];
  const [oldPrice, newPrice] = [cupPrice(line), cupPrice(repriced(line, c))];
  const all: { key: string; issue: CartIssue }[] = [];
  if (missing.length > 0) all.push({ key: `out:${missing.join()}`, issue: { lineId: line.id, kind: 'sold_out' } });
  if (oldPrice !== newPrice) all.push({ key: `price:${oldPrice}:${newPrice}`, issue: { lineId: line.id, kind: 'price_changed', oldPrice, newPrice } });
  return all.find((i) => !accepted.includes(i.key)) ?? null;
}

export function useCart(catalog: Catalog) {
  const [bill, setBill] = useState<Bill>(EMPTY);
  // จำว่าเจ้าของตัดสินเรื่องใดไปแล้ว ถ้าราคาเปลี่ยนอีกครั้งจะถามใหม่
  const [accepted, setAccepted] = useState<Record<string, string[]>>({});
  const update = useCallback((change: Partial<Bill> | ((b: Bill) => Partial<Bill>)) =>
    setBill((b) => ({ ...b, ...(typeof change === 'function' ? change(b) : change) })), []);

  const issues = useMemo(() => bill.lines.flatMap((l) => openIssue(l, catalog, accepted[l.id])?.issue ?? []), [bill.lines, catalog, accepted]);

  const clear = () => { setBill(EMPTY); setAccepted({}); };
  const heldRow = () => ({ id: crypto.randomUUID(), heldAt: new Date().toISOString(), ...bill });

  return {
    ...bill,
    issues,
    clear,
    setDiscount: (discount: Discount) => update({ discount }),
    setService: (service: ServiceType) => update((b) => ({ service, table: service === 'dine_in' ? b.table : null })),
    setTable: (table: OrderTable | null) => update({ service: 'dine_in', table }),
    setDelivery: (delivery: DeliveryDraft) => update({ service: 'delivery', delivery, table: null }),
    setNote: (note: string) => update({ note }),
    setMember: (member: BillMember | null) => update({ member, usePoints: false }),
    setUsePoints: (usePoints: boolean) => update({ usePoints }),
    add: (line: CartLine) => update(({ lines }) => {
      const same = lines.find((l) => sameDrink(l, line));
      return { lines: same ? lines.map((l) => (l === same ? { ...l, qty: l.qty + line.qty } : l)) : [...lines, line] };
    }),
    setQty: (id: string, qty: number) => update(({ lines }) => ({ lines: qty <= 0 ? lines.filter((l) => l.id !== id) : lines.map((l) => (l.id === id ? { ...l, qty } : l)) })),
    remove: (id: string) => update(({ lines }) => ({ lines: lines.filter((l) => l.id !== id) })),
    resolve(id: string, choice: 'keep' | 'new_price') {
      const line = bill.lines.find((l) => l.id === id);
      const open = line && openIssue(line, catalog, accepted[id]);
      if (!open) return;
      if (choice === 'keep') setAccepted((a) => ({ ...a, [id]: [...(a[id] ?? []), open.key] }));
      else update(({ lines }) => ({ lines: lines.map((l) => (l.id === id ? repriced(l, catalog) : l)) }));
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
      setBill({ lines: held.lines, discount: held.discount, service: held.service, note: held.note, member: held.member ?? null, usePoints: false, table: held.table ?? null, delivery: held.delivery ?? null });
      setAccepted({});
    },
  };
}
export type Cart = ReturnType<typeof useCart>;
