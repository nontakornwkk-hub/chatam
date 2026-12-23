import { type FormEvent, type ReactNode, useState } from 'react';
import { getBackend } from '../../backend';
import type { Catalog, Category, Option, OptionGroup, Product } from '../../domain/api';
import { parseBaht } from '../../domain/money';
import { Dialog } from '../../ui/Dialog';
import { saveAndRefresh, saveRow } from './save';
import { shrinkPhoto } from './photo';

type FormProps<T> = { catalog: Catalog; row: T | null; onClose: () => void };
const nextSort = (rows: { sort: number }[]) => Math.max(-1, ...rows.map((r) => r.sort)) + 1;
const baht = (v: number) => String(v / 100);

function EditDialog(p: { title: string; valid: boolean; onSave: () => Promise<string | null>; onArchive?: () => Promise<string | null>; archiveLabel?: string; onClose: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    const problem = await work();
    setBusy(false);
    setError(problem);
    if (!problem) p.onClose();
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (p.valid && !busy) void run(p.onSave); };
  return (
    <Dialog title={p.title} onClose={p.onClose}>
      <form onSubmit={submit} className="space-y-4">
        {p.children}
        {error && <p role="alert" className="rounded-xl bg-red-100 p-3 font-semibold text-red-900">{error}</p>}
        <div className="flex gap-2">
          {p.onArchive && <button type="button" className="btn-soft text-red-700" disabled={busy} onClick={() => void run(p.onArchive!)}>{p.archiveLabel ?? 'เลิกขาย'}</button>}
          <button className="btn-main flex-1" disabled={busy || !p.valid}>บันทึก</button>
        </div>
      </form>
    </Dialog>
  );
}

function Field({ label, value, onChange, numeric }: { label: string; value: string; onChange: (v: string) => void; numeric?: boolean }) {
  return (
    <label className="block"><span className="mb-1 block font-semibold">{label}</span>
      <input className="field" value={value} maxLength={80} inputMode={numeric ? 'decimal' : undefined} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-6 accent-brand-press" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />{label}</label>
  );
}

