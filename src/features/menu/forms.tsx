import { useState } from 'react';
import { getBackend } from '../../backend';
import { BADGES, type Catalog, type Category, type Product, type ProductBadge } from '../../domain/api';
import { parseBaht } from '../../domain/money';
import { EditDialog, Field, nextSort, Pick, Picks, PRICE_PROBLEM } from './form-parts';
import { GroupDialogs, GroupList, type OpenGroup } from './GroupPicker';
import { PhotoPicker } from './PhotoPicker';
import { ProductStart, type Start } from './ProductStart';
import { saveAndRefresh, saveRow } from './save';
import { shrinkPhoto } from './photo';

type FormProps<T> = { catalog: Catalog; row: T | null; onClose: () => void };
const baht = (v: number) => String(v / 100);

/** สินค้าใหม่เลือกแบบก่อน แล้วค่อยเข้าฟอร์มที่เติมไว้ให้ */
export function NewProduct({ catalog, onClose }: { catalog: Catalog; onClose: () => void }) {
  const [start, setStart] = useState<Start | null>(catalog.products.length === 0 ? {} : null);
  return start ? <ProductForm catalog={catalog} row={null} start={start} onClose={onClose} /> : <ProductStart catalog={catalog} onStart={setStart} onClose={onClose} />;
}

export function ProductForm({ catalog, row, start, onClose }: FormProps<Product> & { start?: Start }) {
  const from = row ?? start;
  const [name, setName] = useState(row?.name ?? '');
  const [price, setPrice] = useState(from?.price === undefined ? '' : baht(from.price));
  const [categoryId, setCategoryId] = useState(from?.categoryId ?? catalog.categories[0]!.id);
  const [groupIds, setGroupIds] = useState(from?.optionGroupIds ?? []);
  const [openGroup, setOpenGroup] = useState<OpenGroup>(null);
  const [detail, setDetail] = useState(row?.detail ?? '');
  const [badge, setBadge] = useState<ProductBadge>(row?.badge ?? '');
  const [photo, setPhoto] = useState<File | null>(null);
  const [imageId, setImageId] = useState(row?.imageId ?? null);
  const [id] = useState(row?.id ?? crypto.randomUUID());
  const amount = parseBaht(price);
  const next = (over: Partial<Product> = {}): Product => ({
    id, name: name.trim(), price: amount ?? 0, categoryId, imageId, soldOut: row?.soldOut ?? false,
    sort: row?.sort ?? nextSort(catalog.products.filter((p) => p.categoryId === categoryId)), optionGroupIds: groupIds, detail: detail.trim(), badge, ...over,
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
    <>
    <EditDialog title={row ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า'} valid={name.trim() !== '' && amount !== null} onSave={save} onClose={onClose}
      values={[name, price, categoryId, groupIds, imageId, photo?.name, detail, badge]}
      archive={row ? { label: 'เลิกขาย', warning: `"${row.name}" จะหายจากหน้าขายและหน้านี้ และเอากลับมาเองไม่ได้ บิลเก่าไม่เปลี่ยน ถ้าแค่ของหมดชั่วคราว ให้กดปุ่ม "มีขาย" เป็น "หมด" แทน`,
        run: () => saveRow({ entity: 'product', row: { ...row, archived: true } }) } : undefined}>
      <PhotoPicker photo={photo} imageId={imageId} onPick={setPhoto} onClear={() => { setPhoto(null); if (!photo) setImageId(null); }} />
      <Field label="ชื่อสินค้า" value={name} onChange={setName} problem={name.trim() === '' && 'ใส่ชื่อสินค้า'} />
      <Field label="ราคา" prefix="฿" value={price} onChange={setPrice} numeric problem={amount === null && PRICE_PROBLEM} />
      <Picks legend="หมวด">
        {catalog.categories.map((c) => <Pick key={c.id} group="category" label={c.name} checked={categoryId === c.id} onChange={() => setCategoryId(c.id)} />)}
      </Picks>
      <Field label="คำอธิบายที่ลูกค้าเห็น เว้นว่างได้" value={detail} onChange={setDetail} maxLength={200} />
      <Picks legend="ป้ายบนหน้าลูกค้า">
        <Pick group="badge" label="ไม่ติด" checked={badge === ''} onChange={() => setBadge('')} />
        {(Object.keys(BADGES) as (keyof typeof BADGES)[]).map((id) => <Pick key={id} group="badge" label={BADGES[id]} checked={badge === id} onChange={() => setBadge(id)} />)}
      </Picks>
      <GroupList catalog={catalog} groupIds={groupIds} onChange={setGroupIds} onOpen={setOpenGroup} />
    </EditDialog>
    <GroupDialogs catalog={catalog} product={{ id, name: name.trim() }} groupIds={groupIds} onChange={setGroupIds} open={openGroup} onOpen={setOpenGroup} />
    </>
  );
}

export function CategoryForm({ catalog, row, onClose }: FormProps<Category>) {
  const [name, setName] = useState(row?.name ?? '');
  const [id] = useState(row?.id ?? crypto.randomUUID());
  const used = row !== null && catalog.products.some((p) => p.categoryId === row.id);
  return (
    <EditDialog title={row ? 'แก้ไขหมวด' : 'เพิ่มหมวด'} valid={name.trim() !== ''} values={[name]} onClose={onClose}
      onSave={() => saveRow({ entity: 'category', row: { id, name: name.trim(), sort: row?.sort ?? nextSort(catalog.categories) } })}
      archive={row && !used ? { label: 'ลบหมวด', warning: `หมวด "${row.name}" จะหายจากหน้าขายและหน้านี้`, run: () => saveRow({ entity: 'category', row: { ...row, archived: true } }) } : undefined}>
      <Field label="ชื่อหมวด" value={name} onChange={setName} problem={name.trim() === '' && 'ใส่ชื่อหมวด'} />
      {used && <p className="text-stone-600">ลบได้เมื่อย้ายหรือเลิกขายสินค้าในหมวดนี้ครบแล้ว</p>}
    </EditDialog>
  );
}
