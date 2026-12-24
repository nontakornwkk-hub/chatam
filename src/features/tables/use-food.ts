import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import type { Catalog } from '../../domain/api';
import { db } from '../../local/db';
import { isDrink } from '../../ui/pastel';
import type { Food } from './scene';

/** ของที่รอทำของแต่ละโต๊ะ มาจากคิว กดเสร็จแล้วจึงหายเอง */
export function useFood(catalog: Catalog): Map<string, Food[]> {
  const waiting = useLiveQuery(() => db.orders.where('status').equals('waiting').toArray());
  return useMemo(() => {
    const drinks = new Set(catalog.categories.filter((c) => isDrink(c.name)).map((c) => c.id));
    const food = new Map<string, Food[]>();
    for (const o of waiting ?? []) {
      if (!o.table) continue;
      const kinds = o.lines.map((l): Food => (drinks.has(catalog.products.find((p) => p.id === l.productId)?.categoryId ?? '') ? 'cup' : 'fries'));
      food.set(o.table.id, [...new Set([...(food.get(o.table.id) ?? []), ...kinds])].sort().reverse());
    }
    return food;
  }, [waiting, catalog]);
}
