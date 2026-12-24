import { type ReactNode, useState } from 'react';
import type { Catalog, Category, OptionGroup, Product } from '../../domain/api';
import { formatBaht } from '../../domain/money';
import { useCatalog } from '../../local/catalog';
import { Icon } from '../../ui/Icon';
import { ProductPhoto } from '../../ui/ProductPhoto';
import { Switch } from '../../ui/Switch';
import { limitText } from '../sell/options';
import { CategoryForm, NewProduct, ProductForm } from './forms';
import { GroupForm } from './GroupForm';
import { saveRow } from './save';

type Editing =
  | { kind: 'product'; row: Product | null }
  | { kind: 'category'; row: Category | null }
  | { kind: 'group'; row: OptionGroup | null; addRow?: boolean };
type SetSoldOut = (id: string, row: Parameters<typeof saveRow>[0]) => void;
const VIEWS = [['products', 'สินค้า'], ['options', 'ตัวเลือก'], ['categories', 'หมวด']] as const;
const ADD = {
  products: { label: 'เพิ่มสินค้า', editing: { kind: 'product', row: null } },
  options: { label: 'เพิ่มกลุ่มตัวเลือก', editing: { kind: 'group', row: null } },
  categories: { label: 'เพิ่มหมวด', editing: { kind: 'category', row: null } },
} satisfies Record<string, { label: string; editing: Editing }>;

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
  const flip: SetSoldOut = async (id, row) => {
    setSaving(id);
    setError(await saveRow(row));
    setSaving(null);
  };
  const add = ADD[view];

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex shrink-0 items-center gap-2">
        {VIEWS.map(([id, label]) => (
          <button key={id} aria-pressed={view === id} onClick={() => setView(id)} className="chip max-sm:px-4">{label}</button>
        ))}
        <button className="btn-main ml-auto max-sm:px-0" disabled={view === 'products' && catalog.categories.length === 0} onClick={() => setEditing(add.editing)}>
          <Icon name="plus" /><span className="max-sm:sr-only">{add.label}</span>
        </button>
      </div>
      {error && <p role="alert" className="shrink-0 rounded-2xl bg-red-100 px-4 py-3 font-semibold text-red-900">{error}</p>}
      {view === 'products' && <Products catalog={catalog} saving={saving} onFlip={flip} onEdit={setEditing} onAddCategory={() => setView('categories')} />}
      {view === 'options' && <Options catalog={catalog} saving={saving} onFlip={flip} onEdit={setEditing} />}
      {view === 'categories' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {catalog.categories.length === 0 ? <p className="card p-8 text-center text-stone-600">ยังไม่มีหมวด กดเพิ่มหมวดเพื่อเริ่ม</p> : (
            <ul className="card max-w-3xl divide-y divide-stone-100 px-2">
              {catalog.categories.map((c) => (
                <Row key={c.id} name={c.name} detail={`${catalog.products.filter((p) => p.categoryId === c.id).length} รายการ`} onEdit={() => setEditing({ kind: 'category', row: c })} />
              ))}
            </ul>
          )}
        </div>
      )}
      {editing?.kind === 'product' && (editing.row ? <ProductForm catalog={catalog} row={editing.row} onClose={close} /> : <NewProduct catalog={catalog} onClose={close} />)}
      {editing?.kind === 'category' && <CategoryForm catalog={catalog} row={editing.row} onClose={close} />}
      {editing?.kind === 'group' && <GroupForm catalog={catalog} row={editing.row} addRow={editing.addRow} onClose={close} />}
    </div>
  );
}

type ListProps = { catalog: Catalog; saving: string | null; onFlip: SetSoldOut; onEdit: (e: Editing) => void };
const ALL = 'all';
const SOLD_OUT = 'sold-out';

