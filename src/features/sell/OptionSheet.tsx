import { useState } from 'react';
import type { MenuData, Product } from '../../domain/api';
import { type CartLine, lineTotal } from '../../domain/cart';
import { formatBaht } from '../../domain/money';
import { Dialog } from '../../ui/Dialog';
import { pastelOf } from '../../ui/pastel';
import { ProductPhoto } from '../../ui/ProductPhoto';
import { defaultSelection, groupsOf, limitText, makeLine, missingGroups, optionsOf, toggleOption } from '../../domain/options';

type Props = { catalog: MenuData; product: Product; /** หน้าลูกค้า: ที่อยู่ของรูป เปิดเป็นแผ่นล่างพร้อมรูปและราคา */ photos?: string; onAdd: (line: CartLine) => void; onClose: () => void };

export function OptionSheet({ catalog, product, photos, onAdd, onClose }: Props) {
  const [selected, setSelected] = useState(() => defaultSelection(catalog, product));
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const missing = missingGroups(catalog, product, selected);
  const line = makeLine(catalog, product.id, selected, qty, note);

  return (
    <Dialog title={product.name} onClose={onClose} wide sheet={!!photos}>
      <div className="space-y-5">
        {photos && (
          <div className="relative grid place-items-center overflow-hidden rounded-[1.5rem]" style={{ backgroundColor: pastelOf(product.id) }}>
            <ProductPhoto catalog={catalog} product={product} photos={photos} className={product.imageId ? 'h-44 w-full' : 'h-32 w-full py-3'} />
            <span className="absolute right-3 bottom-3 rounded-xl bg-white px-3 py-1 text-xl font-bold">฿{formatBaht(product.price)}</span>
          </div>
        )}
        {groupsOf(catalog, product).map((g) => (
          <fieldset key={g.id}>
            <legend className="mb-2 font-semibold">
              {g.name} <span className="font-normal text-stone-600">{limitText(g)}</span>
            </legend>
            <div className="flex flex-wrap gap-2">
              {optionsOf(catalog, g).map((o) => {
                const checked = selected.includes(o.id);
                return (
                  <label key={o.id} className="pick">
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
          <input className="field" value={note} maxLength={200} placeholder={photos && 'เช่น ไม่ใส่ซอส'} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className={`sticky flex items-center gap-3 bg-white pt-2 ${photos ? '-bottom-5 -mx-5 -mb-5 border-t border-stone-200 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]' : 'bottom-0'}`}>
          <button className="btn-soft text-2xl" aria-label="ลดจำนวน" disabled={qty === 1} onClick={() => setQty(qty - 1)}>−</button>
          <span className="min-w-8 text-center text-xl font-bold" aria-live="polite">{qty}</span>
          <button className="btn-soft text-2xl" aria-label="อีกหนึ่งชิ้น" disabled={qty >= 99} onClick={() => setQty(qty + 1)}>+</button>
          <button className="btn-main min-h-14 flex-1 text-xl" disabled={missing.length > 0} onClick={() => onAdd(line)}>
            {missing.length > 0 ? `เลือก${missing[0]!.name}ก่อน` : `เพิ่ม ${formatBaht(lineTotal(line))}`}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
