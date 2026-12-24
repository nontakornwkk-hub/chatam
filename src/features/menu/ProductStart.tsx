import { useState } from 'react';
import type { Catalog, Product } from '../../domain/api';
import { formatBaht } from '../../domain/money';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { groupsOf } from '../../domain/options';

/** ค่าที่เติมให้ในฟอร์มสินค้าใหม่ */
export type Start = Partial<Pick<Product, 'categoryId' | 'optionGroupIds' | 'price'>>;

/** สินค้าที่ใช้ชุดตัวเลือกแบบที่พบบ่อยสุดในหมวด ถ้าเท่ากันใช้ตัวแรก */
function typical(products: Product[]): Product | undefined {
  const keyOf = (p: Product) => p.optionGroupIds.join();
  const count = (p: Product) => products.filter((x) => keyOf(x) === keyOf(p)).length;
  return products.reduce<Product | undefined>((best, p) => (!best || count(p) > count(best) ? p : best), undefined);
}

export function ProductStart({ catalog, onStart, onClose }: { catalog: Catalog; onStart: (start: Start) => void; onClose: () => void }) {
  const [copying, setCopying] = useState(false);
  const [search, setSearch] = useState('');
  const choices = (p: Product) => groupsOf(catalog, p).map((g) => g.name).join(' · ') || 'ไม่มีตัวเลือก';
  const inCategory = (id: string) => catalog.products.filter((p) => p.categoryId === id);
  const presets = catalog.categories.flatMap((c) => {
    const product = typical(inCategory(c.id));
    return product ? [{ ...c, product }] : [];
  });
  const wanted = search.trim().toLocaleLowerCase();
  const shown = catalog.categories.flatMap((c) => inCategory(c.id)).filter((p) => p.name.toLocaleLowerCase().includes(wanted));

  if (copying) return (
    <Dialog key="copy" title="เหมือนเมนูไหน" onClose={onClose}>
      <label className="field flex items-center gap-3 focus-within:outline-2">
        <Icon name="search" />
        <input type="search" aria-label="ค้นหาเมนูที่จะใช้เป็นแบบ" placeholder="ค้นหาเมนู" className="min-h-12 min-w-0 flex-1 bg-transparent outline-none" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <ul className="my-2 divide-y divide-stone-200">
        {shown.map((p) => (
          <li key={p.id}>
            <button type="button" aria-label={`ใช้แบบ ${p.name}`} onClick={() => onStart({ categoryId: p.categoryId, optionGroupIds: p.optionGroupIds, price: p.price })}
              className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left -outline-offset-2 active:bg-brand-soft">
              <span className="min-w-0 flex-1"><span className="block text-lg leading-snug font-semibold">{p.name}</span><span className="block text-sm text-stone-600">{choices(p)}</span></span>
              <span className="font-bold">{formatBaht(p.price)}</span>
            </button>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="py-4 text-center text-stone-600">ไม่พบเมนูที่ค้นหา</p>}
      <div className="sticky -bottom-5 -mx-5 -mb-5 bg-white px-5 pt-3 pb-5"><button type="button" className="btn-soft min-h-14 w-full" onClick={() => { setCopying(false); setSearch(''); }}>กลับไปเลือกแบบ</button></div>
    </Dialog>
  );
  return (
    <Dialog key="start" title="เพิ่มสินค้า" onClose={onClose}>
      <h3 className="mb-2 font-semibold">เริ่มจากแบบไหน</h3>
      <ul className="space-y-2">
        {presets.map(({ id, name, product }) => (
          <li key={id}>
            <button type="button" aria-label={`${name} ${choices(product)}`} onClick={() => onStart({ categoryId: id, optionGroupIds: product.optionGroupIds })}
              className="min-h-16 w-full rounded-2xl border border-stone-300 px-4 py-3 text-left active:bg-brand-soft">
              <span className="block text-lg leading-snug font-semibold">{name}</span><span className="block text-sm text-stone-600">{choices(product)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-soft min-h-14 flex-1" onClick={() => setCopying(true)}>เหมือนเมนูที่มีอยู่</button>
        <button type="button" className="btn-soft min-h-14 flex-1" onClick={() => onStart({})}>เริ่มจากว่างๆ</button>
      </div>
    </Dialog>
  );
}