function Products({ catalog, saving, onFlip, onEdit, onAddCategory }: ListProps & { onAddCategory: () => void }) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(ALL);
  const all = catalog.categories.flatMap((c) => catalog.products.filter((p) => p.categoryId === c.id));
  const soldOut = all.filter((p) => p.soldOut);
  const chips = [
    { id: ALL, name: 'ทั้งหมด', rows: all },
    ...catalog.categories.map((c) => ({ id: c.id, name: c.name, rows: all.filter((p) => p.categoryId === c.id) })),
    ...(soldOut.length > 0 || picked === SOLD_OUT ? [{ id: SOLD_OUT, name: 'หมด', rows: soldOut }] : []),
  ];
  const active = chips.find((c) => c.id === picked) ?? chips[0]!;
  const wanted = search.trim().toLocaleLowerCase();
  const shown = active.rows.filter((p) => p.name.toLocaleLowerCase().includes(wanted));

  if (catalog.categories.length === 0) return (
    <div className="card flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <span className="mb-2 grid size-20 place-items-center rounded-full bg-brand-soft"><Icon name="menu" className="size-10" /></span>
      <p className="text-xl font-bold">ยังไม่มีหมวด</p>
      <p className="text-stone-600">สร้างหมวดอย่างน้อยหนึ่งหมวดก่อนเพิ่มสินค้า</p>
      <button className="btn-main mt-3 min-h-14 px-8 text-lg" onClick={onAddCategory}>ไปหน้าหมวด</button>
    </div>
  );
  return (
    <>
      <div className="flex shrink-0 flex-col gap-3 lg:flex-row">
        <label className="flex min-h-12 shrink-0 items-center gap-3 rounded-full bg-white px-5 focus-within:outline-2 lg:w-80">
          <Icon name="search" />
          <input type="search" aria-label="ค้นหาเมนู" placeholder="ค้นหาเมนู" className="min-h-12 min-w-0 flex-1 bg-transparent outline-none" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div role="group" aria-label="แสดงเฉพาะ" className="flex min-w-0 gap-2 overflow-x-auto">
          {chips.map((c) => <button key={c.id} className="chip" aria-pressed={active.id === c.id} onClick={() => setPicked(c.id)}>{c.name} {c.rows.length}</button>)}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {shown.length === 0 && <p className="card p-8 text-center text-stone-600">{wanted ? 'ไม่พบเมนูที่ค้นหา' : active.id === SOLD_OUT ? 'ไม่มีเมนูที่หมด' : 'ยังไม่มีเมนู กดเพิ่มสินค้าเพื่อเริ่ม'}</p>}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] xl:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]">
          {shown.map((p) => (
            <li key={p.id} className="card relative flex flex-col overflow-hidden">
              <ProductPhoto catalog={catalog} product={p} className="xl:aspect-video" />
              <span aria-hidden className="absolute top-2 left-2 grid size-8 place-items-center rounded-full bg-white"><Icon name="edit" className="size-4" /></span>
              <span aria-hidden className="absolute top-2 right-2 rounded-full bg-brand-tint px-3 py-0.5 font-bold">{formatBaht(p.price)}</span>
              <div className="flex flex-1 flex-col gap-1 p-2 xl:flex-row xl:items-center xl:gap-2 xl:pl-4">
                {/* พื้นที่แตะของปุ่มแก้ไขคลุมทั้งการ์ด ยกเว้นปุ่มมีขาย */}
                <button aria-label={`แก้ไข ${p.name} ${formatBaht(p.price)} บาท`} onClick={() => onEdit({ kind: 'product', row: p })}
                  className="flex min-h-12 flex-1 items-center justify-center leading-snug font-semibold outline-none after:absolute after:inset-0 after:rounded-3xl after:-outline-offset-2 focus-visible:after:outline-2 active:after:bg-brand/15 xl:justify-start xl:text-left xl:text-lg xl:leading-snug">{p.name}</button>
                <div className="relative z-1 flex flex-col">
                  <Switch label={`มีขาย ${p.name}`} checked={!p.soldOut} disabled={saving === p.id} onChange={(v) => onFlip(p.id, { entity: 'product', row: { ...p, soldOut: !v } })} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function Options({ catalog, saving, onFlip, onEdit }: ListProps) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {catalog.optionGroups.length === 0 && <p className="card p-8 text-center text-stone-600">ยังไม่มีตัวเลือก เช่น ขนาด หรือซอส กดเพิ่มกลุ่มตัวเลือกเพื่อเริ่ม</p>}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        {catalog.optionGroups.map((g) => (
          <section key={g.id} aria-label={g.name} className="card px-2 pb-1">
            <div className="flex items-center gap-2 border-b border-dashed border-stone-300 p-3">
              <h2 className="min-w-0 flex-1 text-xl font-bold">{g.name} <span className="block text-base font-normal text-stone-600">{limitText(g)}</span></h2>
              <button className="btn-soft px-0" aria-label={`แก้ไขกลุ่ม ${g.name}`} onClick={() => onEdit({ kind: 'group', row: g })}><Icon name="edit" className="size-5" /></button>
              <button className="btn-soft px-4" aria-label={`เพิ่มใน ${g.name}`} onClick={() => onEdit({ kind: 'group', row: g, addRow: true })}><Icon name="plus" className="size-5" />เพิ่ม</button>
            </div>
            <ul className="divide-y divide-stone-100">
              {catalog.options.filter((o) => o.groupId === g.id).map((o) => (
                <Row key={o.id} name={o.name} detail={o.priceDelta > 0 ? `+${formatBaht(o.priceDelta)} บาท` : 'ไม่คิดเงิน'} onEdit={() => onEdit({ kind: 'group', row: g })}>
                  <Switch label={`มีขาย ${o.name}`} checked={!o.soldOut} disabled={saving === o.id} onChange={(v) => onFlip(o.id, { entity: 'option', row: { ...o, soldOut: !v } })} />
                </Row>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function Row({ name, detail, onEdit, children }: { name: string; detail: string; onEdit: () => void; children?: ReactNode }) {
  return (
    <li className="flex items-center gap-2 py-1.5 pr-3">
      <button aria-label={`แก้ไข ${name}`} onClick={onEdit} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl px-3 text-left -outline-offset-2 active:bg-brand-soft">
        <span className="min-w-0 flex-1"><span className="block text-lg leading-snug font-semibold">{name}</span><span className="text-stone-600">{detail}</span></span>
        <Icon name="edit" className="size-5" />
      </button>
      {children}
    </li>
  );
}
