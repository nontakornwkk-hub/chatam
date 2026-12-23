import { useState } from 'react';
import type { Catalog, Product } from '../../domain/api';
import { type CartLine, lineTotal } from '../../domain/cart';
import { formatBaht } from '../../domain/money';
import { Dialog } from '../../ui/Dialog';
import { defaultSelection, groupsOf, makeLine, missingGroups, optionsOf, toggleOption } from './options';

type Props = { catalog: Catalog; product: Product; onAdd: (line: CartLine) => void; onClose: () => void };

export function OptionSheet({ catalog, product, onAdd, onClose }: Props) {
  const [selected, setSelected] = useState(() => defaultSelection(catalog, product));
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const missing = missingGroups(catalog, product, selected);
  const line = makeLine(catalog, product.id, selected, qty, note);

  return (
    <Dialog title={product.name} onClose={onClose} wide>
      <div className="space-y-5">
        {groupsOf(catalog, product).map((g) => (
          <fieldset key={g.id}>
            <legend className="mb-2 font-semibold">
              {g.name} <span className="font-normal text-stone-600">{g.required ? 'ต้องเลือก' : `เลือกได้ ${g.maxSelect} อย่าง`}</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {optionsOf(catalog, g).map((o) => {
                const checked = selected.includes(o.id);
                return (
                  <label key={o.id} className="relative flex min-h-14 cursor-pointer items-center rounded-xl border border-stone-300 bg-white px-4 text-lg has-checked:border-leaf-700 has-checked:bg-leaf-700 has-checked:text-white has-disabled:cursor-not-allowed has-disabled:opacity-45 has-focus-visible:outline-2">
                    <input className="absolute inset-0 size-full cursor-pointer opacity-0" type={g.required && g.maxSelect === 1 ? 'radio' : 'checkbox'} name={g.id} checked={checked} disabled={o.soldOut && !checked}
                      onChange={() => setSelected((s) => toggleOption(catalog, g, s, o.id))} />
                    {o.name}{o.priceDelta > 0 && ` +${formatBaht(o.priceDelta)}`}{o.soldOut && ' หมด'}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
        <label className="block"><span className="mb-1 block font-semibold">หมายเหตุ</span>
          <input className="field" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="sticky bottom-0 flex items-center gap-3 bg-paper pt-2">
          <button className="btn-soft text-2xl" aria-label="ลดจำนวน" disabled={qty === 1} onClick={() => setQty(qty - 1)}>−</button>
          <span className="min-w-8 text-center text-xl font-bold" aria-live="polite">{qty}</span>
          <button className="btn-soft text-2xl" aria-label="อีกหนึ่งแก้ว" disabled={qty >= 99} onClick={() => setQty(qty + 1)}>+</button>
          <button className="btn-main min-h-14 flex-1 text-xl" disabled={missing.length > 0} onClick={() => onAdd(line)}>
            {missing.length > 0 ? `เลือก${missing[0]!.name}ก่อน` : `เพิ่ม ${formatBaht(lineTotal(line))}`}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
