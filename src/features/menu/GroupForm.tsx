import { useState } from 'react';
import type { Catalog, Option, OptionGroup } from '../../domain/api';
import { parseBaht } from '../../domain/money';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/Icon';
import { Switch } from '../../ui/Switch';
import { MAX_OPTIONS } from '../../domain/options';
import { EditDialog, Field, nextSort, Pick, Picks } from './form-parts';
import { saveGroup, saveRow } from './save';

/** copyId ใช้เมื่อแยกกลุ่มไปเฉพาะเมนูเดียว */
type Row = { id: string; copyId: string; name: string; price: string; soldOut: boolean };
type Mode = 'one' | 'some' | 'any';
type Props = {
  catalog: Catalog;
  row: OptionGroup | null;
  /** มีเมื่อเปิดจากฟอร์มสินค้า */
  product?: { id: string; name: string };
  addRow?: boolean;
  onClose: () => void;
  onSaved?: (groupId: string) => void;
};
const blank = (): Row => ({ id: crypto.randomUUID(), copyId: crypto.randomUUID(), name: '', price: '', soldOut: false });
const amountOf = (r: Row) => (r.price.trim() === '' ? 0 : parseBaht(r.price));

/** แก้กลุ่มพร้อมตัวเลือกข้างในให้จบในหน้าเดียว */
export function GroupForm({ catalog, row, product, addRow: startWithRow, onClose, onSaved }: Props) {
  const [before] = useState(() => catalog.options.filter((o) => o.groupId === row?.id));
  const [id] = useState(() => row?.id ?? crypto.randomUUID());
  const [copyId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState(row?.name ?? '');
  const [rows, setRows] = useState(() => {
    const old = before.map((o) => ({ ...blank(), id: o.id, name: o.name, price: o.priceDelta === 0 ? '' : String(o.priceDelta / 100), soldOut: o.soldOut }));
    return !row ? [blank(), blank()] : old.length === 0 || (startWithRow && old.length < MAX_OPTIONS) ? [...old, blank()] : old;
  });
  const [added, setAdded] = useState<string | null>(startWithRow ? rows.at(-1)!.id : null);
  const [mode, setMode] = useState<Mode>(!row || row.maxSelect === 1 ? 'one' : row.maxSelect >= MAX_OPTIONS ? 'any' : 'some');
  const [max, setMax] = useState(row && row.maxSelect > 1 && row.maxSelect < MAX_OPTIONS ? String(row.maxSelect) : '2');
  const [required, setRequired] = useState(row?.required ?? false);
  const [picked, setPicked] = useState(row?.defaultOptionIds ?? []);
  const [firstByDefault, setFirstByDefault] = useState(!row);
  const [asking, setAsking] = useState<((answer: 'all' | 'only' | null) => void) | null>(null);

  const limit = /^\d{1,2}$/.test(max) ? Number(max) : 0;
  const limitProblem = mode === 'some' && (limit < 2 || limit >= MAX_OPTIONS) && `ใส่ตัวเลข 2 ถึง ${MAX_OPTIONS - 1}`;
  const maxSelect = mode === 'one' ? 1 : mode === 'any' ? MAX_OPTIONS : limit;
  const taken = catalog.optionGroups.some((g) => g.id !== id && g.name === name.trim());
  const filled = rows.filter((r) => r.name.trim() !== '');
  const removed = before.filter((o) => !rows.some((r) => r.id === o.id));
  const chosen = filled.filter((r) => picked.includes(r.id)).map((r) => r.id).slice(0, maxSelect);
  const defaults = chosen.length === 0 && required && firstByDefault ? filled.slice(0, 1).map((r) => r.id) : chosen;
  const rowProblem = rows.some((r) => amountOf(r) === null) ? 'ใส่เงินเพิ่มเป็นตัวเลข หรือเว้นว่างถ้าไม่คิดเงิน'
    : rows.some((r) => r.name.trim() === '' && (r.price.trim() !== '' || before.some((o) => o.id === r.id))) ? 'มีบรรทัดที่ยังไม่มีชื่อ'
    : filled.length === 0 ? 'ใส่อย่างน้อยหนึ่งตัวเลือก' : null;
  const change = (rowId: string, over: Partial<Row>) => setRows((all) => all.map((r) => (r.id === rowId ? { ...r, ...over } : r)));
  const addRow = () => {
    if (rows.length >= MAX_OPTIONS) return;
    const next = blank();
    setRows([...rows, next]);
    setAdded(next.id);
  };
  const usedBy = catalog.products.filter((p) => p.optionGroupIds.includes(id));
  const shared = product !== undefined && usedBy.some((p) => p.id !== product.id);

  const save = async () => {
    const answer = shared ? await new Promise<'all' | 'only' | null>((resolve) => setAsking(() => resolve)) : 'all';
    setAsking(null);
    if (!answer) return false;
    const copy = answer === 'only';
    const groupId = copy ? copyId : id;
    const idOf = (r: Row) => (copy ? r.copyId : r.id);
    const options: Option[] = filled.map((r, sort) => ({ id: idOf(r), groupId, name: r.name.trim(), priceDelta: amountOf(r) ?? 0, soldOut: r.soldOut, sort }));
    // ชื่อซ้ำกันแยกไม่ออกในรายการ จึงต่อชื่อเมนูไว้
    const label = copy && name.trim() === row?.name ? `${name.trim()} (${product?.name || 'เฉพาะเมนู'})`.slice(0, 80) : name.trim();
    const problem = await saveGroup({
      group: {
        id: groupId, name: label, required, maxSelect, defaultOptionIds: filled.filter((r) => defaults.includes(r.id)).map(idOf),
        sort: row && !copy ? row.sort : nextSort(catalog.optionGroups.filter((g) => g.id !== groupId)),
      },
      options, removed: copy ? [] : removed, isNew: copy || !row,
    });
    if (!problem) onSaved?.(groupId);
    return problem;
  };
  return (
    <>
      <EditDialog title={row ? 'แก้ไขตัวเลือก' : 'สร้างตัวเลือกใหม่'} valid={name.trim() !== '' && !taken && rowProblem === null && !limitProblem} onSave={save} onClose={onClose}
        values={[name, rows.map((r) => [r.name, r.price, r.soldOut]).filter(([n, p]) => n || p), mode, max, required, defaults]}
        archive={row && !product ? { label: 'ลบกลุ่ม', warning: `กลุ่ม "${row.name}" และตัวเลือกข้างในจะหายจากสินค้าทุกตัวที่ใช้อยู่ และเอากลับมาเองไม่ได้`,
          run: () => saveRow({ entity: 'optionGroup', row: { ...row, archived: true } }) } : undefined}>
        {row && !product && usedBy.length > 0 && <p className="rounded-2xl bg-brand-soft px-4 py-3">ใช้อยู่กับ {usedBy.length} เมนู แก้ตรงนี้จะเปลี่ยนทุกเมนู</p>}
        <Field label="ชื่อ" value={name} onChange={setName} problem={taken ? 'มีกลุ่มชื่อนี้แล้ว ใช้ชื่ออื่น' : name.trim() === '' && 'ใส่ชื่อ เช่น ท็อปปิ้ง หรือขนาดแก้ว'} />
        <fieldset>
          <legend className="mb-2 font-semibold">ตัวเลือก <span className="font-normal text-stone-600">และเงินที่คิดเพิ่ม</span></legend>
          <ul className="space-y-2">
            {rows.map((r, i) => (
              <li key={r.id} className={`flex items-center gap-2 ${row ? 'max-sm:flex-wrap max-sm:border-b max-sm:border-stone-200 max-sm:pb-2' : ''}`}>
                <input className={`field min-w-0 flex-1 text-lg ${row ? 'max-sm:basis-full' : ''}`} aria-label={`ตัวเลือกที่ ${i + 1}`} placeholder="ชื่อตัวเลือก" maxLength={80} autoComplete="off" autoFocus={added === r.id} value={r.name}
                  onChange={(e) => change(r.id, { name: e.target.value })}
                  onKeyDown={(e) => {
                    // Enter ไปบรรทัดถัดไป ไม่ใช่บันทึก
                    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    if (i === rows.length - 1 && r.name.trim() !== '') addRow();
                  }} />
                <span className="relative w-24 shrink-0">
                  <span aria-hidden className="absolute inset-y-0 left-3 grid place-items-center font-semibold">฿</span>
                  <input className="field pr-2 pl-8 text-lg" aria-label={`คิดเงินเพิ่มที่ ${i + 1}`} placeholder="0" inputMode="decimal" maxLength={10} autoComplete="off" value={r.price} onChange={(e) => change(r.id, { price: e.target.value })} />
                </span>
                {row && <Switch label={`มีขาย ${r.name.trim() || `ตัวเลือกที่ ${i + 1}`}`} checked={!r.soldOut} onChange={(v) => change(r.id, { soldOut: !v })} />}
                <button type="button" className="btn ml-auto shrink-0 px-0 active:bg-stone-100" aria-label={`เอาตัวเลือกที่ ${i + 1} ออก`} disabled={rows.length === 1} onClick={() => setRows(rows.filter((x) => x.id !== r.id))}><Icon name="close" className="size-5" /></button>
              </li>
            ))}
          </ul>
          {removed.length > 0 && <p className="mt-1 text-sm font-semibold text-amber-900">พอบันทึก {removed.map((o) => o.name).join(', ')} จะหายจากตอนขาย และเอากลับมาเองไม่ได้</p>}
          {rowProblem && <p className="mt-1 text-sm font-semibold text-amber-900">{rowProblem}</p>}
          <button type="button" className="btn-soft mt-2" disabled={rows.length >= MAX_OPTIONS} onClick={addRow}><Icon name="plus" className="size-5" />เพิ่มอีกบรรทัด</button>
        </fieldset>
        <Picks legend="เลือกได้">
          <Pick group="mode" label="อย่างเดียว" checked={mode === 'one'} onChange={() => setMode('one')} />
          <Pick group="mode" label="กำหนดจำนวน" checked={mode === 'some'} onChange={() => setMode('some')} />
          <Pick group="mode" label="ไม่จำกัด" checked={mode === 'any'} onChange={() => setMode('any')} />
        </Picks>
        {mode === 'some' && <Field label="เลือกได้มากสุดกี่อย่าง" value={max} onChange={setMax} numeric problem={limitProblem} />}
        <Picks legend="ต้องเลือกไหม">
          <Pick group="required" label="ไม่บังคับ" checked={!required} onChange={() => setRequired(false)} />
          <Pick group="required" label="ต้องเลือก" checked={required} onChange={() => { setRequired(true); setFirstByDefault(true); }} />
        </Picks>
        {filled.length > 0 && (
          <Picks legend="เลือกไว้ให้ก่อนตอนขาย">
            {filled.map((r) => (
              <Pick key={r.id} label={r.name.trim()} checked={defaults.includes(r.id)}
                onChange={(v) => { setFirstByDefault(false); setPicked(!v ? defaults.filter((x) => x !== r.id) : mode === 'one' ? [r.id] : [...defaults, r.id]); }} />
            ))}
          </Picks>
        )}
      </EditDialog>
      {asking && (
        <Dialog title={`"${row?.name}" ใช้อยู่กับ ${usedBy.length} เมนู`} onClose={() => asking(null)}>
          <p className="mb-4">อยากให้เปลี่ยนตรงไหนบ้าง</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-soft min-h-14 flex-1" onClick={() => asking('only')}>แก้เฉพาะเมนูนี้</button>
            <button type="button" className="btn-main min-h-14 flex-1" onClick={() => asking('all')}>แก้ทุกเมนู</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