export function ProductForm({ catalog, row, onClose }: FormProps<Product>) {
  const [name, setName] = useState(row?.name ?? '');
  const [price, setPrice] = useState(row ? baht(row.price) : '');
  const [categoryId, setCategoryId] = useState(row?.categoryId ?? catalog.categories[0]!.id);
  const [groupIds, setGroupIds] = useState(row?.optionGroupIds ?? []);
  const [photo, setPhoto] = useState<File | null>(null);
  const [imageId, setImageId] = useState(row?.imageId ?? null);
  const [id] = useState(row?.id ?? crypto.randomUUID());
  const amount = parseBaht(price);
  const next = (over: Partial<Product> = {}): Product => ({
    id, name: name.trim(), price: amount ?? 0, categoryId, imageId, soldOut: row?.soldOut ?? false,
    sort: row?.sort ?? nextSort(catalog.products.filter((p) => p.categoryId === categoryId)), optionGroupIds: groupIds, ...over,
  });
  const save = async () => {
    let image: string | null = imageId;
    if (photo) {
      let small: Blob;
      try { small = await shrinkPhoto(photo); } catch { return 'ใช้รูปนี้ไม่ได้ ลองรูปอื่น'; }
      image = crypto.randomUUID(); // รหัสใหม่ทุกครั้ง เบราว์เซอร์จะไม่แสดงรูปเก่าที่จำไว้
      const uploadId = image;
      const problem = await saveAndRefresh(() => getBackend().uploadImage(uploadId, small));
      if (problem) return problem;
    }
    return saveRow({ entity: 'product', row: next({ imageId: image }) });
  };
  return (
    <EditDialog title={row ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า'} valid={name.trim() !== '' && amount !== null} onSave={save} onClose={onClose}
      onArchive={row ? () => saveRow({ entity: 'product', row: { ...row, archived: true } }) : undefined}>
      <Field label="ชื่อสินค้า" value={name} onChange={setName} />
      <Field label="ราคา (บาท)" value={price} onChange={setPrice} numeric />
      <label className="block"><span className="mb-1 block font-semibold">หมวด</span>
        <select className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {catalog.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <fieldset><legend className="font-semibold">ให้ลูกค้าเลือก</legend>
        {catalog.optionGroups.map((g) => (
          <Check key={g.id} label={g.name} checked={groupIds.includes(g.id)}
            onChange={(v) => setGroupIds((ids) => (v ? catalog.optionGroups.map((x) => x.id).filter((x) => x === g.id || ids.includes(x)) : ids.filter((x) => x !== g.id)))} />
        ))}
      </fieldset>
      <label className="block"><span className="mb-1 block font-semibold">รูป (ไม่บังคับ)</span>
        <input type="file" accept="image/*" className="block min-h-12 w-full py-2" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
      </label>
      {imageId && !photo && <button type="button" className="btn-soft" onClick={() => setImageId(null)}>เอารูปออก</button>}
    </EditDialog>
  );
}

export function CategoryForm({ catalog, row, onClose }: FormProps<Category>) {
  const [name, setName] = useState(row?.name ?? '');
  const [id] = useState(row?.id ?? crypto.randomUUID());
  const used = row !== null && catalog.products.some((p) => p.categoryId === row.id);
  return (
    <EditDialog title={row ? 'แก้ไขหมวด' : 'เพิ่มหมวด'} valid={name.trim() !== ''} onClose={onClose} archiveLabel="ลบหมวด"
      onSave={() => saveRow({ entity: 'category', row: { id, name: name.trim(), sort: row?.sort ?? nextSort(catalog.categories) } })}
      onArchive={row && !used ? () => saveRow({ entity: 'category', row: { ...row, archived: true } }) : undefined}>
      <Field label="ชื่อหมวด" value={name} onChange={setName} />
      {used && <p className="text-stone-600">ลบได้เมื่อย้ายหรือเลิกขายสินค้าในหมวดนี้ครบแล้ว</p>}
    </EditDialog>
  );
}

export function GroupForm({ catalog, row, onClose }: FormProps<OptionGroup>) {
  const [name, setName] = useState(row?.name ?? '');
  const [required, setRequired] = useState(row?.required ?? false);
  const [max, setMax] = useState(String(row?.maxSelect ?? 1));
  const [defaults, setDefaults] = useState(row?.defaultOptionIds ?? []);
  const [id] = useState(row?.id ?? crypto.randomUUID());
  const maxSelect = /^\d{1,2}$/.test(max) ? Number(max) : 0;
  const options = catalog.options.filter((o) => o.groupId === id);
  return (
    <EditDialog title={row ? 'แก้ไขกลุ่มตัวเลือก' : 'เพิ่มกลุ่มตัวเลือก'} valid={name.trim() !== '' && maxSelect >= 1 && maxSelect <= 20} onClose={onClose} archiveLabel="ลบกลุ่ม"
      onSave={() => saveRow({ entity: 'optionGroup', row: {
        id, name: name.trim(), required, maxSelect, defaultOptionIds: defaults.filter((d) => options.some((o) => o.id === d)).slice(0, maxSelect), sort: row?.sort ?? nextSort(catalog.optionGroups) } })}
      onArchive={row ? () => saveRow({ entity: 'optionGroup', row: { ...row, archived: true } }) : undefined}>
      <Field label="ชื่อกลุ่ม" value={name} onChange={setName} />
      <Check label="ต้องเลือกทุกครั้ง" checked={required} onChange={setRequired} />
      <Field label="เลือกได้มากสุดกี่อย่าง" value={max} onChange={setMax} numeric />
      {options.length > 0 && (
        <fieldset><legend className="font-semibold">เลือกไว้ให้ก่อน</legend>
          {options.map((o) => (
            <Check key={o.id} label={o.name} checked={defaults.includes(o.id)}
              onChange={(v) => setDefaults((d) => (!v ? d.filter((x) => x !== o.id) : maxSelect === 1 ? [o.id] : [...d, o.id]))} />
          ))}
        </fieldset>
      )}
    </EditDialog>
  );
}

export function OptionForm({ catalog, row, groupId, onClose }: FormProps<Option> & { groupId: string }) {
  const [name, setName] = useState(row?.name ?? '');
  const [price, setPrice] = useState(row ? baht(row.priceDelta) : '0');
  const [id] = useState(row?.id ?? crypto.randomUUID());
  const amount = parseBaht(price);
  return (
    <EditDialog title={row ? 'แก้ไขตัวเลือก' : 'เพิ่มตัวเลือก'} valid={name.trim() !== '' && amount !== null} onClose={onClose}
      onSave={() => saveRow({ entity: 'option', row: {
        id, groupId, name: name.trim(), priceDelta: amount ?? 0, soldOut: row?.soldOut ?? false, sort: row?.sort ?? nextSort(catalog.options.filter((o) => o.groupId === groupId)) } })}
      onArchive={row ? () => saveRow({ entity: 'option', row: { ...row, archived: true } }) : undefined}>
      <Field label="ชื่อตัวเลือก" value={name} onChange={setName} />
      <Field label="คิดเงินเพิ่ม (บาท)" value={price} onChange={setPrice} numeric />
    </EditDialog>
  );
}
