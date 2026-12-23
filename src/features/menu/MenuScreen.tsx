import { useState } from 'react';
import type { Catalog, Category, Option, OptionGroup, Product } from '../../domain/api';
import { formatBaht } from '../../domain/money';
import { useCatalog } from '../../local/catalog';
import { Switch } from '../../ui/Switch';
import { CategoryForm, GroupForm, OptionForm, ProductForm } from './forms';
import { saveRow } from './save';

type Editing =
  | { kind: 'product'; row: Product | null }
  | { kind: 'category'; row: Category | null }
  | { kind: 'group'; row: OptionGroup | null }
  | { kind: 'option'; row: Option | null; groupId: string };
const VIEWS = [['products', 'สินค้า'], ['options', 'ตัวเลือก'], ['categories', 'หมวด']] as const;

export function MenuScreen() {
  const catalog = useCatalog();
  return catalog ? <Menu catalog={catalog} /> : null;
}

function Menu({ catalog }: { catalog: Catalog }) {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('products');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const close = () => setEditing(null);
  const flip = async (id: string, row: Parameters<typeof saveRow>[0]) => {
    setSaving(id);
    setError(await saveRow(row));
    setSaving(null);
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-4">
        <div className="flex gap-2">
          {VIEWS.map(([id, label]) => (
            <button key={id} aria-pressed={view === id} onClick={() => setView(id)}
              className="btn-soft aria-pressed:border-leaf-700 aria-pressed:bg-leaf-700 aria-pressed:text-white">{label}</button>
          ))}
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}

        {view === 'products' && (
          <>
            <button className="btn-main w-full" disabled={catalog.categories.length === 0} onClick={() => setEditing({ kind: 'product', row: null })}>เพิ่มสินค้า</button>
            {catalog.categories.length === 0 && <p>สร้างหมวดอย่างน้อยหนึ่งหมวดก่อนเพิ่มสินค้า</p>}
            {catalog.categories.map((c) => (
              <section key={c.id}>
                <h2 className="mb-1 text-lg font-bold">{c.name}</h2>
                <ul className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
                  {catalog.products.filter((p) => p.categoryId === c.id).map((p) => (
                    <Item key={p.id} name={p.name} detail={`${formatBaht(p.price)} บาท`} onEdit={() => setEditing({ kind: 'product', row: p })}>
                      <Switch label={`มีขาย ${p.name}`} checked={!p.soldOut} disabled={saving === p.id} onChange={(v) => void flip(p.id, { entity: 'product', row: { ...p, soldOut: !v } })} />
                    </Item>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
        {view === 'options' && (
          <>
            <button className="btn-main w-full" onClick={() => setEditing({ kind: 'group', row: null })}>เพิ่มกลุ่มตัวเลือก</button>
            {catalog.optionGroups.map((g) => (
              <section key={g.id}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">{g.name} <span className="text-base font-normal text-stone-600">{g.required ? 'ต้องเลือก' : `เลือกได้ ${g.maxSelect} อย่าง`}</span></h2>
                  <span className="flex gap-2">
                    <button className="btn-soft" aria-label={`แก้ไขกลุ่ม ${g.name}`} onClick={() => setEditing({ kind: 'group', row: g })}>แก้ไข</button>
                    <button className="btn-soft" aria-label={`เพิ่มใน ${g.name}`} onClick={() => setEditing({ kind: 'option', row: null, groupId: g.id })}>เพิ่ม</button>
                  </span>
                </div>
                <ul className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
                  {catalog.options.filter((o) => o.groupId === g.id).map((o) => (
                    <Item key={o.id} name={o.name} detail={o.priceDelta > 0 ? `+${formatBaht(o.priceDelta)} บาท` : 'ไม่คิดเงิน'} onEdit={() => setEditing({ kind: 'option', row: o, groupId: g.id })}>
                      <Switch label={`มีขาย ${o.name}`} checked={!o.soldOut} disabled={saving === o.id} onChange={(v) => void flip(o.id, { entity: 'option', row: { ...o, soldOut: !v } })} />
                    </Item>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
        {view === 'categories' && (
          <>
            <button className="btn-main w-full" onClick={() => setEditing({ kind: 'category', row: null })}>เพิ่มหมวด</button>
            <ul className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
              {catalog.categories.map((c) => (
                <Item key={c.id} name={c.name} detail={`${catalog.products.filter((p) => p.categoryId === c.id).length} รายการ`} onEdit={() => setEditing({ kind: 'category', row: c })} />
              ))}
            </ul>
          </>
        )}
      </div>
      {editing?.kind === 'product' && <ProductForm catalog={catalog} row={editing.row} onClose={close} />}
      {editing?.kind === 'category' && <CategoryForm catalog={catalog} row={editing.row} onClose={close} />}
      {editing?.kind === 'group' && <GroupForm catalog={catalog} row={editing.row} onClose={close} />}
      {editing?.kind === 'option' && <OptionForm catalog={catalog} row={editing.row} groupId={editing.groupId} onClose={close} />}
    </div>
  );
}

function Item({ name, detail, onEdit, children }: { name: string; detail: string; onEdit: () => void; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 p-3">
      <span className="min-w-0 flex-1"><span className="block text-lg font-semibold">{name}</span><span className="text-stone-600">{detail}</span></span>
      {children}
      <button className="btn-soft" aria-label={`แก้ไข ${name}`} onClick={onEdit}>แก้ไข</button>
    </li>
  );
}
