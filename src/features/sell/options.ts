import type { Catalog, OptionGroup, Product } from '../../domain/api';
import type { CartLine } from '../../domain/cart';

export const groupsOf = (c: Catalog, p: Product): OptionGroup[] =>
  p.optionGroupIds.flatMap((id) => c.optionGroups.filter((g) => g.id === id));
export const optionsOf = (c: Catalog, g: OptionGroup) => c.options.filter((o) => o.groupId === g.id);

/** กลุ่มหนึ่งมีได้ 20 ตัวเลือก เลือกได้ 20 จึงเท่ากับไม่จำกัด */
export const MAX_OPTIONS = 20;
export const limitText = (g: OptionGroup) => {
  const count = g.maxSelect >= MAX_OPTIONS ? 'เลือกได้ไม่จำกัด' : `เลือกได้ ${g.maxSelect} อย่าง`;
  return !g.required ? count : g.maxSelect === 1 ? 'ต้องเลือก' : `ต้องเลือก ${count}`;
};

export function defaultSelection(c: Catalog, p: Product): string[] {
  return groupsOf(c, p).flatMap((g) => optionsOf(c, g).filter((o) => g.defaultOptionIds.includes(o.id) && !o.soldOut).slice(0, g.maxSelect).map((o) => o.id));
}

export function toggleOption(c: Catalog, g: OptionGroup, selected: string[], optionId: string): string[] {
  const inGroup = selected.filter((id) => c.options.some((o) => o.id === id && o.groupId === g.id));
  if (selected.includes(optionId)) return g.required && inGroup.length === 1 ? selected : selected.filter((id) => id !== optionId);
  if (c.options.find((o) => o.id === optionId)?.soldOut) return selected;
  if (g.maxSelect === 1) return [...selected.filter((id) => !inGroup.includes(id)), optionId];
  return inGroup.length >= g.maxSelect ? selected : [...selected, optionId];
}

export const missingGroups = (c: Catalog, p: Product, selected: string[]) =>
  groupsOf(c, p).filter((g) => g.required && !optionsOf(c, g).some((o) => selected.includes(o.id)));

/** จำชื่อและราคา ณ ตอนเลือกไว้ในบิล */
export function makeLine(c: Catalog, productId: string, selected: string[], qty: number, note: string): CartLine {
  const product = c.products.find((p) => p.id === productId)!;
  const options = groupsOf(c, product).flatMap((g) =>
    optionsOf(c, g).filter((o) => selected.includes(o.id)).map((o) => ({ optionId: o.id, groupName: g.name, name: o.name, priceDelta: o.priceDelta })));
  return { id: crypto.randomUUID(), productId, name: product.name, unitPrice: product.price, options, qty, note: note.trim() };
}
